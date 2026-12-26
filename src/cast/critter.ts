import * as THREE from "three";
import type { GroundSample } from "../cat/environment";
import { angleDelta, clamp, damp } from "../core/math";
import { inZone, type Zone } from "../world/level";
import type { Prop } from "../world/props";
import type { Paths } from "./paths";
import type { CastWorld } from "./world";

/**
 * Any animal that is not a cat, a dog on a rope, or a bird in a flock: the
 * rabbits and the tortoise in the pound, the fox and the hedgehog at the
 * campsite, the marmots, the goats and the lynx in the high country. They
 * are all the same small machine with different legs: somewhere they live,
 * a pace, a distance at which a cat is too near, and an errand they can be
 * sent on by the scene of the place (go there, follow that, take this).
 *
 * None of them decides anything about the story. A fox does not know that
 * it is stealing breakfast: it is told to go to the sausage and take it
 * home, and the scene says what that meant.
 */

export type CritterKind =
  | "rabbit" | "tortoise" | "dog" | "parrot"
  | "fox" | "badger" | "hedgehog" | "duck" | "duckling" | "frog"
  | "marmot" | "goat" | "deer" | "lynx";

export interface CritterSpec {
  readonly id: string;
  readonly kind: CritterKind;
  /** Where it is when nothing is going on, and which way it faces there. */
  readonly home: THREE.Vector3;
  readonly yaw?: number;
  /** How fast it goes about its business, and how fast when it hurries, m/s. */
  readonly pace?: number;
  readonly run?: number;
  /** Where it potters about when left to itself. Without one it stays at home. */
  readonly range?: Zone;
  /** How near a cat may come before it is off, metres. Nought, or left out, and it does not mind cats. */
  readonly shy?: number;
  /** True for a thing with wings: it goes straight to where it is sent, at the height it is sent to. */
  readonly flies?: boolean;
  /** Bigger or smaller than the usual one, as a multiple. */
  readonly size?: number;
  readonly tint?: number;
}

export type CritterMode = "home" | "wander" | "go" | "follow" | "flee" | "stay";

const PACE: Record<CritterKind, readonly [number, number]> = {
  rabbit: [0.6, 3.2],
  tortoise: [0.09, 0.12],
  dog: [1.0, 3.4],
  parrot: [1.8, 3.5],
  fox: [1.0, 4.6],
  badger: [0.7, 1.8],
  hedgehog: [0.25, 0.5],
  duck: [0.35, 0.8],
  duckling: [0.35, 0.9],
  frog: [0.5, 1.6],
  marmot: [0.6, 2.6],
  goat: [0.5, 1.6],
  deer: [0.8, 4.0],
  lynx: [0.7, 2.4],
};

/** How wide each is, for not walking into things, metres. */
const GIRTH: Record<CritterKind, number> = {
  rabbit: 0.09, tortoise: 0.12, dog: 0.18, parrot: 0.08, fox: 0.13, badger: 0.17, hedgehog: 0.08, duck: 0.1, duckling: 0.05, frog: 0.05,
  marmot: 0.11, goat: 0.2, deer: 0.24, lynx: 0.2,
};

/** Where its mouth is, ahead of its middle and up off the ground, metres: where whatever it carries is carried. */
const MOUTH: Partial<Record<CritterKind, readonly [number, number]>> = { fox: [0.38, 0.375], dog: [0.45, 0.49], badger: [0.39, 0.14], lynx: [0.45, 0.55] };

const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class Critter {
  readonly id: string;
  readonly kind: CritterKind;
  readonly spec: CritterSpec;
  readonly position = new THREE.Vector3();
  heading: number;
  /** How fast it is going, m/s. */
  speed = 0;
  mode: CritterMode;
  /** 0..1: how much it has its eye on something. Ears up, head up. */
  alert = 0;
  /** What it has in its mouth. */
  carrying: Prop | null = null;
  /** True while it has its eyes shut on purpose at the player's cat (it is one that speaks cat). */
  blinking = false;
  /** True for a thing that has been put out of the way and is not to be drawn or counted. */
  gone = false;
  /** A way round things, for one that has somewhere to get to past walls. */
  paths: Paths | null = null;
  /** Seconds it has been where it was sent, doing nothing. */
  idle = 0;

  private readonly target = new THREE.Vector3();
  private route: THREE.Vector3[] = [];
  private then: (() => void) | null = null;
  private hurry = false;
  private leader: (() => THREE.Vector3) | null = null;
  private gap = 0.6;
  private wait = 0;
  private stuck = 0;
  private replan = 0;
  private seed: number;

  constructor(private readonly world: CastWorld, spec: CritterSpec) {
    this.spec = spec;
    this.id = spec.id;
    this.kind = spec.kind;
    this.position.copy(spec.home);
    this.heading = spec.yaw ?? 0;
    this.target.copy(spec.home);
    this.mode = spec.range ? "wander" : "home";
    this.seed = 0;
    for (const letter of spec.id) this.seed = (this.seed * 31 + letter.charCodeAt(0)) % 9973;
    this.wait = (this.seed % 7) * 0.4;
  }

  get pace(): number {
    return this.spec.pace ?? PACE[this.kind][0];
  }

  get sprint(): number {
    return this.spec.run ?? PACE[this.kind][1];
  }

  get size(): number {
    return this.spec.size ?? 1;
  }

  /** True while it is on its way somewhere it was sent. */
  get busy(): boolean {
    return this.mode === "go" && this.then !== null;
  }

  /** How far the player's cat is from it, along the ground. */
  get apart(): number {
    const cat = this.world.player.centre;
    return Math.hypot(cat.x - this.position.x, cat.z - this.position.z);
  }

  /** Sends it somewhere, by way of the paths if it has them, and says what to do when it is there. */
  goTo(point: THREE.Vector3, hurry = false, then: (() => void) | null = null): void {
    this.mode = "go";
    this.hurry = hurry;
    this.then = then;
    this.leader = null;
    // Near enough, it is gone to straight: what is in the way may be a door that is opening for it.
    const far = Math.hypot(point.x - this.position.x, point.z - this.position.z) > 4;
    this.route = this.paths && !this.spec.flies && far ? this.paths.route(this.position, point) : [point.clone()];
    if (this.route.length === 0) this.route = [point.clone()];
    this.target.copy(this.route[0] as THREE.Vector3);
    this.stuck = 0;
  }

  /** Keeps it `gap` behind whatever `leader` says, for as long as nobody says otherwise. */
  follow(leader: () => THREE.Vector3, gap = 0.6): void {
    this.mode = "follow";
    this.leader = leader;
    this.gap = gap;
    this.then = null;
  }

  /** Stops it where it is, until it is sent somewhere else. */
  stay(): void {
    this.mode = "stay";
    this.then = null;
    this.leader = null;
    this.target.copy(this.position);
  }

  /** Lets it go back to its own business. */
  release(): void {
    this.mode = this.spec.range ? "wander" : "home";
    this.then = null;
    this.leader = null;
    this.target.copy(this.spec.range ? this.position : this.spec.home);
  }

  /** Puts it somewhere at once. */
  place(point: THREE.Vector3, yaw = this.heading): void {
    this.position.copy(point);
    this.heading = yaw;
    this.target.copy(point);
    this.route = [];
  }

  /** Takes something in its mouth. */
  take(prop: Prop): void {
    if (this.carrying) this.drop();
    this.world.props.hold(prop);
    this.carrying = prop;
  }

  /** Lets go of whatever it had, at its feet. */
  drop(): Prop | null {
    const prop = this.carrying;
    if (!prop) return null;
    this.carrying = null;
    this.world.props.release(prop, va.set(0, 0, 0));
    return prop;
  }

  update(dt: number): void {
    if (this.gone) return;
    const world = this.world;
    const cat = world.player;
    this.wait = Math.max(0, this.wait - dt);
    const apart = this.apart;
    const level = Math.abs(cat.ground - this.position.y) < 0.7;
    const shy = this.spec.shy ?? 0;
    this.alert = damp(this.alert, shy > 0 && apart < shy * 2 && level ? 1 : this.mode === "flee" ? 1 : 0, 4, dt);

    // Too near: off, away from it, whatever it was doing on its own account. Errands and following are not given up for a cat.
    if (shy > 0 && apart < shy && level && (this.mode === "wander" || this.mode === "home" || this.mode === "flee")) {
      const away = Math.atan2(this.position.x - cat.centre.x, this.position.z - cat.centre.z);
      const range = this.spec.range;
      let best = -Infinity;
      for (const bend of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
        const x = this.position.x + Math.sin(away + bend) * shy * 1.4;
        const z = this.position.z + Math.cos(away + bend) * shy * 1.4;
        va.set(x, this.position.y, z);
        if (range && !inZone(range, va.setY(range.min.y + 0.01))) continue;
        const clear = this.open(this.position, va.set(x, this.position.y, z));
        const score = clear - Math.abs(bend) * 0.2;
        if (score > best) {
          best = score;
          this.target.set(x, this.position.y, z);
        }
      }
      this.mode = "flee";
    } else if (this.mode === "flee" && apart > shy * 1.6) {
      this.mode = this.spec.range ? "wander" : "home";
      this.target.copy(this.spec.range ? this.position : this.spec.home);
      this.wait = 1;
    }

    let pace = this.pace;
    switch (this.mode) {
      case "home":
        this.target.copy(this.spec.home);
        break;
      case "wander": {
        const range = this.spec.range as Zone;
        if (this.wait <= 0 && this.flat(this.target) < 0.12) {
          // Somewhere else in its patch, not far, after a moment.
          this.seed = (this.seed * 1103 + 12345) % 65521;
          const r1 = (this.seed % 1000) / 1000;
          this.seed = (this.seed * 1103 + 12345) % 65521;
          const r2 = (this.seed % 1000) / 1000;
          const x = clamp(this.position.x + (r1 - 0.5) * 3, range.min.x, range.max.x);
          const z = clamp(this.position.z + (r2 - 0.5) * 3, range.min.z, range.max.z);
          this.target.set(x, this.position.y, z);
          this.wait = 1.2 + r1 * 3;
        }
        if (this.wait > 0 && this.flat(this.target) < 0.12) pace = 0;
        break;
      }
      case "go": {
        if (this.hurry) pace = this.sprint;
        if (this.flat(this.target) < 0.15 || (this.spec.flies && this.position.distanceTo(this.target) < 0.15)) {
          const next = this.route.shift();
          if (next && this.route.length > 0) this.target.copy(this.route[0] as THREE.Vector3);
          else if (next === undefined || this.route.length === 0) {
            const then = this.then;
            this.then = null;
            this.idle += dt;
            pace = 0;
            then?.();
          }
        } else this.idle = 0;
        break;
      }
      case "follow": {
        const lead = this.leader?.();
        if (lead) {
          const dx = this.position.x - lead.x;
          const dz = this.position.z - lead.z;
          const far = Math.hypot(dx, dz);
          this.replan -= dt;
          if (far > this.gap) {
            this.target.set(lead.x + (dx / far) * this.gap, lead.y, lead.z + (dz / far) * this.gap);
            if (far > this.gap * 3) pace = this.sprint * 0.7;
            // Round by the way, when there is a wall between.
            if (this.paths && !this.spec.flies) {
              if (this.replan <= 0) {
                this.replan = 0.8;
                this.route = this.open(this.position, vb.copy(this.target)) < 1 ? this.paths.route(this.position, this.target) : [];
              }
              while (this.route.length > 1 && this.flat(this.route[0] as THREE.Vector3) < 0.2) this.route.shift();
              if (this.route.length > 1) this.target.copy(this.route[0] as THREE.Vector3);
            }
          } else this.target.copy(this.position);
        }
        break;
      }
      case "flee":
        pace = this.sprint;
        break;
      default:
        this.target.copy(this.position);
        break;
    }

    // Towards the target, round nothing: it waits a moment against a wall and then thinks of something else.
    const dx = this.target.x - this.position.x;
    const dz = this.target.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    let want = 0;
    if (distance > 0.05 && pace > 0) {
      want = Math.min(pace, distance * 3);
      const yaw = Math.atan2(dx, dz);
      this.heading += clamp(angleDelta(this.heading, yaw), -7 * dt, 7 * dt);
    }
    this.speed = damp(this.speed, want, 8, dt);
    const step = this.speed * dt;
    if (step > 1e-5) {
      const yaw = this.heading;
      const nx = this.position.x + Math.sin(yaw) * step;
      const nz = this.position.z + Math.cos(yaw) * step;
      if (this.spec.flies) {
        this.position.x = nx;
        this.position.z = nz;
      } else if (this.open(this.position, va.set(nx, this.position.y, nz)) >= 1 && this.footing(nx, nz)) {
        this.position.x = nx;
        this.position.z = nz;
        this.position.y = sample.y;
        this.stuck = 0;
      } else if (this.open(this.position, va.set(nx, this.position.y, this.position.z)) >= 1 && Math.abs(nx - this.position.x) > step * 0.15 && this.footing(nx, this.position.z)) {
        // Along whatever it has come up against, the way that still gets it somewhere.
        this.position.x = nx;
        this.position.y = sample.y;
      } else if (this.open(this.position, va.set(this.position.x, this.position.y, nz)) >= 1 && Math.abs(nz - this.position.z) > step * 0.15 && this.footing(this.position.x, nz)) {
        this.position.z = nz;
        this.position.y = sample.y;
      } else {
        this.stuck += dt;
        this.speed = 0;
        if (this.stuck > 0.6) {
          this.stuck = 0;
          if (this.mode === "wander" || this.mode === "flee") this.target.copy(this.position);
          else if (this.mode === "go" && this.route.length > 1) {
            this.route.shift();
            this.target.copy(this.route[0] as THREE.Vector3);
          } else if (this.mode === "go") {
            // Nothing else on the way to try: a step out to one side, whichever is clear, and then on.
            const side = this.heading + Math.PI / 2;
            for (const sign of [1, -1]) {
              const detour = new THREE.Vector3(this.position.x + Math.sin(side) * sign * 0.6, this.position.y, this.position.z + Math.cos(side) * sign * 0.6);
              if (this.open(this.position, detour) < 1) continue;
              this.route.unshift(detour);
              if (this.route.length === 1) this.route.push(this.target.clone());
              this.target.copy(detour);
              break;
            }
          }
        }
      }
    }
    if (this.spec.flies) {
      const height = this.target.y;
      this.position.y = damp(this.position.y, height, distance > 0.3 ? 2.5 : 6, dt);
    }

    // What it has in its mouth goes where its mouth goes.
    const prop = this.carrying;
    if (prop) {
      const [ahead, up] = MOUTH[this.kind] ?? [0.2, 0.15];
      const size = this.size;
      vb.set(this.position.x + Math.sin(this.heading) * ahead * size, this.position.y + up * size, this.position.z + Math.cos(this.heading) * ahead * size);
      world.props.carry(prop, vb, turn.setFromAxisAngle(UP, this.heading + Math.PI / 2));
    }
  }

  private flat(point: THREE.Vector3): number {
    return Math.hypot(point.x - this.position.x, point.z - this.position.z);
  }

  /** How far along from `from` to `to` it could go before it walked into something, 0..1. */
  private open(from: THREE.Vector3, to: THREE.Vector3): number {
    const girth = GIRTH[this.kind] * this.size;
    const lift = Math.max(girth + 0.05, 0.12);
    return this.world.physics.sweepBall(vc.set(from.x, from.y + lift, from.z), vd.set(to.x, from.y + lift, to.z), girth, "solid");
  }

  /** Whether there is ground under `x, z` it can walk onto from where it is: not a drop, not a wall. Leaves the height in `sample`. */
  private footing(x: number, z: number): boolean {
    const y = this.position.y;
    if (!this.world.physics.groundBelow(x, z, y + 0.25, y - 0.35, sample)) return false;
    return true;
  }
}
