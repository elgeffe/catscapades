import * as THREE from "three";

/** A point of walkable surface under a query column. */
export interface GroundSample {
  y: number;
  readonly normal: THREE.Vector3;
}

/**
 * What the cat needs to know about the world. The game answers these from the
 * physics scene; tests and the lab answer them from a list of boxes.
 */
export interface CatEnvironment {
  /**
   * Finds the highest walkable surface under (x, z) that lies between `minY`
   * and `maxY`. Returns false if there is none.
   */
  sampleGround(x: number, z: number, maxY: number, minY: number, out: GroundSample): boolean;
  /**
   * Resolves a horizontal move of a body sphere against solid geometry and
   * writes the move that is actually possible to `out`.
   */
  slide(position: THREE.Vector3, radius: number, move: THREE.Vector3, out: THREE.Vector3): THREE.Vector3;
  /**
   * Sweeps a sphere along the straight line from `from` to `to` and returns
   * the fraction of the way (0..1) it gets before touching something solid;
   * 1 means the whole path is clear. Geometry the sphere starts inside is
   * ignored, so a cat standing against a wall can still jump away from it.
   */
  sweep(from: THREE.Vector3, to: THREE.Vector3, radius: number): number;
  /**
   * How much of the line from `from` to `to` (0..1) a sphere could lie along
   * before it would be in something that is part of the house or of its
   * furniture; 1 means there is room for it all the way. This is asked of
   * somewhere to be, not of a way to go, so unlike `sweep` what the sphere
   * starts inside counts. Somebody who is there does not: a person is in a
   * cat's way, and is not a wall.
   */
  room(from: THREE.Vector3, to: THREE.Vector3, radius: number): number;
  /**
   * How much room there is over the point (x, y, z), metres, up to `limit`:
   * how far above it the underside of the lowest solid thing over it is.
   * None at all if the point is inside something.
   */
  headroom(x: number, y: number, z: number, limit: number): number;
}

export interface EnvironmentBox {
  readonly min: THREE.Vector3;
  readonly max: THREE.Vector3;
}

/**
 * A flat floor at y = 0 with axis-aligned boxes on it. Box tops are walkable;
 * box sides block anything that could not simply step up onto them.
 */
export class BoxEnvironment implements CatEnvironment {
  readonly boxes: EnvironmentBox[] = [];
  /** A body can walk straight onto ledges up to this far above its feet. */
  stepHeight = 0.12;

  addBox(minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): this {
    this.boxes.push({ min: new THREE.Vector3(minX, minY, minZ), max: new THREE.Vector3(maxX, maxY, maxZ) });
    return this;
  }

  sampleGround(x: number, z: number, maxY: number, minY: number, out: GroundSample): boolean {
    let best = -Infinity;
    if (maxY >= 0 && minY <= 0) best = 0;
    for (const box of this.boxes) {
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      const top = box.max.y;
      // A column that starts inside something solid has no ground under it.
      if (top > maxY && box.min.y < maxY) return false;
      if (top <= maxY && top >= minY && top > best) best = top;
    }
    if (best === -Infinity) return false;
    out.y = best;
    out.normal.set(0, 1, 0);
    return true;
  }

  slide(position: THREE.Vector3, radius: number, move: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    let x = position.x + move.x;
    let z = position.z + move.z;
    const feet = position.y;
    for (let pass = 0; pass < 2; pass += 1) {
      for (const box of this.boxes) {
        // Low enough to step onto, or entirely overhead: not an obstacle.
        if (box.max.y <= feet + this.stepHeight || box.min.y >= feet + 0.32) continue;
        const nearestX = Math.min(Math.max(x, box.min.x), box.max.x);
        const nearestZ = Math.min(Math.max(z, box.min.z), box.max.z);
        const dx = x - nearestX;
        const dz = z - nearestZ;
        const distanceSquared = dx * dx + dz * dz;
        if (distanceSquared >= radius * radius) continue;
        if (distanceSquared > 1e-12) {
          const distance = Math.sqrt(distanceSquared);
          x = nearestX + (dx / distance) * radius;
          z = nearestZ + (dz / distance) * radius;
        } else {
          // Centre is inside the box: leave through the nearest face.
          const left = x - box.min.x;
          const right = box.max.x - x;
          const back = z - box.min.z;
          const front = box.max.z - z;
          const least = Math.min(left, right, back, front);
          if (least === left) x = box.min.x - radius;
          else if (least === right) x = box.max.x + radius;
          else if (least === back) z = box.min.z - radius;
          else z = box.max.z + radius;
        }
      }
    }
    return out.set(x - position.x, 0, z - position.z);
  }

  headroom(x: number, y: number, z: number, limit: number): number {
    let room = limit;
    for (const box of this.boxes) {
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      // Underfoot, or lower still.
      if (box.max.y <= y + 1e-6) continue;
      if (box.min.y <= y) return 0;
      room = Math.min(room, box.min.y - y);
    }
    return room;
  }

  sweep(from: THREE.Vector3, to: THREE.Vector3, radius: number): number {
    return this.cast(from, to, radius, false);
  }

  room(from: THREE.Vector3, to: THREE.Vector3, radius: number): number {
    return this.cast(from, to, radius, true);
  }

  /** How far a sphere gets from `from` to `to`; `within` says whether what it starts in stops it there and then. */
  private cast(from: THREE.Vector3, to: THREE.Vector3, radius: number, within: boolean): number {
    let best = 1;
    if (from.y >= radius && to.y < radius) best = (from.y - radius) / (from.y - to.y);
    else if (within && from.y < radius - 1e-6) return 0;
    const origin = [from.x, from.y, from.z];
    const delta = [to.x - from.x, to.y - from.y, to.z - from.z];
    for (const box of this.boxes) {
      // Slab test against the box grown by the sphere's radius.
      const low = [box.min.x - radius, box.min.y - radius, box.min.z - radius];
      const high = [box.max.x + radius, box.max.y + radius, box.max.z + radius];
      let enter = -Infinity;
      let exit = Infinity;
      let hit = true;
      for (let axis = 0; axis < 3 && hit; axis += 1) {
        const o = origin[axis] as number;
        const d = delta[axis] as number;
        const lo = low[axis] as number;
        const hi = high[axis] as number;
        if (Math.abs(d) < 1e-9) {
          if (o <= lo || o >= hi) hit = false;
          continue;
        }
        const a = (lo - o) / d;
        const b = (hi - o) / d;
        enter = Math.max(enter, Math.min(a, b));
        exit = Math.min(exit, Math.max(a, b));
        if (enter > exit) hit = false;
      }
      // enter <= 0 means the sphere started inside (or the box is behind it).
      if (hit && enter > 0 && enter < best) best = enter;
      else if (hit && within && enter <= 0 && exit > 0) return 0;
    }
    return best;
  }
}
