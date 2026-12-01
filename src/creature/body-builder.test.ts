import { describe, expect, it } from "vitest";
import { buildBody, skinBinding, type BodyMesh, type BodyPart, type CoatFunction } from "./body-builder";
import { Limb } from "./sdf";

/**
 * A sausage of three masses end to end, each on a bone of its own: the first
 * two with loose skin, the third without. Enough to show what letting weights
 * spread does to a border, and what it leaves alone.
 */
const plain: CoatFunction = (_sample, out) => {
  out.r = 1;
  out.g = 1;
  out.b = 1;
  out.furScale = 1;
};

const mass = (name: string, from: number, to: number, bone: number, relax: number): BodyPart => ({
  name,
  shape: new Limb([0, 0, from], [0, 0, to], 0.03, 0.03),
  k: 0.01,
  bind: bone,
  falloff: 0.01,
  region: 0,
  fur: 0.01,
  relax,
});
const PARTS: readonly BodyPart[] = [mass("loose a", -0.2, -0.06, 0, 1), mass("loose b", -0.06, 0.08, 1, 1), mass("hard", 0.08, 0.2, 2, 0)];

function sausage(relaxReach: number): BodyMesh {
  return buildBody({
    parts: PARTS,
    boneCount: 3,
    regionCount: 1,
    cell: 0.005,
    smoothing: 2,
    relaxReach,
    coat: plain,
  });
}

/** How much of a vertex each bone owns. */
function shares(body: BodyMesh, vertex: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let n = 0; n < 4; n += 1) {
    out[body.skinIndex0[vertex * 4 + n] as number]! += body.skinWeight0[vertex * 4 + n] as number;
    out[body.skinIndex1[vertex * 4 + n] as number]! += body.skinWeight1[vertex * 4 + n] as number;
  }
  return out;
}

/** The stretch of the sausage over which the first bone's share falls from nine tenths to one tenth. */
function slope(body: BodyMesh): number {
  let low = Infinity;
  let high = -Infinity;
  for (let v = 0; v < body.vertexCount; v += 1) {
    const share = shares(body, v)[0];
    if (share < 0.1 || share > 0.9) continue;
    const z = body.positions[v * 3 + 2] as number;
    low = Math.min(low, z);
    high = Math.max(high, z);
  }
  return high - low;
}

describe("skin weights", () => {
  it("sum to one and come strongest first, spread or not", () => {
    for (const reach of [0, 0.02]) {
      const body = sausage(reach);
      for (let v = 0; v < body.vertexCount; v += 1) {
        let total = 0;
        let previous = Infinity;
        for (let n = 0; n < 8; n += 1) {
          const weight = (n < 4 ? body.skinWeight0[v * 4 + n] : body.skinWeight1[v * 4 + n - 4]) as number;
          expect(weight).toBeGreaterThanOrEqual(0);
          expect(weight).toBeLessThanOrEqual(previous + 1e-6);
          previous = weight;
          total += weight;
        }
        expect(total).toBeCloseTo(1, 4);
      }
    }
  });

  it("spread about as far across loose skin as they are asked to", () => {
    const hard = slope(sausage(0));
    const near = slope(sausage(0.01));
    const far = slope(sausage(0.02));
    expect(near).toBeGreaterThan(hard + 0.005);
    expect(far).toBeGreaterThan(near + 0.005);
    // A sharp edge blurred to a standard deviation s falls from 0.9 to 0.1 over
    // 2.56 s; one that already had some width ends up a little wider than that.
    const blur = 0.02 * 2.56;
    expect(far).toBeGreaterThan(blur * 0.75);
    expect(far).toBeLessThan(Math.hypot(blur, hard) * 1.3);
  });

  it("can be asked for at any point of the skin, and are what the vertex there starts with", () => {
    // Something that is to ride on the skin without being part of it asks this; it has to get the skin's answer.
    const body = sausage(0);
    let shared = 0;
    for (let v = 0; v < body.vertexCount; v += 5) {
      const binding = skinBinding(PARTS, 3, body.positions[v * 3] as number, body.positions[v * 3 + 1] as number, body.positions[v * 3 + 2] as number);
      const asked: [number, number, number] = [0, 0, 0];
      let total = 0;
      let previous = Infinity;
      for (const entry of binding) {
        asked[entry.bone]! += entry.weight;
        expect(entry.weight).toBeLessThanOrEqual(previous);
        previous = entry.weight;
        total += entry.weight;
      }
      expect(total).toBeCloseTo(1, 9);
      const given = shares(body, v);
      for (let bone = 0; bone < 3; bone += 1) expect(asked[bone]).toBeCloseTo(given[bone] as number, 5);
      if (binding.length > 1) shared += 1;
    }
    // And some of those were at a border, where the answer is not simply one bone.
    expect(shared).toBeGreaterThan(20);
    // Well off the body nothing carries anything.
    expect(skinBinding(PARTS, 3, 0.2, 0.2, 0)).toEqual([]);
  });

  it("leave skin that is not loose exactly as it was", () => {
    const before = sausage(0);
    const after = sausage(0.02);
    expect(after.vertexCount).toBe(before.vertexCount);
    let checked = 0;
    for (let v = 0; v < before.vertexCount; v += 1) {
      if ((before.positions[v * 3 + 2] as number) < 0.11) continue;
      expect(shares(after, v)).toEqual(shares(before, v));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(100);
  });
});
