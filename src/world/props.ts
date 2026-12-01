import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { Random } from "../core/math";
import type { Physics } from "../physics/physics";
import type { GroundSample } from "../cat/environment";
import type { PropPlacement } from "./level";
import { createPuddle, createShard, PROPS, type PropKind, type PropSpec } from "./prop-catalogue";

/**
 * The loose things in the house, live: where they are, what just happened to
 * them and what that means (it landed hard, it smashed, it spilt, it ended
 * up on the floor). The game listens to these and never asks Rapier itself.
 */

export class Prop {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly home = new THREE.Vector3();
  homeYaw = 0;
  /** In somebody's mouth or hand. */
  held = false;
  broken = false;
  spilt = false;
  /** Has left the place it started. */
  disturbed = false;
  /** Has been reported as having fallen to somewhere lower. */
  fallen = false;
  /** Seconds since it last made a noise, so that one tumble is not a drum roll. */
  quiet = 1;
  still = 0;
  readonly previousVelocity = new THREE.Vector3();

  constructor(
    readonly id: number,
    readonly kind: PropKind,
    readonly spec: PropSpec,
    readonly tag: string,
    readonly tint: number,
    public body: RAPIER.RigidBody,
    readonly object: THREE.Object3D,
  ) {}
}

export interface PropListener {
  /** Something hit something. `speed` is the change of velocity in m/s. */
  onImpact?(prop: Prop, speed: number): void;
  onShatter?(prop: Prop): void;
  onSpill?(prop: Prop, where: THREE.Vector3): void;
  /** It has come to rest at least a quarter of a metre below where it started. */
  onFall?(prop: Prop, drop: number): void;
  /** It has been moved for the first time. */
  onDisturb?(prop: Prop): void;
}

interface Debris {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
}

interface Puddle {
  mesh: THREE.Mesh;
  size: number;
  age: number;
}

const up = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const quaternion = new THREE.Quaternion();
const sample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const MAX_DEBRIS = 140;
/**
 * Nothing rolls for ever, though a mug on its side on a hard floor would,
 * at a walking snail's pace: anything going slower than this, m/s, loses
 * what speed and spin it has at this rate, 1/s, until it is slow enough to
 * be left where it is. Something that has only just begun to topple gathers
 * speed far faster than this takes it away.
 */
const CREEP = 0.09;
const CREEP_DRAG = 3.5;

export class Props {
  readonly group = new THREE.Group();
  readonly all: Prop[] = [];
  listener: PropListener = {};
  private readonly debris: Debris[] = [];
  private readonly puddles: Puddle[] = [];
  private readonly random = new Random(77);
  private nextId = 1;

  constructor(private readonly physics: Physics) {}

  spawn(placement: PropPlacement): Prop {
    const spec: PropSpec = PROPS[placement.kind];
    const tint = placement.tint ?? spec.tint;
    const object = spec.build(tint);
    quaternion.setFromEuler(new THREE.Euler(placement.pitch ?? 0, placement.yaw, 0, "YXZ"));
    const body = this.physics.addDynamic(spec.shapes, {
      position: placement.position,
      rotation: quaternion,
      mass: spec.mass,
      friction: spec.friction,
      restitution: spec.restitution,
      linearDamping: spec.linearDamping,
      angularDamping: spec.angularDamping,
      ccd: spec.ccd,
    });
    const prop = new Prop(this.nextId, placement.kind, spec, placement.tag ?? "", tint, body, object);
    this.nextId += 1;
    prop.position.copy(placement.position);
    prop.home.copy(placement.position);
    prop.homeYaw = placement.yaw;
    object.position.copy(placement.position);
    object.quaternion.copy(quaternion);
    this.group.add(object);
    this.all.push(prop);
    return prop;
  }

  spawnAll(placements: readonly PropPlacement[]): void {
    for (const placement of placements) this.spawn(placement);
  }

  byTag(tag: string): Prop[] {
    return this.all.filter((prop) => prop.tag === tag && !prop.broken);
  }

  /** The nearest prop to `point` within `radius` that passes `accept`. */
  nearest(point: THREE.Vector3, radius: number, accept: (prop: Prop) => boolean = () => true): Prop | null {
    let best: Prop | null = null;
    let bestDistance = radius;
    for (const prop of this.all) {
      if (prop.broken || prop.held || !accept(prop)) continue;
      const distance = prop.position.distanceTo(point) - prop.spec.radius * 0.5;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = prop;
      }
    }
    return best;
  }

  // ---- carrying -------------------------------------------------------------------------

  hold(prop: Prop): void {
    prop.held = true;
    prop.disturbed = true;
    prop.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.physics.setLayer(prop.body, "none");
  }

  /** Moves a held prop; call every frame while it is carried. */
  carry(prop: Prop, position: THREE.Vector3, rotation: THREE.Quaternion): void {
    prop.body.setNextKinematicTranslation(position);
    prop.body.setNextKinematicRotation(rotation);
    prop.position.copy(position);
    prop.object.position.copy(position);
    prop.object.quaternion.copy(rotation);
  }

  release(prop: Prop, velocity: THREE.Vector3): void {
    prop.held = false;
    prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.physics.setLayer(prop.body, "prop");
    prop.body.setLinvel(velocity, true);
    prop.previousVelocity.copy(velocity);
    prop.still = 0;
  }

  /** Gives a prop a shove (a startled human, a draught). */
  push(prop: Prop, impulse: THREE.Vector3): void {
    prop.body.applyImpulse(impulse, true);
  }

  /** Hits a prop at a point, so that a blow high up tips it over and one low down slides it. */
  strike(prop: Prop, impulse: THREE.Vector3, point: THREE.Vector3): void {
    prop.body.applyImpulseAtPoint(impulse, point, true);
  }

  /** Puts a prop somewhere, at rest and upright (the human tidying up). */
  place(prop: Prop, position: THREE.Vector3, yaw: number): void {
    quaternion.setFromAxisAngle(UP, yaw);
    prop.body.setTranslation(position, true);
    prop.body.setRotation(quaternion, true);
    prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    prop.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    prop.position.copy(position);
    prop.object.position.copy(position);
    prop.object.quaternion.copy(quaternion);
    prop.previousVelocity.set(0, 0, 0);
    prop.velocity.set(0, 0, 0);
    prop.still = 0;
  }

  // ---- every step -----------------------------------------------------------------------

  update(dt: number): void {
    for (const prop of this.all) {
      if (prop.broken || prop.held) continue;
      prop.quiet += dt;
      const body = prop.body;
      if (body.isSleeping()) {
        prop.still += dt;
        prop.velocity.set(0, 0, 0);
        prop.previousVelocity.set(0, 0, 0);
        this.settle(prop);
        continue;
      }
      const t = body.translation();
      const r = body.rotation();
      const v = body.linvel();
      prop.position.set(t.x, t.y, t.z);
      prop.object.position.copy(prop.position);
      prop.object.quaternion.set(r.x, r.y, r.z, r.w);
      prop.velocity.set(v.x, v.y, v.z);
      const speed = prop.velocity.length();

      if (!prop.disturbed && prop.position.distanceToSquared(prop.home) > 0.03 * 0.03) {
        prop.disturbed = true;
        this.listener.onDisturb?.(prop);
      }

      // A sudden loss of speed is a collision.
      const before = prop.previousVelocity.length();
      const change = prop.previousVelocity.distanceTo(prop.velocity);
      if (change > 0.8 && before > 0.9 && speed < before && prop.quiet > 0.1) {
        prop.quiet = 0;
        this.listener.onImpact?.(prop, change);
        if (prop.spec.fragile !== undefined && change >= prop.spec.fragile) {
          this.shatter(prop);
          continue;
        }
      }
      prop.previousVelocity.copy(prop.velocity);

      if (prop.spec.liquid !== undefined && !prop.spilt) {
        up.set(0, 1, 0).applyQuaternion(prop.object.quaternion);
        if (up.y < 0.3) this.spill(prop);
      }

      if (speed < 0.06) {
        prop.still += dt;
        if (prop.still > 0.35) this.settle(prop);
      } else {
        prop.still = 0;
      }
      if (speed < CREEP) {
        const keep = Math.exp(-CREEP_DRAG * dt);
        const w = body.angvel();
        body.setLinvel({ x: v.x * keep, y: v.y, z: v.z * keep }, false);
        body.setAngvel({ x: w.x * keep, y: w.y * keep, z: w.z * keep }, false);
      }

      if (prop.position.y < -3) {
        // Out of the world somehow: put it back where it came from.
        body.setTranslation(prop.home, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
    }

    for (const piece of this.debris) {
      if (piece.body.isSleeping()) continue;
      const t = piece.body.translation();
      const r = piece.body.rotation();
      piece.mesh.position.set(t.x, t.y, t.z);
      piece.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
    for (const puddle of this.puddles) {
      if (puddle.age >= 1) continue;
      puddle.age = Math.min(1, puddle.age + dt * 0.9);
      const grown = puddle.size * (1 - Math.pow(1 - puddle.age, 3));
      puddle.mesh.scale.set(grown, grown, 1);
    }
  }

  private settle(prop: Prop): void {
    if (prop.fallen) return;
    const drop = prop.home.y - prop.position.y;
    if (drop > 0.25) {
      prop.fallen = true;
      this.listener.onFall?.(prop, drop);
    }
  }

  private spill(prop: Prop): void {
    prop.spilt = true;
    const liquid = prop.object.getObjectByName("liquid");
    if (liquid) liquid.visible = false;
    if (prop.spec.liquid === undefined) return;
    const where = prop.position.clone();
    if (this.physics.groundBelow(where.x, where.z, where.y + 0.05, where.y - 2.5, sample)) where.y = sample.y;
    const mesh = createPuddle(prop.spec.liquid);
    mesh.position.set(where.x, where.y + 0.002, where.z);
    mesh.rotation.z = this.random.range(0, Math.PI * 2);
    mesh.scale.set(0.001, 0.001, 1);
    this.group.add(mesh);
    this.puddles.push({ mesh, size: prop.kind === "vase" || prop.kind === "bottle" ? 0.2 : 0.13, age: 0 });
    this.listener.onSpill?.(prop, where);
  }

  shatter(prop: Prop): void {
    if (prop.broken) return;
    if (prop.spec.liquid !== undefined && !prop.spilt) this.spill(prop);
    prop.broken = true;
    prop.fallen = true;
    const glassy = prop.spec.sound === "glass";
    const pieces = Math.round(6 + prop.spec.radius * 40);
    const random = this.random;
    for (let index = 0; index < pieces; index += 1) {
      const size = prop.spec.radius * random.range(0.25, 0.6);
      const position = prop.position.clone().add(new THREE.Vector3(random.range(-1, 1), random.range(-0.5, 1), random.range(-1, 1)).multiplyScalar(prop.spec.radius * 0.6));
      const body = this.physics.addDynamic([{ type: "box", half: [size * 0.7, size * 0.22, size * 0.9] }], {
        position,
        rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(random.range(0, 6), random.range(0, 6), random.range(0, 6))),
        mass: 0.01,
        friction: 0.8,
        restitution: 0.2,
        angularDamping: 1.2,
        linearDamping: 0.3,
        layer: "debris",
        asleep: false,
      });
      const angle = random.range(0, Math.PI * 2);
      const burst = random.range(0.4, 1.7);
      body.setLinvel(
        { x: prop.previousVelocity.x * 0.3 + Math.cos(angle) * burst, y: random.range(0.6, 2.2), z: prop.previousVelocity.z * 0.3 + Math.sin(angle) * burst },
        true,
      );
      body.setAngvel({ x: random.range(-9, 9), y: random.range(-9, 9), z: random.range(-9, 9) }, true);
      const mesh = createShard(size, prop.tint, glassy);
      mesh.position.copy(position);
      this.group.add(mesh);
      this.debris.push({ body, mesh });
    }
    while (this.debris.length > MAX_DEBRIS) {
      const old = this.debris.shift();
      if (!old) break;
      this.physics.remove(old.body);
      this.group.remove(old.mesh);
    }
    this.physics.remove(prop.body);
    this.group.remove(prop.object);
    this.listener.onShatter?.(prop);
  }
}
