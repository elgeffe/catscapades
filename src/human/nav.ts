import * as THREE from "three";
import type { Physics } from "../physics/physics";
import type { Level } from "../world/level";

/**
 * How the human finds their way about: a handful of named spots joined by
 * straight lines that are known to be clear, plus straight dashes from the
 * network to wherever they actually need to stand. Where that is, for a
 * hand to get to something, is found here too: somewhere they can walk to,
 * with nothing between it and the thing, and room in front of it for what
 * they are carrying.
 */

/** The heights at which the way has to be clear, metres: shin, the top of a table, waist and chest. */
const HEIGHTS = [0.36, 0.65, 0.95, 1.5];
const RADIUS = 0.2;
/**
 * Finding where to stand to get a hand to something. How far apart the
 * rings round it are that are tried, metres, and how many spots on each;
 * how far above the thing the hand comes at it, and how wide the way there
 * has to be clear, metres; and how far from a spot on their rounds a place
 * to stand is still looked for, metres.
 */
const RING = 0.11;
const SPOKES = 16;
const HAND_OVER = 0.12;
const HAND_ROOM = 0.04;
const OFF_ROUNDS = 2.6;
/** How many metres they will walk to stand a metre nearer to it. */
const REACH_WORTH = 6;
/**
 * What they carry is carried in front of them: how far in front, how high
 * off the floor the middle of it is, and how much room it wants, as half
 * its width and half its height less that, metres. Nowhere is a place to
 * stand that would have it in the furniture: and the room is looked for
 * over more than the height of a thing, because the gap between two shelves
 * is not room.
 */
const CARRY_AHEAD = 0.3;
const CARRY_HEIGHT = 1.15;
const CARRY_ROOM = [0.08, 0.1] as const;
const from = new THREE.Vector3();
const to = new THREE.Vector3();

export class Nav {
  readonly names: string[];
  readonly points: THREE.Vector3[] = [];
  private readonly distance: number[][];
  private readonly next: number[][];

  constructor(level: Level, private readonly physics: Physics) {
    this.names = Object.keys(level.nav.nodes);
    for (const name of this.names) {
      const [x, z] = level.nav.nodes[name] as readonly [number, number];
      this.points.push(new THREE.Vector3(x, 0, z));
    }
    const count = this.names.length;
    this.distance = Array.from({ length: count }, (_, i) => Array.from({ length: count }, (_, j) => (i === j ? 0 : Infinity)));
    this.next = Array.from({ length: count }, (_, i) => Array.from({ length: count }, (_, j) => (i === j ? i : -1)));
    for (const [a, b] of level.nav.edges) {
      const i = this.names.indexOf(a);
      const j = this.names.indexOf(b);
      if (i < 0 || j < 0) throw new Error(`Unknown node in edge ${a} - ${b}.`);
      const length = (this.points[i] as THREE.Vector3).distanceTo(this.points[j] as THREE.Vector3);
      (this.distance[i] as number[])[j] = length;
      (this.distance[j] as number[])[i] = length;
      (this.next[i] as number[])[j] = j;
      (this.next[j] as number[])[i] = i;
    }
    for (let k = 0; k < count; k += 1) {
      for (let i = 0; i < count; i += 1) {
        for (let j = 0; j < count; j += 1) {
          const through = (this.distance[i] as number[])[k]! + (this.distance[k] as number[])[j]!;
          if (through < (this.distance[i] as number[])[j]!) {
            (this.distance[i] as number[])[j] = through;
            (this.next[i] as number[])[j] = (this.next[i] as number[])[k]!;
          }
        }
      }
    }
  }

  index(name: string): number {
    const index = this.names.indexOf(name);
    if (index < 0) throw new Error(`Unknown node "${name}".`);
    return index;
  }

  /** How much of the straight line from a to b a person can walk before meeting something solid, 0..1. */
  clear(ax: number, az: number, bx: number, bz: number): number {
    let fraction = 1;
    for (const height of HEIGHTS) {
      from.set(ax, height, az);
      to.set(bx, height, bz);
      fraction = Math.min(fraction, this.physics.sweepBall(from, to, RADIUS, "solid"));
    }
    return fraction;
  }

  /** The node to set off from: the nearest that can be walked to in a straight line. */
  nearest(x: number, z: number): number {
    let best = 0;
    let bestScore = Infinity;
    for (let index = 0; index < this.points.length; index += 1) {
      const point = this.points[index] as THREE.Vector3;
      const distance = Math.hypot(point.x - x, point.z - z);
      if (distance >= bestScore) continue;
      // An unreachable node is a last resort, not ruled out: they may be standing somewhere odd.
      const score = distance < 0.3 || this.clear(x, z, point.x, point.z) >= 0.999 ? distance : distance + 6;
      if (score < bestScore) {
        bestScore = score;
        best = index;
      }
    }
    return best;
  }

  /** Appends the nodes from `start` to `end`, inclusive. */
  private chain(start: number, end: number, out: THREE.Vector3[]): void {
    let at = start;
    out.push(this.points[at] as THREE.Vector3);
    let guard = 0;
    while (at !== end && guard < 64) {
      at = (this.next[at] as number[])[end] as number;
      if (at < 0) return;
      out.push(this.points[at] as THREE.Vector3);
      guard += 1;
    }
  }

  private trim(x: number, z: number, out: THREE.Vector3[]): void {
    // Do not walk to a node only to turn round: skip the first if the second can be had directly.
    while (out.length >= 2) {
      const second = out[1] as THREE.Vector3;
      if (this.clear(x, z, second.x, second.z) < 0.999) break;
      out.shift();
    }
  }

  /** A way from (x, z) to a spot that is known to be reachable from `node`. */
  routeVia(x: number, z: number, node: string, final: THREE.Vector3, out: THREE.Vector3[]): void {
    out.length = 0;
    if (Math.hypot(final.x - x, final.z - z) < 0.6 || this.clear(x, z, final.x, final.z) >= 0.999) {
      out.push(final.clone());
      return;
    }
    this.chain(this.nearest(x, z), this.index(node), out);
    out.push(final.clone());
    this.trim(x, z, out);
  }

  /**
   * A way from (x, z) to the best spot to stand with a hand to `target`: one
   * that can be walked to, and with nothing solid between it and the thing
   * at the height the thing is at, because there is no reaching through a
   * wall or the back of a chair; and with room in front of them for what
   * they carry. Spots are tried in rings round the thing
   * from `near` out to `far`. Nearer is better, but not at any price: a spot
   * a step away that is a longer reach is taken before one right up against
   * it that is a walk round the furniture. Returns how far from the thing
   * they will be standing, or Infinity, with no way, if there is nowhere.
   */
  approach(x: number, z: number, target: THREE.Vector3, near: number, far: number, out: THREE.Vector3[]): number {
    out.length = 0;
    const height = Math.max(0.15, target.y + HAND_OVER);
    const reachable = (sx: number, sz: number): boolean => {
      from.set(sx, height, sz);
      to.set(target.x, height, target.z);
      if (this.physics.sweepBall(from, to, HAND_ROOM, "solid") < 0.999) return false;
      // And is there room in front of them there for what they are carrying, or will be? Stood too near a bookcase, it would be in it.
      const away = Math.hypot(target.x - sx, target.z - sz);
      if (away < 1e-4) return true;
      from.y = to.y = CARRY_HEIGHT;
      to.set(sx + ((target.x - sx) / away) * CARRY_AHEAD, CARRY_HEIGHT, sz + ((target.z - sz) / away) * CARRY_AHEAD);
      return this.physics.sweepPost(from, to, CARRY_ROOM[0], CARRY_ROOM[1]) >= 0.999;
    };
    // Near enough where they are, if the hand can get to it from here.
    const direct = Math.hypot(target.x - x, target.z - z);
    if (direct <= near + 0.06 && reachable(x, z)) return direct;
    const start = this.nearest(x, z);
    const first = this.points[start] as THREE.Vector3;
    const toFirst = Math.hypot(first.x - x, first.z - z);
    let best = Infinity;
    let off = Infinity;
    let via = -1;
    let bx = 0;
    let bz = 0;
    for (let radius = near; radius <= far + 1e-6; radius += RING) {
      // What standing this much further off than they would like costs, as so much walking.
      const further = (radius - near) * REACH_WORTH;
      if (further >= best) break;
      for (let spoke = 0; spoke < SPOKES; spoke += 1) {
        const angle = (spoke / SPOKES) * Math.PI * 2;
        const sx = target.x + Math.sin(angle) * radius;
        const sz = target.z + Math.cos(angle) * radius;
        const straight = Math.hypot(sx - x, sz - z);
        let cost = Infinity;
        let node = -1;
        if (straight + further < best && this.clear(x, z, sx, sz) >= 0.999) cost = straight + further;
        else {
          // Not straight from here: then by way of their rounds, from whichever spot on them it is a clear dash from.
          for (let index = 0; index < this.points.length; index += 1) {
            const point = this.points[index] as THREE.Vector3;
            const dash = Math.hypot(point.x - sx, point.z - sz);
            if (dash > OFF_ROUNDS) continue;
            const walk = toFirst + (this.distance[start] as number[])[index]! + dash + further;
            if (walk >= cost || walk >= best) continue;
            if (this.clear(point.x, point.z, sx, sz) < 0.999) continue;
            cost = walk;
            node = index;
          }
        }
        if (cost >= best || !reachable(sx, sz)) continue;
        best = cost;
        off = radius;
        via = node;
        bx = sx;
        bz = sz;
      }
    }
    if (best === Infinity) return Infinity;
    if (via >= 0) {
      this.chain(start, via, out);
      out.push(new THREE.Vector3(bx, 0, bz));
      this.trim(x, z, out);
    } else if (Math.hypot(bx - x, bz - z) > 0.05) out.push(new THREE.Vector3(bx, 0, bz));
    return off;
  }

  /**
   * A way from (x, z) to within `within` metres of `target`. Returns false,
   * with the nearest approach, if nowhere on the network gets that close.
   */
  route(x: number, z: number, target: THREE.Vector3, within: number, out: THREE.Vector3[]): boolean {
    out.length = 0;
    const direct = Math.hypot(target.x - x, target.z - z);
    if (direct <= within) return true;
    const open = this.clear(x, z, target.x, target.z);
    if (open >= 0.999 || direct * (1 - open) + 0.25 <= within) {
      const travel = Math.max(0, Math.min(direct - within * 0.8, direct * open - 0.25));
      out.push(new THREE.Vector3(x + ((target.x - x) / direct) * travel, 0, z + ((target.z - z) / direct) * travel));
      return true;
    }
    const start = this.nearest(x, z);
    let best = -1;
    let bestCost = Infinity;
    let bestTravel = 0;
    let fallback = start;
    let fallbackDistance = Infinity;
    for (let index = 0; index < this.points.length; index += 1) {
      const point = this.points[index] as THREE.Vector3;
      const distance = Math.hypot(target.x - point.x, target.z - point.z);
      if (distance < fallbackDistance) {
        fallbackDistance = distance;
        fallback = index;
      }
      const reach = distance <= within ? 1 : this.clear(point.x, point.z, target.x, target.z);
      const short = reach >= 0.999 ? 0 : distance * (1 - reach) + 0.25;
      if (short > within) continue;
      const cost = (this.distance[start] as number[])[index]! + distance;
      if (cost < bestCost) {
        bestCost = cost;
        best = index;
        bestTravel = Math.max(0, Math.min(distance - within * 0.8, distance * reach - 0.25));
      }
    }
    if (best < 0) {
      // Nowhere gets close enough. Go as near as can be had: straight at it, or to the nearest spot on the network.
      const straight = Math.max(0, direct * open - 0.25);
      if (direct - straight <= fallbackDistance + 0.2) {
        if (straight > 0.1) out.push(new THREE.Vector3(x + ((target.x - x) / direct) * straight, 0, z + ((target.z - z) / direct) * straight));
      } else {
        this.chain(start, fallback, out);
        this.trim(x, z, out);
      }
      return false;
    }
    this.chain(start, best, out);
    const point = this.points[best] as THREE.Vector3;
    const distance = Math.hypot(target.x - point.x, target.z - point.z);
    if (distance > 1e-3 && bestTravel > 0.05) {
      out.push(new THREE.Vector3(point.x + ((target.x - point.x) / distance) * bestTravel, 0, point.z + ((target.z - point.z) / distance) * bestTravel));
    }
    this.trim(x, z, out);
    return true;
  }
}
