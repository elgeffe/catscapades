import * as THREE from "three";
import type { LegId } from "../cat/anatomy";
import { Cat } from "../cat/cat";
import type { CatModel } from "../cat/cat-model";
import { CatController, type CatCommand, type Posture } from "../cat/controller";
import type { GroundSample } from "../cat/environment";
import type { Foot } from "../cat/locomotion";
import { clamp } from "../core/math";
import { Human, type HumanMoment, type HumanMood, type HumanWorld } from "../human/human";
import type { HumanModel } from "../human/human-model";
import { Physics } from "../physics/physics";
import { buildLevel, type Level } from "../world/level";
import { Props, type Prop } from "../world/props";
import { CatBody } from "./cat-body";

/**
 * The game without the picture: the flat, everything loose in it, the cat
 * and the rules that tie them together. It needs no renderer and no browser,
 * so tests can play it.
 *
 * Whoever is watching (the sound, the to-do list, the heads-up display) adds
 * a listener and is told what happens.
 */

export interface SimulationEvents {
  /** Something landed or was hit. `speed` is the change of velocity, m/s. */
  impact?(prop: Prop, speed: number): void;
  shatter?(prop: Prop): void;
  spill?(prop: Prop, where: THREE.Vector3): void;
  /** Something has come to rest lower than it started. */
  fall?(prop: Prop, drop: number): void;
  /** A paw has connected. */
  bat?(prop: Prop, paw: LegId): void;
  swipe?(paw: LegId): void;
  pickUp?(prop: Prop): void;
  putDown?(prop: Prop): void;
  meow?(loudness: number): void;
  takeoff?(): void;
  landing?(impact: number): void;
  footfall?(foot: Foot, impact: number): void;
  scratch?(point: THREE.Vector3): void;
  posture?(posture: Posture): void;
  /** Anything a person in the flat could hear. Loudness 0..1. */
  noise?(position: THREE.Vector3, loudness: number, cause: NoiseCause): void;
  /** The cat has had a fright and is bolting. */
  startle?(): void;
  /** Left alone, the cat has started on something of its own. */
  leisure?(act: "yawn" | "wash" | "stretch"): void;
  /** The cat has its head in a full bowl. */
  eat?(): void;
  /** The person said something. */
  says?(text: string, mood: HumanMood): void;
  /** Something happened to the person: they tripped, they came running, they filled the bowl... */
  moment?(moment: HumanMoment): void;
}

export type NoiseCause = "crash" | "thud" | "meow" | "scratch" | "landing";

export interface SimulationOptions {
  /** Build the meshes as well as the colliders. */
  readonly visual?: boolean;
  /** The cat to show; leave out to run without one. */
  readonly model?: CatModel;
  /** The person to show; leave out to run them unseen. */
  readonly humanModel?: HumanModel;
  /** False leaves the flat to the cat alone. */
  readonly human?: boolean;
}

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const qa = new THREE.Quaternion();
const forward = new THREE.Vector3();
const strikeFrom = new THREE.Vector3();
const strikeTo = new THREE.Vector3();
const groundSample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
/** How far beyond a thing's own edge to look for a drop, metres; nearest first. */
const EDGE_REACH = [0.1, 0.2, 0.32] as const;
/** Ways to tip something heavy, as turns from straight away; the first with room wins. */
const TIP_OFFSETS = [0, 0.9, -0.9, 1.8, -1.8, Math.PI] as const;

export class Simulation implements HumanWorld {
  static async create(options: SimulationOptions = {}): Promise<Simulation> {
    const physics = await Physics.create();
    return new Simulation(physics, options);
  }

  readonly level: Level;
  readonly props: Props;
  readonly cat: Cat;
  readonly controller: CatController;
  readonly body: CatBody;
  /** What the cat has in its mouth. */
  carried: Prop | null = null;
  /** What a paw would go for if asked now. */
  focus: Prop | null = null;
  /** What the mouth would go for: the nearest thing in front that can be carried. */
  pickable: Prop | null = null;
  /** The person who lives here, unless the flat was built without one. */
  readonly human: Human | null;
  /** How much is left in the food bowl, 0..1. */
  kibble = 0;
  time = 0;
  private readonly listeners: SimulationEvents[] = [];
  private readonly pawPrevious = new THREE.Vector3();
  private readonly batted = new Set<Prop>();
  private wasStriking = false;
  /** Props the cat has just dropped, and how long until it can touch them again. */
  private readonly loose = new Map<Prop, number>();
  private readonly interestPoint = new THREE.Vector3();
  private readonly pawBones: Record<"FL" | "FR", THREE.Bone>;

  private constructor(readonly physics: Physics, options: SimulationOptions) {
    this.level = buildLevel(physics, options.visual ?? false);
    this.props = new Props(physics);
    this.props.spawnAll(this.level.props);
    this.cat = new Cat(physics.environment, { model: options.model });
    this.cat.place(this.level.catStart.position, this.level.catStart.yaw);
    this.pawBones = { FL: this.cat.skeleton.bone("toesF.L"), FR: this.cat.skeleton.bone("toesF.R") };
    this.controller = new CatController(this.cat, {
      swipeTarget: (_from, _forward, out) => {
        if (!this.focus) return false;
        out.copy(this.focus.position);
        return true;
      },
      bite: (mouth) => this.bite(mouth),
      release: (velocity) => this.release(velocity),
      onMeow: (loudness) => {
        this.emit("meow", loudness);
        this.noise(this.cat.locomotion.chest, 0.55 * loudness, "meow");
      },
      onSwipe: (paw) => this.emit("swipe", paw),
      onTakeoff: () => this.emit("takeoff"),
      onLanding: (impact) => {
        this.emit("landing", impact);
        if (impact > 2.2) this.noise(this.cat.locomotion.chest, clamp((impact - 1.5) * 0.08, 0, 0.3), "landing");
      },
      onFootfall: (foot, impact) => this.emit("footfall", foot, impact),
      onScratch: (point) => {
        this.emit("scratch", point);
        this.noise(point, 0.22, "scratch");
      },
      onPosture: (posture) => this.emit("posture", posture),
      onStartle: () => this.emit("startle"),
      onLeisure: (act) => this.emit("leisure", act),
    });
    this.body = new CatBody(physics, this.cat);
    this.props.listener = {
      onImpact: (prop, speed) => {
        this.emit("impact", prop, speed);
        const loudness = clamp(prop.spec.loudness * (speed / 3), 0, 1);
        if (loudness > 0.05) this.noise(prop.position, loudness, loudness > 0.45 ? "crash" : "thud");
      },
      onShatter: (prop) => {
        this.emit("shatter", prop);
        this.human?.sawShatter(prop);
        this.noise(prop.position, 1, "crash");
      },
      onSpill: (prop, where) => this.emit("spill", prop, where),
      onFall: (prop, drop) => this.emit("fall", prop, drop),
    };
    this.human = options.human === false ? null : new Human(this, options.humanModel ?? null);
  }

  /** Adds someone to tell about what happens. */
  listen(listener: SimulationEvents): void {
    this.listeners.push(listener);
  }

  private emit<K extends keyof SimulationEvents>(name: K, ...args: Parameters<NonNullable<SimulationEvents[K]>>): void {
    for (const listener of this.listeners) {
      const handler = listener[name] as ((...values: Parameters<NonNullable<SimulationEvents[K]>>) => void) | undefined;
      handler?.apply(listener, args);
    }
  }

  /** Reports a sound made at `position`. */
  noise(position: THREE.Vector3, loudness: number, cause: NoiseCause): void {
    this.emit("noise", position, loudness, cause);
    this.human?.hear(position, loudness, cause);
  }

  // ---- what the person can see of the world, and do to it ----------------------------------

  /** True when the cat has its nose over a full bowl. */
  get canEat(): boolean {
    if (!this.bowlFull || this.carried) return false;
    const bowl = this.level.bowl;
    const mouth = this.controller.mouth(vc);
    return Math.hypot(mouth.x - bowl.x, mouth.z - bowl.z) < 0.3 && Math.abs(mouth.y - bowl.y) < 0.45;
  }

  get bowlFull(): boolean {
    return this.kibble > 0.02;
  }

  set bowlFull(full: boolean) {
    this.kibble = full ? 1 : 0;
  }

  catCentre(out: THREE.Vector3): THREE.Vector3 {
    const locomotion = this.cat.locomotion;
    return out.copy(locomotion.chest).add(locomotion.pelvis).multiplyScalar(0.5);
  }

  get catGround(): number {
    return this.cat.locomotion.frontPoint.y;
  }

  get catAirborne(): boolean {
    return this.controller.jump.airborne;
  }

  get catPosture(): Posture {
    return this.controller.posture;
  }

  startleCat(fromX: number, fromZ: number): void {
    this.controller.startle(fromX, fromZ);
  }

  nudgeCat(x: number, z: number): void {
    this.controller.push.set(x, 0, z);
  }

  humanSays(text: string, mood: HumanMood): void {
    this.emit("says", text, mood);
  }

  humanMoment(moment: HumanMoment): void {
    this.emit("moment", moment);
  }

  /** Puts the cat somewhere else, at rest. */
  teleport(position: THREE.Vector3, yaw: number): void {
    this.cat.place(position, yaw);
    this.body.reset();
  }

  /** Advances everything by `dt` seconds with the cat doing what `command` asks. */
  step(dt: number, command: CatCommand): void {
    this.time += dt;
    const controller = this.controller;
    this.updateFocus();
    controller.interest = this.pickInterest();
    controller.reachFor = this.canEat ? this.level.bowl : this.pickable ? this.pickable.position : null;
    controller.update(dt, command);
    this.updateStrike(dt);
    this.body.update(null, controller.jump.airborne);
    this.updateCarry();
    if (controller.eating > 0) this.kibble = Math.max(0, this.kibble - dt / 3.4);
    this.human?.update(dt);
    this.physics.step(dt);
    this.props.update(dt);
    for (const [prop, left] of this.loose) {
      if (left > dt) {
        this.loose.set(prop, left - dt);
        continue;
      }
      this.loose.delete(prop);
      if (!prop.broken && !prop.held) this.physics.setLayer(prop.body, "prop");
    }
  }

  /** True if the sun reaches `point` through a window. */
  sunlit(point: THREE.Vector3): boolean {
    const sun = this.level.sun;
    for (const opening of this.level.sunWindows) {
      const travel = opening.along === "x" ? sun.z : sun.x;
      if (Math.abs(travel) < 1e-4) continue;
      // Walk back up the ray to the plane of the wall.
      const distance = ((opening.along === "x" ? point.z : point.x) - opening.fixed) / travel;
      if (distance <= 0.05) continue;
      const across = (opening.along === "x" ? point.x - sun.x * distance : point.z - sun.z * distance);
      const height = point.y - sun.y * distance;
      if (across < opening.from || across > opening.to || height < opening.bottom || height > opening.top) continue;
      va.copy(sun).multiplyScalar(-1);
      const reach = Math.max(0, distance - 0.2);
      if (this.physics.raycast(point, va, reach, "solid") >= reach) return true;
    }
    return false;
  }

  // ---- what the cat is paying attention to -------------------------------------------------

  private updateFocus(): void {
    const locomotion = this.cat.locomotion;
    const chest = locomotion.chest;
    forward.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
    const floor = locomotion.frontPoint.y;
    let best: Prop | null = null;
    let bestScore = Infinity;
    let pick: Prop | null = null;
    let pickScore = Infinity;
    for (const prop of this.props.all) {
      if (prop.broken || prop.held) continue;
      const dx = prop.position.x - chest.x;
      const dz = prop.position.z - chest.z;
      const along = dx * forward.x + dz * forward.z;
      const flat = Math.hypot(dx, dz);
      const reach = 0.44 + prop.spec.radius * 0.6;
      if (along < -0.03 || flat > reach) continue;
      const dy = prop.position.y - floor;
      if (dy < -0.12 || dy > 0.34 + prop.spec.radius) continue;
      const score = flat - along * 0.35;
      if (score - (prop === this.focus ? 0.03 : 0) < bestScore) {
        bestScore = score - (prop === this.focus ? 0.03 : 0);
        best = prop;
      }
      if (prop.spec.carry !== undefined && score - (prop === this.pickable ? 0.03 : 0) < pickScore) {
        pickScore = score - (prop === this.pickable ? 0.03 : 0);
        pick = prop;
      }
    }
    this.focus = best;
    this.pickable = this.carried ? null : pick;
  }

  private pickInterest(): THREE.Vector3 | null {
    // Anything on the move nearby is the most interesting thing in the world.
    const chest = this.cat.locomotion.chest;
    let best: Prop | null = null;
    let bestSpeed = 0.35;
    for (const prop of this.props.all) {
      if (prop.broken || prop.held) continue;
      const speed = prop.velocity.length();
      if (speed <= bestSpeed) continue;
      if (prop.position.distanceToSquared(chest) > 2.6 * 2.6) continue;
      bestSpeed = speed;
      best = prop;
    }
    const chosen = best ?? this.focus;
    return chosen ? this.interestPoint.copy(chosen.position) : null;
  }

  // ---- paws and teeth ------------------------------------------------------------------------

  private updateStrike(dt: number): void {
    const controller = this.controller;
    const paw = controller.swipePaw;
    if (!controller.striking || !paw || (paw !== "FL" && paw !== "FR")) {
      this.wasStriking = false;
      this.batted.clear();
      return;
    }
    const position = va.setFromMatrixPosition(this.pawBones[paw].matrixWorld);
    if (!this.wasStriking) {
      this.wasStriking = true;
      this.pawPrevious.copy(position);
      return;
    }
    const velocity = vb.subVectors(position, this.pawPrevious).multiplyScalar(1 / Math.max(dt, 1e-4));
    this.pawPrevious.copy(position);
    const locomotion = this.cat.locomotion;
    for (const prop of this.props.all) {
      if (prop.broken || prop.held || this.batted.has(prop)) continue;
      const radius = prop.spec.radius;
      const dx = prop.position.x - position.x;
      const dz = prop.position.z - position.z;
      if (Math.hypot(dx, dz) > radius * 0.75 + 0.045) continue;
      if (Math.abs(prop.position.y - position.y) > radius + 0.07) continue;
      this.batted.add(prop);
      // Away from the cat, along the way the paw is going.
      const direction = vc.set(velocity.x, 0, velocity.z);
      if (direction.lengthSq() < 0.04) direction.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
      direction.normalize();
      const away = Math.hypot(prop.position.x - locomotion.chest.x, prop.position.z - locomotion.chest.z);
      if (away > 1e-3) {
        direction.x = direction.x * 0.6 + ((prop.position.x - locomotion.chest.x) / away) * 0.4;
        direction.z = direction.z * 0.6 + ((prop.position.z - locomotion.chest.z) / away) * 0.4;
        direction.normalize();
      }
      // A paw has about half a kilo behind it: light things fly, heavy ones rock.
      const heavy = prop.spec.mass > 0.6;
      this.steerStrike(prop, direction, heavy);
      const mass = Math.min(prop.spec.mass, heavy ? 0.8 : 0.5);
      const speed = clamp(velocity.length(), 1.2, 2.0);
      direction.multiplyScalar(mass * speed);
      direction.y = mass * 0.25;
      // Just above its middle: not enough to cartwheel a mug. Something heavy gets a shove near the top, which is how to tip it.
      const point = vb.copy(prop.position);
      point.y += radius * (heavy ? 0.85 : 0.12);
      this.props.strike(prop, direction, point);
      this.emit("bat", prop, paw);
    }
  }

  /**
   * Cats push things off edges, and tip tall things the way they can fall.
   * Turns `direction` (level, unit length) towards a drop beside the thing
   * if there is one roughly that way; failing that, something heavy goes
   * whichever way there is room for it to go over.
   */
  private steerStrike(prop: Prop, direction: THREE.Vector3, heavy: boolean): void {
    const physics = this.physics;
    const position = prop.position;
    const radius = prop.spec.radius;
    let bestScore = 0;
    let bestX = 0;
    let bestZ = 0;
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2;
      const dx = Math.sin(angle);
      const dz = Math.cos(angle);
      const along = dx * direction.x + dz * direction.z;
      // Sideways is fair, and so is hooking it off an edge beside the cat; straight back at the cat is not.
      if (along < -0.7) continue;
      for (const reach of EDGE_REACH) {
        const distance = radius + reach;
        strikeTo.set(position.x + dx * distance, position.y, position.z + dz * distance);
        const floor = physics.groundBelow(strikeTo.x, strikeTo.z, position.y + 0.06, position.y - 0.8, groundSample) ? groundSample.y : -Infinity;
        if (floor > position.y - 0.3) continue;
        // A drop, but only if the way to it is open (the far side of a wall is a drop too).
        if (physics.sweepBall(position, strikeTo, 0.03, "solid") < 1) break;
        // The nearest edge wins; which way the paw was going only settles it between near ones.
        const score = 0.3 + along * 0.25 + (0.32 - reach) * 1.5;
        if (score > bestScore) {
          bestScore = score;
          bestX = dx;
          bestZ = dz;
        }
        break;
      }
    }
    if (bestScore > 0) {
      direction.set(direction.x * 0.2 + bestX * 0.8, 0, direction.z * 0.2 + bestZ * 0.8).normalize();
      return;
    }
    if (!heavy) return;
    const heading = Math.atan2(direction.x, direction.z);
    strikeFrom.set(position.x, position.y + radius, position.z);
    for (const offset of TIP_OFFSETS) {
      const dx = Math.sin(heading + offset);
      const dz = Math.cos(heading + offset);
      strikeTo.set(strikeFrom.x + dx * radius * 3.4, strikeFrom.y, strikeFrom.z + dz * radius * 3.4);
      if (physics.sweepBall(strikeFrom, strikeTo, 0.05, "solid") < 1) continue;
      direction.set(dx, 0, dz);
      return;
    }
  }

  private bite(mouth: THREE.Vector3): boolean {
    if (this.carried) return false;
    const bowl = this.level.bowl;
    if (this.bowlFull && Math.hypot(mouth.x - bowl.x, mouth.z - bowl.z) < 0.22 && Math.abs(mouth.y - bowl.y) < 0.25) {
      // Dinner comes before theft.
      this.controller.eat(bowl, this.kibble * 3.4);
      this.emit("eat");
      return false;
    }
    const carriable = (prop: Prop): boolean => prop.spec.carry !== undefined;
    const wanted = this.pickable;
    let prop = wanted && !wanted.held && !wanted.broken && wanted.position.distanceTo(mouth) < 0.24 + wanted.spec.radius ? wanted : null;
    prop ??= this.props.nearest(mouth, 0.17, carriable);
    if (!prop) return false;
    this.props.hold(prop);
    this.carried = prop;
    if (this.focus === prop) this.focus = null;
    this.pickable = null;
    this.emit("pickUp", prop);
    return true;
  }

  private release(velocity: THREE.Vector3): void {
    const prop = this.carried;
    if (!prop) return;
    this.carried = null;
    this.props.release(prop, velocity);
    this.physics.setLayer(prop.body, "loose");
    this.loose.set(prop, 0.45);
    this.emit("putDown", prop);
  }

  private updateCarry(): void {
    const prop = this.carried;
    if (!prop) return;
    if (prop.broken) {
      this.carried = null;
      this.controller.carrying = false;
      return;
    }
    const controller = this.controller;
    const rotation = controller.headRotation(qa);
    const carry = prop.spec.carry ?? [0, 0, 0];
    // Held crosswise in the teeth, hanging from its carrying point.
    const offset = vb.set(carry[0], carry[1], carry[2]).applyQuaternion(rotation);
    const position = controller.mouth(va).sub(offset);
    position.y -= 0.004;
    this.props.carry(prop, position, rotation);
  }
}
