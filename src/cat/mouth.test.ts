import { beforeAll, describe, expect, it } from "vitest";
import { buildBody, type BodyMesh } from "../creature/body-builder";
import type { SdfShape } from "../creature/sdf";
import { buildCatAnatomy, type CatAnatomy, type MouthSkin, type Tooth } from "./anatomy";
import { coatById, createCoat } from "./coat";
import { buildToothRow, type ToothRow } from "./teeth";

/**
 * The skin is grown with the mouth ajar and the rig holds it shut. These
 * check, on the skin itself, that it does shut: the jaw's skin comes to rest
 * on the jaw, nothing is left folded inside it, and the lining and the teeth
 * end up out of sight behind the lips.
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
    if (Math.hypot(x - landmarks.mouth[0], y - landmarks.mouth[1], z - landmarks.mouth[2]) <= 0.05) near.push(vertex);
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

describe("the cat's teeth", () => {
  const SIDES = 8;
  let rows: { upper: boolean; teeth: readonly Tooth[]; row: ToothRow }[];

  beforeAll(() => {
    const { teeth } = anatomy.landmarks;
    const unpainted = (): void => undefined;
    rows = [true, false].map((upper) => {
      const set = upper ? teeth.upper : teeth.lower;
      return { upper, teeth: set, row: buildToothRow(set, (x, y, z) => teeth.gum(upper, x, y, z), unpainted) };
    });
  });

  it("are enamel all round beyond the gum", () => {
    for (const { teeth, row } of rows) {
      const each = row.enamel.length / teeth.length;
      teeth.forEach((tooth, number) => {
        const length = Math.hypot(tooth.tip[0] - tooth.root[0], tooth.tip[1] - tooth.root[1], tooth.tip[2] - tooth.root[2]);
        // The second ring of a tooth is where its gum ends, side by side.
        for (let corner = 0; corner < SIDES; corner += 1) {
          const vertex = number * each + SIDES + corner;
          expect(row.enamel[vertex]).toBe(false);
          expect(row.enamel[vertex + SIDES]).toBe(true);
          const up = Math.hypot(
            (row.positions[vertex * 3] as number) - tooth.root[0],
            (row.positions[vertex * 3 + 1] as number) - tooth.root[1],
            (row.positions[vertex * 3 + 2] as number) - tooth.root[2],
          );
          // The gum covers the root, and stops well short of the tip.
          expect(up).toBeGreaterThan(0.0015);
          expect(up / length).toBeLessThan(0.8);
        }
      });
    }
  });

  it("show no enamel when the mouth is shut", () => {
    const { mouth, jawHinge, jawAjar } = anatomy.landmarks;
    // The skin about the mouth as it lies when shut, triangle by triangle,
    // with a ball round each to say quickly that a sight line misses it.
    const corners: number[] = [];
    const balls: number[] = [];
    const within = (vertex: number): boolean =>
      Math.hypot((shut[vertex * 3] as number) - mouth[0], (shut[vertex * 3 + 1] as number) - mouth[1], (shut[vertex * 3 + 2] as number) - mouth[2]) < 0.075;
    for (let index = 0; index < body.indices.length; index += 3) {
      const a = body.indices[index] as number;
      const b = body.indices[index + 1] as number;
      const c = body.indices[index + 2] as number;
      if (!within(a) || !within(b) || !within(c)) continue;
      const at = corners.length;
      for (const vertex of [a, b, c]) corners.push(shut[vertex * 3] as number, shut[vertex * 3 + 1] as number, shut[vertex * 3 + 2] as number);
      const cx = ((corners[at] as number) + (corners[at + 3] as number) + (corners[at + 6] as number)) / 3;
      const cy = ((corners[at + 1] as number) + (corners[at + 4] as number) + (corners[at + 7] as number)) / 3;
      const cz = ((corners[at + 2] as number) + (corners[at + 5] as number) + (corners[at + 8] as number)) / 3;
      let reach = 0;
      for (let corner = 0; corner < 9; corner += 3) {
        reach = Math.max(reach, Math.hypot((corners[at + corner] as number) - cx, (corners[at + corner + 1] as number) - cy, (corners[at + corner + 2] as number) - cz));
      }
      balls.push(cx, cy, cz, reach * reach);
    }
    /** Whether skin lies anywhere along the line from a point out in a direction. */
    const hidden = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): boolean => {
      for (let triangle = 0; triangle < balls.length / 4; triangle += 1) {
        const bx = (balls[triangle * 4] as number) - ox;
        const by = (balls[triangle * 4 + 1] as number) - oy;
        const bz = (balls[triangle * 4 + 2] as number) - oz;
        const along = bx * dx + by * dy + bz * dz;
        if (bx * bx + by * by + bz * bz - along * along > (balls[triangle * 4 + 3] as number)) continue;
        const at = triangle * 9;
        const ax = corners[at] as number;
        const ay = corners[at + 1] as number;
        const az = corners[at + 2] as number;
        const e1x = (corners[at + 3] as number) - ax;
        const e1y = (corners[at + 4] as number) - ay;
        const e1z = (corners[at + 5] as number) - az;
        const e2x = (corners[at + 6] as number) - ax;
        const e2y = (corners[at + 7] as number) - ay;
        const e2z = (corners[at + 8] as number) - az;
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-14) continue;
        const tx = ox - ax;
        const ty = oy - ay;
        const tz = oz - az;
        const u = (tx * px + ty * py + tz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y;
        const qy = tz * e1x - tx * e1z;
        const qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        if ((e2x * qx + e2y * qy + e2z * qz) / det > 1e-6) return true;
      }
      return false;
    };
    // Looked at from all round the front of the face: from well below to a
    // little above, and from one side round to the other.
    const ways: [number, number, number][] = [];
    for (const rise of [-75, -50, -25, -10, 0, 25]) {
      for (const turn of [-100, -75, -50, -25, 0, 25, 50, 75, 100]) {
        const up = (rise * Math.PI) / 180;
        const round = (turn * Math.PI) / 180;
        ways.push([Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)]);
      }
    }
    const cos = Math.cos(-jawAjar);
    const sin = Math.sin(-jawAjar);
    let looked = 0;
    const seen: string[] = [];
    for (const { upper, teeth, row } of rows) {
      const each = row.enamel.length / teeth.length;
      for (let vertex = 0; vertex < row.enamel.length; vertex += 1) {
        if (!row.enamel[vertex]) continue;
        const x = row.positions[vertex * 3] as number;
        let y = row.positions[vertex * 3 + 1] as number;
        let z = row.positions[vertex * 3 + 2] as number;
        if (!upper) {
          // The jaw's teeth turn with it, all the way.
          const dy = y - jawHinge[1];
          const dz = z - jawHinge[2];
          y = jawHinge[1] + dy * cos - dz * sin;
          z = jawHinge[2] + dy * sin + dz * cos;
        }
        looked += 1;
        if (ways.every((way) => hidden(x, y, z, way[0], way[1], way[2]))) continue;
        seen.push(`${upper ? "upper" : "lower"} tooth ${Math.floor(vertex / each)}`);
      }
    }
    expect(looked).toBeGreaterThan(800);
    expect(seen).toEqual([]);
  });
});
