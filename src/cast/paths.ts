import * as THREE from "three";
import type { Physics } from "../physics/physics";

/**
 * Ways for somebody on two legs to get about a place: named points, and
 * the straight clear lines between them. Whoever lays a place out knows
 * which lines are clear; this only finds the shortest way along them.
 */

const from = new THREE.Vector3();
const to = new THREE.Vector3();
/** How thick through somebody walking is, and the heights at which a way has to be clear for them, metres. */
const GIRTH = 0.22;
const HEIGHTS = [0.5, 1.0, 1.5] as const;

export class Paths {
  private readonly names: string[];
  private readonly points: THREE.Vector3[];
  private readonly links: number[][];

  constructor(private readonly physics: Physics, nodes: Readonly<Record<string, THREE.Vector3>>, edges: readonly (readonly [string, string])[]) {
    this.names = Object.keys(nodes);
    this.points = this.names.map((name) => nodes[name] as THREE.Vector3);
    this.links = this.names.map(() => []);
    for (const [a, b] of edges) {
      const i = this.names.indexOf(a);
      const j = this.names.indexOf(b);
      if (i < 0 || j < 0) throw new Error(`No such point on the way from "${a}" to "${b}".`);
      (this.links[i] as number[]).push(j);
      (this.links[j] as number[]).push(i);
    }
  }

  /** Whether somebody could walk straight from one point to another. */
  clear(a: THREE.Vector3, b: THREE.Vector3): boolean {
    for (const height of HEIGHTS) {
      from.set(a.x, a.y + height, a.z);
      to.set(b.x, a.y + height, b.z);
      if (this.physics.sweepBall(from, to, GIRTH, "solid") < 1) return false;
    }
    return true;
  }

  private nearest(point: THREE.Vector3): number {
    let best = 0;
    let bestDistance = Infinity;
    this.points.forEach((node, index) => {
      const distance = Math.hypot(node.x - point.x, node.z - point.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    return best;
  }

  /**
   * The way from `start` to `end`: the points to walk to, in order. The
   * last of them is `end` itself if that can be walked to from the way, and
   * otherwise the nearest point of the way to it.
   */
  route(start: THREE.Vector3, end: THREE.Vector3): THREE.Vector3[] {
    if (Math.hypot(end.x - start.x, end.z - start.z) < 6 && this.clear(start, end)) return [end.clone()];
    const first = this.nearest(start);
    const last = this.nearest(end);
    const cost = this.points.map(() => Infinity);
    const before = this.points.map(() => -1);
    const open = new Set<number>([first]);
    cost[first] = 0;
    while (open.size > 0) {
      let current = -1;
      for (const index of open) if (current < 0 || (cost[index] as number) < (cost[current] as number)) current = index;
      open.delete(current);
      if (current === last) break;
      for (const next of this.links[current] as number[]) {
        const through = (cost[current] as number) + (this.points[current] as THREE.Vector3).distanceTo(this.points[next] as THREE.Vector3);
        if (through >= (cost[next] as number)) continue;
        cost[next] = through;
        before[next] = current;
        open.add(next);
      }
    }
    const way: THREE.Vector3[] = [];
    for (let index = last; index >= 0; index = before[index] as number) way.unshift((this.points[index] as THREE.Vector3).clone());
    // Somebody who is already part of the way along it does not go back to the start of it first.
    while (way.length > 1 && this.clear(start, way[1] as THREE.Vector3)) way.shift();
    const final = this.points[last] as THREE.Vector3;
    if (this.clear(final, end)) way.push(end.clone());
    return way;
  }
}
