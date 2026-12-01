import * as THREE from "three";
import { Random, smoothstep } from "../core/math";
import { inZone, type Zone } from "../world/level";
import type { CastWorld } from "./world";

/**
 * A flock: pigeons, mostly. They are the weather of a place. They come down
 * together onto a patch of ground and walk about on it, and when something
 * frightens one of them they all go up at once and sit somewhere high until
 * it has gone quiet.
 *
 * Which way they go is away from what frightened them, so where a cat comes
 * at them from decides what they fly over. That is all the cleverness a
 * flock has, and it is enough to make a tool of them.
 */

/** A bird as whoever draws it sees it. The garden bird is one as well. */
export interface BirdLike {
  readonly state: "flying" | "perched" | "caught" | "away";
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly heading: number;
  /** 0..1 as its head goes down to the ground. */
  readonly peck: number;
}

export interface FlockSpec {
  readonly id: string;
  readonly count: number;
  /** The patches of ground they come down to: the middle of each, and how far from it they stray. */
  readonly grounds: readonly { readonly centre: THREE.Vector3; readonly radius: number }[];
  /** The high places they go up to. Each is the middle of a ledge that runs along x or z. */
  readonly roosts: readonly { readonly centre: THREE.Vector3; readonly along: "x" | "z" }[];
  readonly seed?: number;
  /** True for a flock that starts up on a roost, and stays there until something lets it out. */
  readonly shut?: boolean;
}

/** How fast they fly, m/s. */
const FLIGHT = 5.2;
/** A cat this near any of them puts them all up, however it comes; one coming faster than `BRISK` does from `SEEN_FROM`. */
const TOO_CLOSE = 1.1;
const BRISK = 1.1;
const SEEN_FROM = 3.4;
/** How long they sit up out of the way before coming down again, seconds, least and most. */
const UP_FOR = [9, 15] as const;

class Pigeon implements BirdLike {
  state: "flying" | "perched" | "caught" | "away" = "perched";
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  heading = 0;
  peck = 0;
  readonly from = new THREE.Vector3();
  readonly to = new THREE.Vector3();
  /** Seconds until it takes off, once told to; then how far through its flight it is, and how long that flight is. */
  delay = 0;
  clock = 0;
  length = 1;
  /** Until its next step on the ground, and how long its head stays down. */
  nextHop = 1;
  pecking = 0;
  /** True while it is down on the ground and not up on a ledge. */
  down = false;
}

const va = new THREE.Vector3();

export class Flock {
  readonly id: string;
  readonly birds: readonly Pigeon[];
  /** True while they are down on the ground, all of them. */
  down = false;
  /** How many times the whole of it has been put up at once from the ground. */
  flights = 0;
  /** Where the last flight went from and to. */
  readonly wentFrom = new THREE.Vector3();
  readonly wentTo = new THREE.Vector3();
  /** True for a flock that is shut in somewhere and has not been let out. */
  shut: boolean;

  private readonly random: Random;
  private ground = 0;
  private roost = 0;
  private stay: number;
  /** How many of them are in the air. */
  aloft = 0;

  constructor(private readonly world: CastWorld, private readonly spec: FlockSpec) {
    this.id = spec.id;
    this.random = new Random(spec.seed ?? 0xf10c);
    this.shut = spec.shut ?? false;
    const birds: Pigeon[] = [];
    for (let index = 0; index < spec.count; index += 1) birds.push(new Pigeon());
    this.birds = birds;
    this.stay = this.random.range(2, 4);
    if (this.shut) birds.forEach((bird, index) => this.perch(bird, index, 0));
    else {
      this.down = true;
      birds.forEach((bird) => {
        this.spot(bird.position, 0);
        bird.heading = this.random.range(0, Math.PI * 2);
        bird.down = true;
        bird.nextHop = this.random.range(0.2, 2);
      });
    }
  }

  /** The middle of the ground they are on, or were last on. */
  get centre(): THREE.Vector3 {
    return (this.spec.grounds[this.ground] as { centre: THREE.Vector3 }).centre;
  }

  /** Whether their last flight took them over `zone`, whatever height they were at when they did. */
  wentOver(zone: Zone): boolean {
    for (let step = 0; step <= 16; step += 1) {
      va.lerpVectors(this.wentFrom, this.wentTo, step / 16);
      va.y = (zone.min.y + zone.max.y) / 2;
      if (inZone(zone, va)) return true;
    }
    return false;
  }

  /** Lets out a flock that was shut in: they go up and off, and from then on come and go like any other. */
  letOut(): void {
    if (!this.shut) return;
    this.shut = false;
    this.takeOff(this.centre, true);
  }

  /** Something loud has happened at `where`. */
  hear(where: THREE.Vector3, loudness: number): void {
    if (this.down && loudness > 0.3 && where.distanceTo(this.centre) < 6) this.scare(where);
  }

  /** Puts them up, away from `from`. */
  scare(from: THREE.Vector3): void {
    if (this.shut || !this.down) return;
    // The roost that is most nearly straight away from whatever it was.
    const centre = this.centre;
    const ax = centre.x - from.x;
    const az = centre.z - from.z;
    const length = Math.hypot(ax, az) || 1;
    let best = 0;
    let bestDot = -Infinity;
    this.spec.roosts.forEach((roost, index) => {
      const rx = roost.centre.x - centre.x;
      const rz = roost.centre.z - centre.z;
      const dot = (rx * ax + rz * az) / (length * (Math.hypot(rx, rz) || 1));
      if (dot > bestDot) {
        bestDot = dot;
        best = index;
      }
    });
    this.roost = best;
    this.takeOff(from, false);
  }

  private takeOff(from: THREE.Vector3, out: boolean): void {
    const roost = (this.spec.roosts[this.roost] as { centre: THREE.Vector3 }).centre;
    const whole = this.down || out;
    this.down = false;
    this.wentFrom.copy(out ? roost : this.centre);
    this.birds.forEach((bird, index) => {
      bird.from.copy(bird.position);
      if (out) {
        // Out, and round, and back to where they came from when it is quiet.
        this.roost = (this.roost + 1) % this.spec.roosts.length;
        this.perchPoint(bird.to, index, this.roost);
      } else this.perchPoint(bird.to, index, this.roost);
      // The nearest go first, and the rest a moment after: one clap of wings and not a roll of them.
      bird.delay = Math.min(0.3, bird.position.distanceTo(from) * 0.05) + this.random.range(0, 0.08);
      bird.clock = 0;
      bird.length = Math.max(0.7, bird.from.distanceTo(bird.to) / FLIGHT);
      bird.down = false;
      bird.state = "flying";
      bird.peck = 0;
    });
    this.wentTo.copy((this.spec.roosts[this.roost] as { centre: THREE.Vector3 }).centre);
    this.aloft = this.birds.length;
    this.stay = this.random.range(UP_FOR[0], UP_FOR[1]);
    if (whole) {
      this.flights += 1;
      this.world.tell(`flock:up:${this.id}`, this.wentFrom);
    }
  }

  update(dt: number): void {
    const player = this.world.player;
    if (this.down) {
      let nearest = Infinity;
      for (const bird of this.birds) nearest = Math.min(nearest, Math.hypot(bird.position.x - player.chest.x, bird.position.z - player.chest.z));
      const level = Math.abs(player.chest.y - this.centre.y) < 1.2;
      if (level && (nearest < TOO_CLOSE || (player.speed > BRISK && nearest < SEEN_FROM) || (player.airborne && nearest < 2))) this.scare(player.chest);
    }
    let flying = 0;
    for (const bird of this.birds) {
      if (bird.state === "flying") {
        flying += 1;
        this.fly(bird, dt);
      } else if (bird.down) this.forage(bird, dt);
      else bird.velocity.set(0, 0, 0);
    }
    this.aloft = flying;
    if (this.down || this.shut || flying > 0) return;
    // Up on the ledge, all of them: after a while, and if the cat is not sat under them, down they come again.
    this.stay -= dt;
    if (this.stay > 0) return;
    const grounds = this.spec.grounds;
    const pick = Math.floor(this.random.range(0, grounds.length)) % grounds.length;
    const ground = grounds[pick] as { centre: THREE.Vector3; radius: number };
    if (Math.hypot(ground.centre.x - player.chest.x, ground.centre.z - player.chest.z) < ground.radius + 3.5) {
      this.stay = 2;
      return;
    }
    this.ground = pick;
    for (const bird of this.birds) {
      bird.from.copy(bird.position);
      this.spot(bird.to, pick);
      bird.delay = this.random.range(0, 0.9);
      bird.clock = 0;
      bird.length = Math.max(0.7, bird.from.distanceTo(bird.to) / FLIGHT);
      bird.state = "flying";
      bird.down = true;
    }
    this.landing = true;
  }

  /** True from setting off for the ground until the last of them is on it. */
  private landing = false;

  private fly(bird: Pigeon, dt: number): void {
    if (bird.delay > 0) {
      bird.delay -= dt;
      bird.velocity.set(0, 0, 0);
      return;
    }
    bird.clock += dt;
    const s = Math.min(1, bird.clock / bird.length);
    const along = 1 - Math.pow(1 - s, 1.6);
    va.lerpVectors(bird.from, bird.to, along);
    // Up and over, and not straight through whatever stands between.
    va.y += Math.sin(Math.PI * along) * Math.min(1.6, bird.from.distanceTo(bird.to) * 0.2) * smoothstep(0, 0.15, s);
    bird.velocity.subVectors(va, bird.position).multiplyScalar(1 / Math.max(dt, 1e-4));
    bird.position.copy(va);
    if (bird.velocity.x * bird.velocity.x + bird.velocity.z * bird.velocity.z > 0.01) bird.heading = Math.atan2(bird.velocity.x, bird.velocity.z);
    if (s < 1) return;
    bird.state = "perched";
    bird.velocity.set(0, 0, 0);
    bird.nextHop = this.random.range(0.3, 1.5);
    if (this.landing && this.birds.every((other) => other.state === "perched")) {
      this.landing = false;
      this.down = true;
    }
  }

  private forage(bird: Pigeon, dt: number): void {
    bird.velocity.set(0, 0, 0);
    bird.pecking -= dt;
    bird.peck += ((bird.pecking > 0 ? 1 : 0) - bird.peck) * (1 - Math.exp(-14 * dt));
    bird.nextHop -= dt;
    if (bird.nextHop > 0) return;
    const random = this.random;
    bird.nextHop = random.range(0.4, 1.6);
    bird.pecking = random.chance(0.6) ? random.range(0.25, 0.5) : 0;
    const ground = this.spec.grounds[this.ground] as { centre: THREE.Vector3; radius: number };
    bird.heading += random.signed() * 1.2;
    const outX = bird.position.x - ground.centre.x;
    const outZ = bird.position.z - ground.centre.z;
    if (Math.hypot(outX, outZ) > ground.radius * 0.85) bird.heading = Math.atan2(-outX, -outZ) + random.signed() * 0.5;
    const step = random.range(0.05, 0.13);
    bird.position.x += Math.sin(bird.heading) * step;
    bird.position.z += Math.cos(bird.heading) * step;
  }

  /** Somewhere on a patch of ground. */
  private spot(out: THREE.Vector3, ground: number): void {
    const patch = this.spec.grounds[ground] as { centre: THREE.Vector3; radius: number };
    const angle = this.random.range(0, Math.PI * 2);
    const radius = Math.sqrt(this.random.next()) * patch.radius;
    out.set(patch.centre.x + Math.sin(angle) * radius, patch.centre.y + 0.004, patch.centre.z + Math.cos(angle) * radius);
  }

  /** The place on a ledge that is this bird's: they sit in a row along it. */
  private perchPoint(out: THREE.Vector3, index: number, roost: number): void {
    const ledge = this.spec.roosts[roost] as { centre: THREE.Vector3; along: "x" | "z" };
    const offset = (index - (this.spec.count - 1) / 2) * 0.17;
    out.copy(ledge.centre);
    if (ledge.along === "x") out.x += offset;
    else out.z += offset;
  }

  private perch(bird: Pigeon, index: number, roost: number): void {
    this.perchPoint(bird.position, index, roost);
    bird.state = "perched";
    bird.down = false;
    bird.heading = this.random.range(0, Math.PI * 2);
  }
}
