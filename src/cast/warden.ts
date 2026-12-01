import * as THREE from "three";
import { angleDelta, clamp01 } from "../core/math";
import type { Paths } from "./paths";
import type { Stranger } from "./stranger";
import type { CastWorld } from "./world";

/**
 * Somebody whose job is cats. They walk a beat with a torch, and the torch
 * is the whole of it: in the beam a cat is seen, and anywhere the beam does
 * not reach (behind a bin, under a car, up on a ledge) it is not.
 *
 * Being seen is not being caught. A glimpse makes them stop and come for a
 * look; a good long look brings them after the cat; and only a cat they get
 * right up to on the ground is netted. A cat that is netted is put back
 * where it last was safe, and that is the worst that happens.
 *
 * This is the first moving region a cat must keep out of. The big bird's
 * shadow in the high country is the same idea with wings.
 */

export interface WardenSpec {
  /** How far the torch reaches, metres, and how far to either side of where it points, radians. */
  readonly reach: number;
  readonly spread: number;
  /** How far up off the ground they are standing on a cat stops being something the beam finds. */
  readonly ledge: number;
  /** How far up off their own feet the net reaches for a cat: a table, but not a shelf. */
  readonly netReach: number;
}

export type WardenState = "beat" | "look" | "chase";

const DEFAULTS: WardenSpec = { reach: 7.5, spread: 0.42, ledge: 1.25, netReach: 0.55 };
/** How long a look at somewhere lasts once they have got there, seconds, and how long they keep after a cat they can no longer see. */
const LOOK = 3.2;
const LOSE = 3.5;
const HURRY = 2.5;
/** How near a cat on the ground has to be for the net, metres. */
const NET = 0.95;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();

export class Warden {
  state: WardenState = "beat";
  /** 0..1: how sure they are that there is a cat. */
  suspicion = 0;
  /** True while the cat is in the beam with nothing in the way. */
  seeing = false;
  /** What they have left to work with. */
  hasTorch = true;
  hasNet = true;
  /** How many times the cat has been in the beam and then not been found. */
  slipped = 0;
  /** Which way the torch points, radians about the vertical. */
  beamYaw = 0;
  readonly spec: WardenSpec;
  private readonly seenAt = new THREE.Vector3();
  private timer = 0;
  private unseen = 0;
  private sweep = 0;
  private replan = 0;
  private dazzled = 0;
  /** Seconds for which they are having nothing more to do with any of it: shut in the van, say, with the radio up. */
  private off = 0;

  constructor(private readonly world: CastWorld, readonly stranger: Stranger, private readonly paths: Paths, spec: Partial<WardenSpec> = {}) {
    this.spec = { ...DEFAULTS, ...spec };
    this.beamYaw = stranger.yaw;
  }

  /** Where the torch is. */
  beamFrom(out: THREE.Vector3): THREE.Vector3 {
    const body = this.stranger.body;
    return out.set(body.position.x + Math.sin(body.yaw) * 0.3, body.position.y + 1.1, body.position.z + Math.cos(body.yaw) * 0.3);
  }

  /** Whether something at `point` is in the light. */
  lit(point: THREE.Vector3): boolean {
    const spec = this.spec;
    const from = this.beamFrom(va);
    const dx = point.x - from.x;
    const dz = point.z - from.z;
    const flat = Math.hypot(dx, dz);
    const reach = this.hasTorch ? spec.reach : 1.8;
    if (flat > reach) return false;
    if (point.y - this.stranger.position.y > spec.ledge) return false;
    if (flat > 0.7 && Math.abs(angleDelta(this.beamYaw, Math.atan2(dx, dz))) > (this.hasTorch ? spec.spread : 0.9)) return false;
    const to = vb.set(dx, point.y - from.y, dz);
    const distance = to.length();
    to.multiplyScalar(1 / Math.max(distance, 1e-4));
    return this.world.physics.raycast(from, to, distance, "solid") >= distance - 0.15;
  }

  /** Something made a noise. Loud enough, and near enough, and they go and look. */
  hear(where: THREE.Vector3, loudness: number): void {
    if (this.state !== "beat" || loudness < 0.4 || this.off > 0) return;
    // A crash carries the length of a street. Something only just loud enough does not.
    if (where.distanceTo(this.stranger.position) > 8 + loudness * 24) return;
    this.investigate(where, "What was that?");
  }

  /** Sends them to look at somewhere. */
  investigate(where: THREE.Vector3, line: string | null = "Hm?"): void {
    this.state = "look";
    this.seenAt.copy(where);
    this.timer = LOOK;
    if (line) this.stranger.say(line, "curious");
    this.stranger.walkTo(this.paths.route(this.stranger.position, where), null);
    this.world.tell("warden:look", where);
  }

  update(dt: number): void {
    const world = this.world;
    const cat = world.player;
    const stranger = this.stranger;
    const body = stranger.body;
    this.sweep += dt;
    // The torch goes where they are looking, and from side to side a little as they walk.
    const wantYaw = this.state === "chase" || (this.state === "look" && !stranger.busy)
      ? Math.atan2(this.seenAt.x - body.position.x, this.seenAt.z - body.position.z)
      : body.yaw + Math.sin(this.sweep * 0.9) * 0.3;
    this.beamYaw += angleDelta(this.beamYaw, wantYaw) * (1 - Math.exp(-6 * dt));

    if (this.off > 0) {
      this.off -= dt;
      this.seeing = false;
      this.suspicion = 0;
      if (this.off <= 0) this.stranger.release();
      return;
    }
    this.dazzled = Math.max(0, this.dazzled - dt);
    this.seeing = this.dazzled <= 0 && this.lit(cat.centre);
    const near = Math.hypot(cat.centre.x - body.position.x, cat.centre.z - body.position.z);
    if (this.seeing) {
      // Sat still in it, or creeping, a cat takes longer to be sure of than one running across it.
      const plain = cat.speed > 1 ? 1.5 : cat.sneaking || cat.posture !== "stand" ? 0.55 : 1;
      this.suspicion = clamp01(this.suspicion + dt * plain * (1.5 - near / this.spec.reach));
      this.seenAt.copy(cat.centre);
      this.unseen = 0;
    } else {
      this.suspicion = clamp01(this.suspicion - dt * 0.22);
      this.unseen += dt;
    }

    switch (this.state) {
      case "beat":
        if (this.suspicion > 0.3) this.investigate(this.seenAt, "Hm?");
        break;
      case "look":
        if (this.suspicion >= 1) {
          this.state = "chase";
          this.replan = 0;
          stranger.say(this.hasNet ? "There you are. Come here, puss." : "Oi! Shoo!", "alarmed");
          world.tell("warden:chase", body.position);
          break;
        }
        if (!stranger.busy || !this.walking()) {
          this.timer -= dt;
          if (this.timer <= 0) this.lose("Must have been a rat.");
        }
        break;
      default: {
        this.replan -= dt;
        if (this.replan <= 0) {
          this.replan = 0.5;
          stranger.walkTo(this.paths.route(body.position, this.seenAt), null, HURRY);
        }
        if (near < NET && cat.ground - body.position.y < this.spec.netReach && !cat.airborne) {
          if (this.hasNet) {
            world.tell("warden:netted", cat.centre);
            this.lose(null);
          } else {
            // Nothing to catch it with: it is shouted at, and that is all.
            world.startleCat(body.position.x, body.position.z);
            this.lose("Go on, get out of it!");
          }
        } else if (this.unseen > LOSE) this.lose("Where did it go?");
        break;
      }
    }
  }

  /** Something else has their attention: whatever they were after, they are not after it now, and for `dazzled` seconds they see nothing else either. */
  callOff(line: string | null, dazzled = 0): void {
    this.dazzled = dazzled;
    if (this.state !== "beat") this.lose(line);
  }

  /** Sends them off to `where` and out of it all for `seconds`: they see nothing and hear nothing until it is over, and then go back to their beat. */
  standDown(where: readonly THREE.Vector3[], seconds: number, line: string | null): void {
    if (line) this.stranger.say(line, "alarmed");
    this.state = "beat";
    this.suspicion = 0;
    this.seeing = false;
    this.off = seconds;
    this.stranger.walkTo(where, null, HURRY);
    this.world.tell("warden:off", this.stranger.position);
  }

  /** True while they are having nothing to do with any of it. */
  get away(): boolean {
    return this.off > 0;
  }

  private walking(): boolean {
    return this.stranger.body.speed > 0.05;
  }

  /** Gives it up and goes back to the beat. */
  private lose(line: string | null): void {
    if (line) this.stranger.say(line, "calm");
    this.state = "beat";
    this.suspicion = 0;
    this.slipped += 1;
    this.stranger.release();
    this.world.tell("warden:lost", this.stranger.position);
  }
}
