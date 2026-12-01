import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { CatEnvironment, GroundSample } from "../cat/environment";

/**
 * The physical world.
 *
 * Rapier owns everything that can be knocked over. The cat and the human are
 * kinematic: their motion comes from their own rigs, and Rapier is asked
 * questions about the world (where is the ground, can a body pass here) and
 * told where their bodies are so that they shove props about honestly.
 */

/** Collision layers. */
export const LAYER = {
  /** Solid and walkable: floors, furniture tops. */
  GROUND: 0x0001,
  /** Solid but nothing stands on it: lamp shades, plants, chair backs. */
  OBSTACLE: 0x0002,
  /** Anything that can be knocked about. */
  PROP: 0x0004,
  /** The cat's body. */
  CAT: 0x0008,
  /** The human's body. */
  HUMAN: 0x0010,
  /** Shards and crumbs: collide with the house and each other, ignored by characters. */
  DEBRIS: 0x0020,
  /** Somewhere to stand that is no part of the house: a lap. It holds up paws and whatever is put down on it, stops nobody, and hides nothing. */
  PERCH: 0x0040,
} as const;

export function interaction(membership: number, filter: number): number {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

const SOLID = LAYER.GROUND | LAYER.OBSTACLE;
const GROUPS = {
  ground: interaction(LAYER.GROUND, LAYER.PROP | LAYER.DEBRIS | LAYER.CAT | LAYER.HUMAN),
  obstacle: interaction(LAYER.OBSTACLE, LAYER.PROP | LAYER.DEBRIS | LAYER.CAT | LAYER.HUMAN),
  perch: interaction(LAYER.PERCH, LAYER.PROP | LAYER.DEBRIS),
  prop: interaction(LAYER.PROP, SOLID | LAYER.PERCH | LAYER.PROP | LAYER.CAT | LAYER.HUMAN | LAYER.DEBRIS),
  debris: interaction(LAYER.DEBRIS, SOLID | LAYER.PERCH | LAYER.PROP | LAYER.DEBRIS),
  /** A prop the cat has just let go of: it must fall clear of the cat before the cat can touch it again. */
  loose: interaction(LAYER.PROP, SOLID | LAYER.PERCH | LAYER.PROP | LAYER.HUMAN | LAYER.DEBRIS),
  cat: interaction(LAYER.CAT, LAYER.PROP),
  human: interaction(LAYER.HUMAN, LAYER.PROP),
  /** Queries: what holds a paw up. */
  queryGround: interaction(0xffff, LAYER.GROUND | LAYER.PERCH),
  /** Queries: what stops a cat's body. */
  queryBody: interaction(0xffff, SOLID | LAYER.HUMAN),
  /** Queries: what stops a camera or a line of sight. */
  querySolid: interaction(0xffff, SOLID),
} as const;

export type BodyLayer = "ground" | "obstacle" | "perch" | "prop" | "debris" | "loose" | "cat" | "human";

export interface DynamicOptions {
  readonly position: THREE.Vector3;
  readonly rotation?: THREE.Quaternion;
  readonly mass: number;
  readonly friction?: number;
  readonly restitution?: number;
  readonly linearDamping?: number;
  readonly angularDamping?: number;
  readonly layer?: "prop" | "debris";
  /** Small fast things need continuous collision or they tunnel through table tops. */
  readonly ccd?: boolean;
  readonly asleep?: boolean;
}

/**
 * One solid piece of something. `offset` is where its middle is from the
 * origin of the thing. `share` is how much of the thing's weight is in it,
 * against 1 for a piece that does not say: the handle of a mug weighs a
 * good deal less than the mug.
 */
interface Piece {
  readonly offset?: readonly [number, number, number];
  readonly share?: number;
}

export type ShapeSpec =
  | ({ readonly type: "box"; readonly half: readonly [number, number, number] } & Piece)
  | ({ readonly type: "cylinder"; readonly halfHeight: number; readonly radius: number } & Piece)
  | ({ readonly type: "ball"; readonly radius: number } & Piece)
  | ({ readonly type: "capsule"; readonly halfHeight: number; readonly radius: number } & Piece)
  /** The smallest solid with no dents in it that holds all of these points: for anything with a sloping side. */
  | ({ readonly type: "hull"; readonly points: readonly (readonly [number, number, number])[] } & Piece);

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const DOWN = { x: 0, y: -1, z: 0 };
const STILL = { x: 0, y: 0, z: 0 };

let ready: Promise<void> | null = null;

export class Physics {
  /** Loads the physics engine. Safe to call more than once. */
  static async create(): Promise<Physics> {
    ready ??= RAPIER.init();
    await ready;
    return new Physics();
  }

  readonly world: RAPIER.World;
  readonly environment: PhysicsEnvironment;
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.environment = new PhysicsEnvironment(this);
  }

  /** Lets go of the world: for when a place is left for another, and nothing is to ask this one anything again. */
  dispose(): void {
    this.world.free();
  }

  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  /**
   * Makes newly added colliders visible to queries. Rapier only refreshes its
   * query structures when it steps, so call this after building the world and
   * before asking it anything.
   */
  refresh(): void {
    this.world.timestep = 1e-5;
    this.world.step();
  }

  // ---- building ---------------------------------------------------------------------

  private shape(spec: ShapeSpec): RAPIER.ColliderDesc {
    let desc: RAPIER.ColliderDesc;
    switch (spec.type) {
      case "box":
        desc = RAPIER.ColliderDesc.cuboid(spec.half[0], spec.half[1], spec.half[2]);
        break;
      case "cylinder":
        desc = RAPIER.ColliderDesc.cylinder(spec.halfHeight, spec.radius);
        break;
      case "ball":
        desc = RAPIER.ColliderDesc.ball(spec.radius);
        break;
      case "hull": {
        const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(spec.points.flat()));
        if (!hull) throw new Error("These points do not enclose anything.");
        desc = hull;
        break;
      }
      default:
        desc = RAPIER.ColliderDesc.capsule(spec.halfHeight, spec.radius);
        break;
    }
    if (spec.offset) desc.setTranslation(spec.offset[0], spec.offset[1], spec.offset[2]);
    return desc;
  }

  /** A piece of the house or the furniture. `yaw` turns it about the vertical. */
  addStatic(spec: ShapeSpec, position: THREE.Vector3, yaw = 0, layer: "ground" | "obstacle" = "ground"): RAPIER.Collider {
    const desc = this.shape({ ...spec, offset: undefined })
      .setTranslation(position.x, position.y, position.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setCollisionGroups(GROUPS[layer])
      .setFriction(0.8)
      .setRestitution(0.05);
    return this.world.createCollider(desc);
  }

  /** Something that can be knocked over. Shapes are relative to the body's origin. */
  addDynamic(shapes: readonly ShapeSpec[], options: DynamicOptions): RAPIER.RigidBody {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(options.position.x, options.position.y, options.position.z)
      .setLinearDamping(options.linearDamping ?? 0.05)
      .setAngularDamping(options.angularDamping ?? 0.3)
      .setCanSleep(true)
      .setCcdEnabled(options.ccd ?? false);
    if (options.rotation) bodyDesc.setRotation(options.rotation);
    const body = this.world.createRigidBody(bodyDesc);
    let shares = 0;
    for (const spec of shapes) shares += spec.share ?? 1;
    for (const spec of shapes) {
      const desc = this.shape(spec)
        .setMass((options.mass * (spec.share ?? 1)) / shares)
        .setFriction(options.friction ?? 0.6)
        .setRestitution(options.restitution ?? 0.15)
        .setCollisionGroups(GROUPS[options.layer ?? "prop"]);
      this.world.createCollider(desc, body);
    }
    if (options.asleep ?? true) body.sleep();
    return body;
  }

  /**
   * A body moved by the game that pushes props out of its way. One shape or
   * several, each placed by its `offset` from the body's origin. A `perch`
   * is something to stand on that can be moved or taken away: a lap.
   */
  addKinematic(spec: ShapeSpec | readonly ShapeSpec[], layer: "cat" | "human" | "perch"): RAPIER.RigidBody {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    const shapes: readonly ShapeSpec[] = "type" in spec ? [spec] : spec;
    for (const shape of shapes) this.world.createCollider(this.shape(shape).setCollisionGroups(GROUPS[layer]).setFriction(0.5), body);
    return body;
  }

  /**
   * A piece of the place that can be moved: a tram, an awning, a hatch. It is
   * made empty and given its shapes with `attach`, each on the layer it would
   * be on if it stood still.
   */
  addCarrier(): RAPIER.RigidBody {
    return this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  }

  /** Gives a carrier a shape, placed and turned about the vertical within the carrier's own frame. */
  attach(body: RAPIER.RigidBody, spec: ShapeSpec, position: THREE.Vector3, yaw = 0, layer: "ground" | "obstacle" = "ground"): RAPIER.Collider {
    const desc = this.shape({ ...spec, offset: undefined })
      .setTranslation(position.x, position.y, position.z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setCollisionGroups(GROUPS[layer])
      .setFriction(0.8)
      .setRestitution(0.05);
    return this.world.createCollider(desc, body);
  }

  /** Puts a kinematic body somewhere, turned about the vertical. `now` moves it at once; otherwise it gets there with the next step, shoving what is in the way. */
  moveKinematic(body: RAPIER.RigidBody, position: THREE.Vector3, yaw = 0, now = false): void {
    const rotation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    if (now) {
      body.setTranslation(position, true);
      body.setRotation(rotation, true);
    } else {
      body.setNextKinematicTranslation(position);
      body.setNextKinematicRotation(rotation);
    }
  }

  remove(body: RAPIER.RigidBody): void {
    this.world.removeRigidBody(body);
  }

  setLayer(body: RAPIER.RigidBody, layer: BodyLayer | "none"): void {
    const groups = layer === "none" ? interaction(0, 0) : GROUPS[layer];
    for (let index = 0; index < body.numColliders(); index += 1) body.collider(index).setCollisionGroups(groups);
  }

  // ---- questions --------------------------------------------------------------------

  /**
   * Casts a ray and returns the distance to the first solid thing, or
   * `maxDistance` if there is nothing in the way. `what` picks the layers.
   * If something is hit and `normalOut` is given, it is set to which way the
   * surface faces there; otherwise it is left as it was.
   */
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number, what: "ground" | "solid" | "body" = "solid", normalOut?: THREE.Vector3): number {
    const ray = this.ray;
    ray.origin.x = origin.x;
    ray.origin.y = origin.y;
    ray.origin.z = origin.z;
    ray.dir.x = direction.x;
    ray.dir.y = direction.y;
    ray.dir.z = direction.z;
    const groups = what === "ground" ? GROUPS.queryGround : what === "body" ? GROUPS.queryBody : GROUPS.querySolid;
    if (normalOut) {
      const struck = this.world.castRayAndGetNormal(ray, maxDistance, true, undefined, groups);
      if (!struck) return maxDistance;
      normalOut.set(struck.normal.x, struck.normal.y, struck.normal.z);
      return struck.timeOfImpact;
    }
    const hit = this.world.castRay(ray, maxDistance, true, undefined, groups);
    return hit ? hit.timeOfImpact : maxDistance;
  }

  /**
   * How far along a ray the surface of one particular body is, or
   * `maxDistance` if the ray misses it: for finding the side of a thing that
   * something is about to be laid against.
   */
  raycastBody(body: RAPIER.RigidBody, origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): number {
    const ray = this.ray;
    ray.origin.x = origin.x;
    ray.origin.y = origin.y;
    ray.origin.z = origin.z;
    ray.dir.x = direction.x;
    ray.dir.y = direction.y;
    ray.dir.z = direction.z;
    let nearest = maxDistance;
    for (let index = 0; index < body.numColliders(); index += 1) {
      const hit = body.collider(index).castRay(ray, nearest, true);
      if (hit >= 0 && hit < nearest) nearest = hit;
    }
    return nearest;
  }

  /**
   * How far a ball of `radius` gets from `origin` along `direction` (unit
   * length) before it touches one particular body, or `maxDistance` if it
   * never does: for laying something round against a thing of any shape.
   */
  ballToBody(body: RAPIER.RigidBody, origin: THREE.Vector3, direction: THREE.Vector3, radius: number, maxDistance: number): number {
    const ball = this.ball(radius);
    let nearest = maxDistance;
    for (let index = 0; index < body.numColliders(); index += 1) {
      const hit = body.collider(index).castShape(STILL, ball, origin, IDENTITY, direction, 0, nearest, true);
      if (hit && hit.time_of_impact < nearest) nearest = hit.time_of_impact;
    }
    return nearest;
  }

  /** Highest walkable surface under (x, z) between maxY and minY; false if none (or the column starts inside something). */
  groundBelow(x: number, z: number, maxY: number, minY: number, out: GroundSample): boolean {
    const ray = this.ray;
    ray.origin.x = x;
    ray.origin.y = maxY;
    ray.origin.z = z;
    ray.dir.x = DOWN.x;
    ray.dir.y = DOWN.y;
    ray.dir.z = DOWN.z;
    const hit = this.world.castRayAndGetNormal(ray, maxY - minY, true, undefined, GROUPS.queryGround);
    if (!hit || hit.timeOfImpact <= 1e-6) return false;
    // Only tops count: the side of something steep is not ground.
    if (hit.normal.y < 0.6) return false;
    out.y = maxY - hit.timeOfImpact;
    out.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
    return true;
  }

  /**
   * How far above the point (x, y, z) the underside of the lowest part of
   * the house or its furniture over it is, up to `limit`; none at all if the
   * point is inside something.
   */
  roomAbove(x: number, y: number, z: number, limit: number): number {
    const ray = this.ray;
    ray.origin.x = x;
    ray.origin.y = y;
    ray.origin.z = z;
    ray.dir.x = 0;
    ray.dir.y = 1;
    ray.dir.z = 0;
    const hit = this.world.castRay(ray, limit, true, undefined, GROUPS.querySolid);
    return hit ? Math.max(0, hit.timeOfImpact) : limit;
  }

  /**
   * The solid things a ball of `radius` at `centre` is already in, as far as
   * what stops a cat's body goes. There should be none: it is asked so that
   * a body which has got into something can be let out of it again.
   */
  ballIsIn(centre: THREE.Vector3, radius: number, out: Set<number>): Set<number> {
    out.clear();
    this.world.intersectionsWithShape(
      centre,
      IDENTITY,
      this.ball(radius),
      (collider) => {
        out.add(collider.handle);
        return true;
      },
      undefined,
      GROUPS.queryBody,
    );
    return out;
  }

  /**
   * Which way is out, for a ball of `radius` at `centre` and each of the
   * things in `handles` that it is in from the side: the shortest way, flat
   * on the ground, written to `out` one after another with how deep in it is
   * as their `y`. Returns how many there are. What the ball is in from above
   * or below (the top of a table it has come up under) has no way out along
   * the ground, and is left out. So is anybody it is in: a cat on a lap is up
   * against whoever's lap it is, and is not to be eased off them.
   */
  waysOut(centre: THREE.Vector3, radius: number, handles: ReadonlySet<number>, out: THREE.Vector3[]): number {
    const ball = this.ball(radius);
    let count = 0;
    for (const handle of handles) {
      const collider = this.world.getCollider(handle);
      if (!collider || ((collider.collisionGroups() >>> 16) & SOLID) === 0) continue;
      const contact = collider.contactShape(ball, centre, IDENTITY, 0);
      if (!contact || contact.distance >= 0) continue;
      const flat = Math.hypot(contact.normal1.x, contact.normal1.z);
      if (flat < 0.35) continue;
      const way = out[count] ?? (out[count] = new THREE.Vector3());
      way.set(contact.normal1.x / flat, -contact.distance, contact.normal1.z / flat);
      count += 1;
    }
    return count;
  }

  /**
   * Sweeps a ball from `from` towards `to`; returns how far it gets as a
   * fraction of the way, and (optionally) the surface normal where it stopped.
   * Whatever is in `except` (collider handles) is not there as far as the
   * ball is concerned. What it is in to begin with it may come out of,
   * unless `within` says that being in it is not getting anywhere at all.
   */
  sweepBall(from: THREE.Vector3, to: THREE.Vector3, radius: number, what: "solid" | "body", normalOut?: THREE.Vector3, except?: ReadonlySet<number>, within = false): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-7) return 1;
    const ball = this.ball(radius);
    const hit = this.world.castShape(
      from,
      IDENTITY,
      { x: dx / length, y: dy / length, z: dz / length },
      ball,
      0,
      length,
      within,
      undefined,
      what === "body" ? GROUPS.queryBody : GROUPS.querySolid,
      undefined,
      undefined,
      except && except.size > 0 ? (collider) => !except.has(collider.handle) : undefined,
    );
    if (!hit) return 1;
    // normal2 is the ball's own outward normal at the contact; the surface faces the other way.
    normalOut?.set(-hit.normal2.x, -hit.normal2.y, -hit.normal2.z);
    return Math.min(1, Math.max(0, hit.time_of_impact / length));
  }

  /**
   * How far an upright post with rounded ends gets from `from` towards `to`
   * before it touches the house or its furniture, as a fraction of the way:
   * none of it, if it is in something where it starts. `radius` is half how
   * thick it is, and `half` how far the middle of each
   * rounded end is from the middle of it: for finding how much room there is
   * for something that is taller than it is wide, or that has to go up as
   * well as along.
   */
  sweepPost(from: THREE.Vector3, to: THREE.Vector3, radius: number, half: number): number {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-7) return 1;
    const post = new RAPIER.Capsule(half, radius);
    const hit = this.world.castShape(from, IDENTITY, { x: dx / length, y: dy / length, z: dz / length }, post, 0, length, true, undefined, GROUPS.querySolid);
    return hit ? Math.min(1, Math.max(0, hit.time_of_impact / length)) : 1;
  }

  private readonly balls = new Map<number, RAPIER.Ball>();

  private ball(radius: number): RAPIER.Ball {
    const key = Math.round(radius * 10000);
    let ball = this.balls.get(key);
    if (!ball) {
      ball = new RAPIER.Ball(radius);
      this.balls.set(key, ball);
    }
    return ball;
  }
}

const from = new THREE.Vector3();
const to = new THREE.Vector3();
const normal = new THREE.Vector3();
const remaining = new THREE.Vector3();
/** How far a body that is in something is eased out of it at a time, metres: gone in a few steps, and not a jolt. */
const EASE_OUT = 0.004;

/** Answers the cat's questions about the world from the physics scene. */
export class PhysicsEnvironment implements CatEnvironment {
  /** A body can walk straight onto ledges up to this far above its feet. */
  stepHeight = 0.13;

  private readonly inside = new Set<number>();
  private readonly ways: THREE.Vector3[] = [];

  constructor(private readonly physics: Physics) {}

  sampleGround(x: number, z: number, maxY: number, minY: number, out: GroundSample): boolean {
    return this.physics.groundBelow(x, z, maxY, minY, out);
  }

  headroom(x: number, y: number, z: number, limit: number): number {
    return this.physics.roomAbove(x, y, z, limit);
  }

  slide(position: THREE.Vector3, radius: number, move: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    // The ball rides just above anything low enough to be stepped onto.
    const height = position.y + this.stepHeight + radius;
    from.set(position.x, height, position.z);
    remaining.set(move.x, 0, move.z);
    const skin = 0.004;
    // A body is kept a little way off everything, so it should never be in
    // anything when it sets out. If it is all the same (it came down from a
    // leap against a wall, the ground came up under it, somebody walked into
    // it), that thing cannot be allowed to stop it: a cat held fast by what
    // it is in is a cat stuck in a table. But it is not to be gone further
    // into either, or what a cat has once touched it can walk through. So it
    // is eased out the shortest way, and may go along it or away from it.
    const inside = this.physics.ballIsIn(from, radius, this.inside);
    const ways = inside.size > 0 ? this.physics.waysOut(from, radius, inside, this.ways) : 0;
    for (let index = 0; index < ways; index += 1) {
      const way = this.ways[index] as THREE.Vector3;
      const ease = Math.min(way.y, EASE_OUT);
      remaining.x += way.x * ease;
      remaining.z += way.z * ease;
    }
    for (let pass = 0; pass < 3; pass += 1) {
      // Twice over: with two things to keep out of, what is taken off for one may lead into the other.
      for (let round = 0; round < 2; round += 1) {
        for (let index = 0; index < ways; index += 1) {
          const way = this.ways[index] as THREE.Vector3;
          const into = remaining.x * way.x + remaining.z * way.z;
          if (into < 0) {
            remaining.x -= way.x * into;
            remaining.z -= way.z * into;
          }
        }
      }
      const length = Math.hypot(remaining.x, remaining.z);
      if (length < 1e-6) break;
      to.set(from.x + remaining.x, height, from.z + remaining.z);
      const fraction = this.physics.sweepBall(from, to, radius, "body", normal, inside);
      if (fraction >= 1) {
        from.copy(to);
        break;
      }
      const travel = Math.max(0, fraction * length - skin);
      from.x += (remaining.x / length) * travel;
      from.z += (remaining.z / length) * travel;
      // Carry on along the wall with whatever part of the move does not lead into it.
      const left = length - travel;
      remaining.multiplyScalar(left / length);
      normal.y = 0;
      const flat = normal.length();
      if (flat < 1e-4) break;
      normal.multiplyScalar(1 / flat);
      const into = remaining.x * normal.x + remaining.z * normal.z;
      if (into < 0) {
        remaining.x -= normal.x * into;
        remaining.z -= normal.z * into;
      }
    }
    return out.set(from.x - position.x, 0, from.z - position.z);
  }

  sweep(start: THREE.Vector3, end: THREE.Vector3, radius: number): number {
    return this.physics.sweepBall(start, end, radius, "body");
  }

  room(start: THREE.Vector3, end: THREE.Vector3, radius: number): number {
    return this.physics.sweepBall(start, end, radius, "solid", undefined, undefined, true);
  }
}
