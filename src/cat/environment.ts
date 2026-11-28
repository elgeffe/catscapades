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
}
