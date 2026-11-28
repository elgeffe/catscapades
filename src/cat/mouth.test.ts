import { beforeAll, describe, expect, it } from "vitest";
import { buildBody, type BodyMesh } from "../creature/body-builder";
import type { SdfShape } from "../creature/sdf";
import { buildCatAnatomy, type CatAnatomy, type MouthSkin } from "./anatomy";
import { coatById, createCoat } from "./coat";

/**
 * The skin is grown with the mouth ajar and the rig holds it shut. These
 * check, on the skin itself, that it does shut: the jaw's skin comes to rest
 * on the jaw, nothing is left folded inside it, and the lining ends up out of
 * sight behind the lips.
 */

let anatomy: CatAnatomy;
let body: BodyMesh;
/** Skin near the mouth, as vertex numbers. */
let near: number[];
/** Every vertex with the mouth shut, x y z. */
let shut: Float32Array;

const shapeOf = (name: string): SdfShape => {
  const part = anatomy.parts.find((entry) => entry.name === name);
  if (!part) throw new Error(`no part called ${name}`);
  return part.shape;
};

beforeAll(() => {
  anatomy = buildCatAnatomy();
  const { landmarks } = anatomy;
  const coat = createCoat(coatById("tabby"), landmarks, landmarks.skull, landmarks.headScale);
  body = buildBody({
    parts: anatomy.parts,
    boneCount: anatomy.boneCount,
    regionCount: anatomy.regionCount,
    cell: 0.003,
    smoothing: 2,
    relaxReach: 0.025,
    coat: coat.paint,
  });

  // Turn the jaw's share of each vertex about the hinge, as the rig does.
  const jaw = anatomy.boneIndex.get("jaw") as number;
  const [, hingeY, hingeZ] = landmarks.jawHinge;
  const cos = Math.cos(-landmarks.jawAjar);
  const sin = Math.sin(-landmarks.jawAjar);
  shut = new Float32Array(body.positions);
  near = [];
  for (let vertex = 0; vertex < body.vertexCount; vertex += 1) {
    const x = body.positions[vertex * 3] as number;
    const y = body.positions[vertex * 3 + 1] as number;
    const z = body.positions[vertex * 3 + 2] as number;
    if (Math.hypot(x - landmarks.mouth[0], y - landmarks.mouth[1], z - landmarks.mouth[2]) > 0.05) continue;
    near.push(vertex);
    let share = 0;
    for (let slot = 0; slot < 4; slot += 1) {
      if (body.skinIndex0[vertex * 4 + slot] === jaw) share += body.skinWeight0[vertex * 4 + slot] as number;
      if (body.skinIndex1[vertex * 4 + slot] === jaw) share += body.skinWeight1[vertex * 4 + slot] as number;
    }
    const dy = y - hingeY;
    const dz = z - hingeZ;
    shut[vertex * 3 + 1] = y + share * (dy * cos - dz * sin - dy);
    shut[vertex * 3 + 2] = z + share * (dy * sin + dz * cos - dz);
  }
}, 60_000);

describe("the cat's mouth", () => {
  it("shuts the jaw's skin onto the jaw", () => {
    // The jaw as it was grown, hanging open, and the place it fills when shut.
    const grown = shapeOf("jaw");
    const socket = shapeOf("jawSocket");
    const corner = anatomy.landmarks.jawHinge[2] + 0.045;
    let least = Infinity;
    let most = -Infinity;
    let count = 0;
    for (const vertex of near) {
      const z = body.positions[vertex * 3 + 2] as number;
      const depth = grown.distance(body.positions[vertex * 3] as number, body.positions[vertex * 3 + 1] as number, z);
      // Skin of the jaw itself, well forward of the corner of the mouth.
      if (Math.abs(depth) > 0.0005 || z < corner) continue;
      count += 1;
      const gap = socket.distance(shut[vertex * 3] as number, shut[vertex * 3 + 1] as number, shut[vertex * 3 + 2] as number) - depth;
      least = Math.min(least, gap);
      most = Math.max(most, gap);
    }
    expect(count).toBeGreaterThan(150);
    // Every bit of it lies as deep in the shut jaw as it was grown in the
    // open one, so the jaw has kept its shape...
    expect(most - least).toBeLessThan(0.0003);
    // ...and it has come up to within a hair of the lip above.
    expect(most).toBeLessThan(0);
    expect(least).toBeGreaterThan(-0.001);
  });

  it("leaves no skin folded away inside the shut jaw", () => {
    const socket = shapeOf("jawSocket");
    // The flat back of the mouth, at the corner, is not skin anyone sees.
    const corner = anatomy.landmarks.jawHinge[2] + 0.04;
    let deepest = 0;
    for (const vertex of near) {
      if ((body.positions[vertex * 3 + 2] as number) < corner) continue;
      deepest = Math.min(deepest, socket.distance(shut[vertex * 3] as number, shut[vertex * 3 + 1] as number, shut[vertex * 3 + 2] as number));
    }
    expect(deepest).toBeGreaterThan(-0.0012);
  });

  it("keeps a rim of lip between the lining and the fur", () => {
    const skin: MouthSkin = { cover: 0, jaw: 0 };
    const cover = new Map<number, number>();
    let lining = 0;
    for (const vertex of near) {
      anatomy.landmarks.mouthSkin(body.positions[vertex * 3] as number, body.positions[vertex * 3 + 1] as number, body.positions[vertex * 3 + 2] as number, skin);
      cover.set(vertex, skin.cover);
      if (skin.cover <= -1) lining += 1;
    }
    // There is a lining to speak of.
    expect(lining).toBeGreaterThan(60);
    // No triangle runs straight from lining to skin that is out in the open.
    // If one did, the lining's colour would be drawn across the lip line and
    // show when the mouth is shut.
    let across = 0;
    for (let index = 0; index < body.indices.length; index += 3) {
      let innermost = Infinity;
      let outermost = -Infinity;
      for (let corner = 0; corner < 3; corner += 1) {
        const value = cover.get(body.indices[index + corner] as number);
        if (value === undefined) continue;
        innermost = Math.min(innermost, value);
        outermost = Math.max(outermost, value);
      }
      if (innermost <= -1 && outermost >= 0.6) across += 1;
    }
    expect(across).toBe(0);
  });
});
