import * as THREE from "three";
import type { GroundSample } from "../cat/environment";
import { lerp, smoothstep } from "../core/math";
import type { Physics } from "../physics/physics";
import { Fly, type FlyThreat } from "./fly";

/**
 * The bird in the garden.
 *
 * As far as the cat's eyes and paws go it is the fly over again: something
 * small and alive to be watched, crept up on and sprung at, so it stands
 * where the fly stands in the simulation and answers to the same questions.
 * How it behaves is its own. It comes down onto the lawn to look for worms,
 * hopping about and putting its head down, and it keeps an eye out while it
 * does. A cat that walks towards it is seen from a long way off, and the
 * bird is on the fence before the cat has got anywhere. A cat that creeps
 * can get within a spring of it. That is the whole of stalking.
 *
 * Caught, it is under the cat's paws for a moment and then gone over the
 * fence, short of a feather and no worse. Another one, or the same one,
 * comes back in a while.
 */

/** How fast it flies, m/s. */
const FLIGHT = 3.8;
/** However it is being come at, this is too near, metres. */
const TOO_CLOSE = 0.6;
/** A cat going faster than this is not creeping, and is seen from `SEEN_FROM` and further the faster it comes. */
const CREEP = 0.56;
const SEEN_FROM = 2.1;
/** How near a cat that has climbed up after it may come, metres. */
const UP_HERE = 1.0;
/** How long it is under the cat's paws before it gets out from under them, seconds. */
const HELD = 0.9;
/** How long a hop takes, seconds, and how high it goes. */
const HOP = 0.16;
const HOP_HEIGHT = 0.035;
/** Anything this far off the ground is somewhere to sit and look down from, and not somewhere to look for worms. */
const HIGH = 0.8;

const ground: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const AXES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export class Bird extends Fly {
  override readonly kind = "bird";
  /** 0..1 as its head goes down to the grass. */
  peck = 0;
  /** True while it is up on something, out of reach. */
  high = true;

  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private flightTime = 0;
  private flightLength = 1;
  /** True from getting out from under the cat's paws until it is out of sight. */
  private leaving = false;
  private readonly hopFrom = new THREE.Vector3();
  private readonly hopTo = new THREE.Vector3();
  /** Seconds into a hop, or negative between hops. */
  private hopClock = -1;
  private nextHop = 1;
  private pecking = 0;

  /**
   * `lawn` is the middle of the ground it comes down to, and `radius` how
   * far from there it strays; `perches` are the places it goes up to, out of
   * a cat's reach.
   */
  constructor(physics: Physics, lawn: THREE.Vector3, private readonly perches: readonly THREE.Vector3[], private readonly radius = 3.2, seed = 0xb1d) {
    super(physics, lawn, seed);
    if (perches.length === 0) throw new Error("A bird needs somewhere to perch.");
    this.settle(this.random.pick(perches), this.random.range(3, 6));
  }

  override get about(): boolean {
    return super.about && !this.leaving;
  }

  override update(dt: number, threat: FlyThreat | null): void {
    this.age += dt;
    switch (this.state) {
      case "away":
        if (this.age >= this.stay) this.settle(this.random.pick(this.perches), this.random.range(3, 6));
        break;
      case "caught":
        // Held down, and then not.
        if (this.age >= HELD) {
          this.leaving = true;
          // Over the nearest way out and on, until it is too small to see.
          const away = this.furthest(threat?.position ?? this.position);
          vb.set(away.x - this.position.x, 0, away.z - this.position.z).normalize();
          this.takeWing(va.copy(this.position).addScaledVector(vb, 11).setY(away.y + 4.5));
        }
        break;
      case "perched":
        if (this.high) this.lookDown(dt, threat);
        else this.forage(dt, threat);
        break;
      default:
        this.wing(dt);
        break;
    }
  }

  override scare(from: THREE.Vector3): void {
    if (this.state === "perched" && !this.high) this.takeWing(this.furthest(from));
  }

  override perchAt(point: THREE.Vector3, seconds: number, normal = UP): void {
    super.perchAt(point, seconds, normal);
    this.high = point.y > HIGH;
    this.leaving = false;
    this.hopClock = -1;
    // Sat there for a picture, it sits still.
    this.nextHop = seconds;
    this.peck = 0;
  }

  // ---- up on something ---------------------------------------------------------------------

  private settle(point: THREE.Vector3, seconds: number): void {
    super.perchAt(point, seconds);
    this.high = point.y > HIGH;
    this.leaving = false;
    this.hopClock = -1;
    this.nextHop = this.random.range(0.4, 1.2);
    this.peck = 0;
  }

  private lookDown(dt: number, threat: FlyThreat | null): void {
    this.stay -= dt;
    this.peck = Math.max(0, this.peck - dt * 6);
    this.nextHop -= dt;
    if (this.nextHop <= 0) {
      // A look this way, and a look that.
      this.nextHop = this.random.range(0.6, 1.8);
      this.heading += this.random.signed() * 1.2;
    }
    if (threat && threat.position.distanceTo(this.position) < UP_HERE) {
      this.takeWing(this.furthest(threat.position));
      return;
    }
    if (this.stay > 0) return;
    if (this.chooseLawn(threat)) this.takeWing(va);
    else this.stay = 1.5;
  }

  /** The perch furthest from `from`, other than the one it is on. */
  private furthest(from: THREE.Vector3): THREE.Vector3 {
    let best = this.perches[0] as THREE.Vector3;
    let far = -1;
    for (const perch of this.perches) {
      if (perch.distanceToSquared(this.position) < 0.04) continue;
      const distance = Math.hypot(perch.x - from.x, perch.z - from.z);
      if (distance > far) {
        far = distance;
        best = perch;
      }
    }
    return best;
  }

  /** Somewhere on the grass to come down: open, level, and nowhere near a cat. Left in `va`. */
  private chooseLawn(threat: FlyThreat | null): boolean {
    const random = this.random;
    const physics = this.physics;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const angle = random.range(0, Math.PI * 2);
      const radius = Math.sqrt(random.next()) * this.radius;
      const x = this.haunt.x + Math.sin(angle) * radius;
      const z = this.haunt.z + Math.cos(angle) * radius;
      if (threat && Math.hypot(threat.position.x - x, threat.position.z - z) < 3) continue;
      if (!this.open(x, z)) continue;
      va.set(x, ground.y + 0.004, z);
      vb.set(x, ground.y + 0.1, z);
      if (physics.raycast(vb, UP, 1.6, "solid") < 1.6) continue;
      return true;
    }
    return false;
  }

  /** Whether there is level grass at a spot with room round it. Leaves the ground there in `ground`. */
  private open(x: number, z: number): boolean {
    const physics = this.physics;
    const level = this.haunt.y;
    if (!physics.groundBelow(x, z, level + 0.3, level - 0.2, ground) || Math.abs(ground.y - level) > 0.08) return false;
    const y = ground.y;
    va.set(x, y + 0.1, z);
    for (const [dx, dz] of AXES) {
      vb.set(x + dx * 0.25, y + 0.1, z + dz * 0.25);
      if (physics.sweepBall(va, vb, 0.04, "solid") < 1) return false;
    }
    ground.y = y;
    return true;
  }

  // ---- on the grass ------------------------------------------------------------------------

  private forage(dt: number, threat: FlyThreat | null): void {
    this.stay -= dt;
    const position = this.position;
    if (threat && !threat.sprung && Math.abs(threat.position.y - position.y) < 1) {
      const near = Math.hypot(threat.position.x - position.x, threat.position.z - position.z);
      if (near < TOO_CLOSE || (threat.speed > CREEP && near < SEEN_FROM + threat.speed * 0.7)) {
        this.takeWing(this.furthest(threat.position));
        return;
      }
    }
    if (this.stay <= 0) {
      this.takeWing(this.random.pick(this.perches));
      return;
    }
    if (this.hopClock >= 0) {
      this.hopClock += dt;
      const s = Math.min(1, this.hopClock / HOP);
      position.lerpVectors(this.hopFrom, this.hopTo, s);
      position.y += Math.sin(Math.PI * s) * HOP_HEIGHT;
      this.peck = Math.max(0, this.peck - dt * 10);
      if (s >= 1) {
        this.hopClock = -1;
        this.nextHop = this.random.range(0.5, 1.9);
        this.pecking = this.random.chance(0.7) ? this.random.range(0.25, 0.5) : 0;
      }
      return;
    }
    // Head down for a moment, then up again to look about.
    this.pecking -= dt;
    this.peck = lerp(this.peck, this.pecking > 0 ? 1 : 0, 1 - Math.exp(-18 * dt));
    this.nextHop -= dt;
    if (this.nextHop > 0) return;
    const random = this.random;
    this.heading += random.signed() * 1.3;
    // Not off the edge of what it knows.
    const outX = position.x - this.haunt.x;
    const outZ = position.z - this.haunt.z;
    if (Math.hypot(outX, outZ) > this.radius * 0.85) this.heading = Math.atan2(-outX, -outZ) + random.signed() * 0.5;
    const length = random.range(0.1, 0.26);
    const x = position.x + Math.sin(this.heading) * length;
    const z = position.z + Math.cos(this.heading) * length;
    if (!this.open(x, z)) {
      this.nextHop = 0.2;
      return;
    }
    this.hopFrom.copy(position);
    this.hopTo.set(x, ground.y + 0.004, z);
    this.hopClock = 0;
  }

  // ---- in the air ----------------------------------------------------------------------------

  /** Up and off to `to`: over whatever is in the way, and not through it. */
  private takeWing(to: THREE.Vector3): void {
    this.state = "flying";
    this.age = 0;
    this.hopClock = -1;
    this.peck = 0;
    this.from.copy(this.position);
    this.to.copy(to);
    this.flightTime = 0;
    this.flightLength = Math.max(0.6, this.from.distanceTo(this.to) / FLIGHT);
    this.heading = Math.atan2(this.to.x - this.from.x, this.to.z - this.from.z);
    this.normal.set(0, 1, 0);
  }

  private wing(dt: number): void {
    this.flightTime += dt;
    const s = Math.min(1, this.flightTime / this.flightLength);
    // Quickly up and away, and slowing as it comes in.
    const along = 1 - Math.pow(1 - s, 1.7);
    va.lerpVectors(this.from, this.to, along);
    va.y += Math.sin(Math.PI * along) * Math.min(1.1, this.from.distanceTo(this.to) * 0.22) * smoothstep(0, 0.2, s);
    this.velocity.subVectors(va, this.position).multiplyScalar(1 / Math.max(dt, 1e-4));
    this.position.copy(va);
    if (s < 1) return;
    this.velocity.set(0, 0, 0);
    if (this.leaving) {
      this.state = "away";
      this.age = 0;
      this.stay = this.random.range(18, 30);
      this.leaving = false;
      return;
    }
    const down = this.to.y <= HIGH;
    this.settle(this.to, down ? this.random.range(16, 28) : this.random.range(5, 9));
  }
}
