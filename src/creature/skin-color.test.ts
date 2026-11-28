import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Random } from "../core/math";
import type { BodyMesh } from "./body-builder";
import { nearestOnTriangle, skinColorNear } from "./skin-color";

/**
 * A square of skin lying flat, made of two triangles: red and bare along one
 * edge, blue and furred along the other.
 */
function square(): BodyMesh {
  const bare = 0;
  const furred = 0.01;
  return {
    positions: new Float32Array([0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1]),
    normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    vertexCount: 4,
    skinIndex0: new Uint16Array(16),
    skinWeight0: new Float32Array(16),
    skinIndex1: new Uint16Array(16),
    skinWeight1: new Float32Array(16),
    colors: new Float32Array([1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1]),
    fur: new Float32Array([0, 1, 0, bare, 0, 1, 0, bare, 0, 1, 0, furred, 0, 1, 0, furred]),
    timings: {},
  };
}

describe("nearestOnTriangle", () => {
  // A triangle with no two sides alike, tilted out of every plane.
  const corners = [0.2, 0.1, -0.3, 1.1, 0.4, 0.2, -0.1, 0.9, 0.6];
  const shares: [number, number, number] = [0, 0, 0];

  /** The same answer the slow way: try a fine net of points all over the triangle. */
  function slowly(x: number, y: number, z: number): number {
    let least = Infinity;
    const N = 80;
    for (let i = 0; i <= N; i += 1) {
      for (let j = 0; j <= N - i; j += 1) {
        const v = i / N;
        const w = j / N;
        const u = 1 - v - w;
        const px = u * (corners[0] as number) + v * (corners[3] as number) + w * (corners[6] as number);
        const py = u * (corners[1] as number) + v * (corners[4] as number) + w * (corners[7] as number);
        const pz = u * (corners[2] as number) + v * (corners[5] as number) + w * (corners[8] as number);
        least = Math.min(least, (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2);
      }
    }
    return least;
  }

  it("finds the nearest point wherever the place is: over the face, an edge or a corner", () => {
    const random = new Random(7);
    for (let trial = 0; trial < 300; trial += 1) {
      const x = random.range(-1, 2);
      const y = random.range(-1, 2);
      const z = random.range(-1, 2);
      const distance = nearestOnTriangle(corners, 0, 1, 2, x, y, z, shares);
      // The shares name a point of the triangle...
      expect(shares[0] + shares[1] + shares[2]).toBeCloseTo(1, 9);
      for (const share of shares) expect(share).toBeGreaterThanOrEqual(-1e-9);
      // ...which is as far off as was said...
      const px = shares[0] * (corners[0] as number) + shares[1] * (corners[3] as number) + shares[2] * (corners[6] as number);
      const py = shares[0] * (corners[1] as number) + shares[1] * (corners[4] as number) + shares[2] * (corners[7] as number);
      const pz = shares[0] * (corners[2] as number) + shares[1] * (corners[5] as number) + shares[2] * (corners[8] as number);
      expect((px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2).toBeCloseTo(distance, 9);
      // ...and no point of the net is nearer, though one is about as near.
      const net = slowly(x, y, z);
      expect(distance).toBeLessThanOrEqual(net + 1e-9);
      expect(Math.sqrt(net) - Math.sqrt(distance)).toBeLessThan(0.02);
    }
  });
});

describe("skinColorNear", () => {
  const color = new THREE.Color();
  const skin = skinColorNear(square(), [0.5, 0, 0.5], 2, 0.5);

  it("gives a corner's own colour at the corner, from above or below", () => {
    skin(0, 0.3, 0, color);
    expect([color.r, color.g, color.b]).toEqual([1, 0, 0]);
    skin(0, -0.3, 1, color);
    expect([color.r, color.g, color.b]).toEqual([1, 0, 0]);
  });

  it("blends across the skin, and darkens it under fur", () => {
    // Half way from the bare red edge to the furred blue one. The fur there
    // is long enough to put the skin in its full shadow.
    skin(0.5, 0.1, 0.5, color);
    expect(color.r).toBeCloseTo(0.25, 6);
    expect(color.g).toBe(0);
    expect(color.b).toBeCloseTo(0.25, 6);
    skin(1, 0, 0.4, color);
    expect([color.r, color.g, color.b]).toEqual([0, 0, 0.5]);
  });

  it("answers for the nearest skin when the place is off its edge", () => {
    skin(-0.4, 0, 0.5, color);
    expect([color.r, color.g, color.b]).toEqual([1, 0, 0]);
  });

  it("is black where there is no skin in reach to ask", () => {
    const none = skinColorNear(square(), [10, 0, 0], 1, 0.5);
    none(0, 0, 0, color.setRGB(1, 1, 1));
    expect([color.r, color.g, color.b]).toEqual([0, 0, 0]);
  });
});
