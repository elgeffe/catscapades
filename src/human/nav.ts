import * as THREE from "three";
import type { Physics } from "../physics/physics";
import type { Level } from "../world/level";

/**
 * How the human finds their way about: a handful of named spots joined by
 * straight lines that are known to be clear, plus straight dashes from the
 * network to wherever they actually need to stand.
 */

const HEIGHTS = [0.36, 0.95, 1.5];
const RADIUS = 0.2;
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
