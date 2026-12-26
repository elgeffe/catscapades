import { clamp01, smoothstep } from "../core/math";
import { buildBody, mergeBodies, type BindFunction, type BodyPart, type CoatFunction, type MergedBody } from "../creature/body-builder";
import { SkeletonBuilder, type CreatureDefinition } from "../creature/definition";
import { Ellipsoid, Limb, Loft, RadialFlow, type V3 } from "../creature/sdf";
import { buildBeastEar } from "./ear";
import { Hide, HIDE_COUNT, type BeastPlan, type Dab, type LegPlan, type Station } from "./plan";

/**
 * Puts flesh on a `BeastPlan`: a skeleton, the masses hung on it, and one
 * skin grown over the lot, in the same way the cat is made (`src/creature`).
 *
 * The head is grown separately from the rest, twice as fine, and set in the
 * end of the neck: a face is looked at from nearer than a flank is, and there
 * is not the budget to grow a whole deer as fine as its nose.
 */

export type LegName = "FL" | "FR" | "HL" | "HR";
export const LEGS: readonly LegName[] = ["FL", "FR", "HL", "HR"];
export const TAIL_BONES = 4;

export interface BeastBody extends CreatureDefinition {
  readonly plan: BeastPlan;
  readonly mesh: MergedBody;
  readonly names: ReadonlyMap<string, number>;
}

const at = (station: Station): V3 => [0, station[0], station[1]];
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Where along a row of stations a point is, 0 at the first and 1 at the last. */
function along(row: readonly Station[], y: number, z: number): number {
  let best = Infinity;
  let where = 0;
  for (let index = 0; index < row.length - 1; index += 1) {
    const a = row[index] as Station;
    const b = row[index + 1] as Station;
    const dy = b[0] - a[0];
    const dz = b[1] - a[1];
    const t = clamp01(((y - a[0]) * dy + (z - a[1]) * dz) / (dy * dy + dz * dz));
    const d = Math.hypot(y - a[0] - dy * t, z - a[1] - dz * t);
    if (d < best) {
      best = d;
      where = (index + t) / (row.length - 1);
    }
  }
  return where;
}

/** The point `t` of the way along a row of stations. */
export function pointAlong(row: readonly Station[], t: number): V3 {
  const scaled = clamp01(t) * (row.length - 1);
  const index = Math.min(row.length - 2, Math.floor(scaled));
  const a = row[index] as Station;
  const b = row[index + 1] as Station;
  return [0, mix(a[0], b[0], scaled - index), mix(a[1], b[1], scaled - index)];
}

/** Shares skin out along a chain of bones by how far along it is. */
function spread(bones: readonly number[], where: (x: number, y: number, z: number) => number): BindFunction {
  return (x, y, z, out) => {
    const t = clamp01(where(x, y, z)) * (bones.length - 1);
    const index = Math.min(bones.length - 2, Math.floor(t));
    const f = smoothstep(0, 1, t - index);
    const first = out[0];
    const second = out[1];
    if (!first || !second) return 0;
    first.bone = bones[index] as number;
    first.weight = 1 - f;
    second.bone = bones[index + 1] as number;
    second.weight = f;
    return 2;
  };
}

// Hair lies from the last station back towards the first.
const loft = (row: readonly Station[], cap = 0.8): Loft => new Loft(row.map((station) => ({ at: at(station), radii: [station[2], station[3]] })), [1, 0, 0], cap);

export function legJoint(leg: LegPlan, index: 0 | 1 | 2 | 3, side: number): V3 {
  const [y, z] = leg.joints[index];
  const out = leg.out ?? leg.x;
  return [side * mix(leg.x, out, index / 3), y, z];
}

export function buildBeast(plan: BeastPlan): BeastBody {
  const skeleton = new SkeletonBuilder();
  const first = plan.trunk[0] as Station;
  const last = plan.trunk[plan.trunk.length - 1] as Station;
  const hip = plan.hind.joints[0];
  const shoulder = plan.front.joints[0];
  const neckRoot = plan.neck[0] as Station;
  const neckEnd = plan.neck[plan.neck.length - 1] as Station;
  const trunkAt = (z: number): number => pointAlong(plan.trunk, (z - first[1]) / (last[1] - first[1]))[1];

  const pelvis = skeleton.bone("pelvis", null, [0, trunkAt(hip[1]), hip[1]]);
  const middle = (hip[1] + shoulder[1]) / 2;
  const spine = skeleton.bone("spine", "pelvis", [0, trunkAt(middle), middle]);
  const chest = skeleton.bone("chest", "spine", [0, trunkAt(shoulder[1] - 0.12 * (shoulder[1] - hip[1])), shoulder[1] - 0.12 * (shoulder[1] - hip[1])]);
  const neck = skeleton.bone("neck", "chest", at(neckRoot));
  const neck2 = skeleton.bone("neck2", "neck", pointAlong(plan.neck, 0.55));
  const head = skeleton.bone("head", "neck2", [0, mix(neckEnd[0], plan.skull.at[0], 0.4), mix(neckEnd[1], plan.skull.at[1], 0.4)]);
  for (const side of ["L", "R"] as const) {
    const ear = plan.ear?.at ?? [0.01, plan.skull.at[0], plan.skull.at[1]];
    skeleton.bone(`ear.${side}`, "head", [side === "L" ? ear[0] : -ear[0], ear[1], ear[2]]);
  }
  const tails: number[] = [];
  for (let index = 0; index < TAIL_BONES; index += 1) tails.push(skeleton.bone(`tail${index}`, index === 0 ? "pelvis" : `tail${index - 1}`, pointAlong(plan.tail, index / TAIL_BONES)));
  for (const name of LEGS) {
    const leg = name[0] === "F" ? plan.front : plan.hind;
    const side = name[1] === "L" ? 1 : -1;
    skeleton.bone(`${name}.upper`, name[0] === "F" ? "chest" : "pelvis", legJoint(leg, 0, side));
    skeleton.bone(`${name}.lower`, `${name}.upper`, legJoint(leg, 1, side));
    skeleton.bone(`${name}.foot`, `${name}.lower`, legJoint(leg, 2, side));
    skeleton.bone(`${name}.toe`, `${name}.foot`, legJoint(leg, 3, side));
  }

  // Everything below is worked out as a share of how tall the animal is, so that a frog is made with a frog's margins.
  const tall = (shoulder[0] + hip[0]) / 2;
  // Two masses run together swell out over the join, and the skin there has to know it still belongs to them.
  const reach = Math.max(tall * 0.075, Math.max(plan.front.thick[0], plan.hind.thick[0]) * 0.4);
  const lean = plan.lean ?? 0.65;
  const hair = plan.hair;
  const body: BodyPart[] = [];
  const face: BodyPart[] = [];

  body.push({
    name: "trunk", shape: loft(plan.trunk), k: 0, region: Hide.Trunk, fur: hair.body, lean, relax: 1, falloff: reach,
    bind: spread([pelvis, spine, chest], (_x, _y, z) => (z - hip[1]) / (shoulder[1] - hip[1])),
  });
  const neckBind = spread([chest, neck, neck2, head], (_x, y, z) => mix(0.1, 1, along(plan.neck, y, z)));
  const neckPart: BodyPart = { name: "neck", shape: loft(plan.neck), k: tall * 0.2, region: Hide.Neck, fur: hair.neck, lean, relax: 0.8, falloff: reach, bind: neckBind };
  body.push(neckPart);
  body.push({
    name: "tail", shape: loft([...plan.tail].reverse(), 0.9), k: tall * 0.03, region: Hide.Tail, fur: hair.tail, lean: Math.min(lean, 0.55), relax: 0.2, falloff: reach * 0.7,
    bind: spread([pelvis, ...tails], (_x, y, z) => mix(0.12, 1, along(plan.tail, y, z))),
  });

  for (const name of LEGS) {
    const fore = name[0] === "F";
    const leg = fore ? plan.front : plan.hind;
    const side = name[1] === "L" ? 1 : -1;
    const bone = (which: string): number => skeleton.index(`${name}.${which}`);
    const [p0, p1, p2, p3] = [0, 1, 2, 3].map((index) => legJoint(leg, index as 0 | 1 | 2 | 3, side)) as [V3, V3, V3, V3];
    const [t0, t1, t2, t3] = leg.thick;
    const flat = 0.72;
    // The big muscle: a shoulder blade and all on it, or a thigh, that runs up into the back.
    const top: V3 = fore
      ? [p0[0] * 0.8, p0[1] + t0 * 0.75, p0[2] - t0 * 0.7]
      : [p0[0] * 0.85, p0[1] + t0 * 0.15, p0[2] + t0 * 0.05];
    body.push(
      { name: `${name}.mass`, shape: new Limb(top, p1, [t0 * flat, t0], [t1 * flat, t1]), k: t0 * 0.9, region: Hide.Haunch, fur: hair.body, lean, relax: 1, falloff: reach, bind: spread([fore ? chest : pelvis, bone("upper")], (_x, y, z) => {
        const t = ((y - top[1]) * (p1[1] - top[1]) + (z - top[2]) * (p1[2] - top[2])) / ((p1[1] - top[1]) ** 2 + (p1[2] - top[2]) ** 2);
        return fore ? smoothstep(0.05, 0.6, t) : smoothstep(-0.4, 0.4, t);
      }) },
      { name: `${name}.lower`, shape: new Limb(p1, p2, [t1 * 0.8, t1], [t2 * 0.9, t2]), k: t1 * 0.6, region: Hide.Leg, fur: mix(hair.leg, hair.body, 0.3), lean, relax: 0.35, falloff: reach * 0.55, bind: bone("lower") },
      { name: `${name}.joint`, shape: new Ellipsoid(p2, [t2 * 1.08, t2 * 1.2, t2 * 1.15]), k: t2 * 0.5, region: Hide.Leg, fur: hair.leg, lean, relax: 0.1, falloff: reach * 0.3, strength: 0.5, bind: bone("foot") },
      { name: `${name}.foot`, shape: new Limb(p2, p3, [t2 * 0.9, t2], t3), k: t2 * 0.5, region: Hide.Leg, fur: hair.leg, lean, falloff: reach * 0.4, bind: bone("foot") },
    );
    const [w, h, l] = leg.size;
    const toe = bone("toe");
    const common = { region: Hide.Foot, fur: hair.leg * 0.7, lean, falloff: reach * 0.25, bind: toe };
    if (leg.foot === "hoof") {
      // A fetlock, a short slope forwards, and two nails to stand on.
      body.push({ name: `${name}.fetlock`, shape: new Ellipsoid(p3, [t3 * 1.15, t3 * 1.25, t3 * 1.2]), k: t3 * 0.6, ...common });
      for (const cleft of [-1, 1]) {
        const x = p3[0] + cleft * w * 0.46;
        body.push({ name: `${name}.hoof`, shape: new Limb([x, p3[1] * 0.75, p3[2] + l * 0.2], [x, h * 0.36, p3[2] + l * 0.85], [w * 0.42, w * 0.55], [w * 0.5, h * 0.42], [1, 0, 0], 0.75), k: w * 0.12, ...common });
      }
    } else {
      const long = leg.foot === "flat" ? 1.1 : 0.95;
      body.push({ name: `${name}.pad`, shape: new Ellipsoid([p3[0], h * 0.98, p3[2] + l * 0.28], [w * 0.92, h * 0.98, l * 0.72]), k: t3 * 0.6, ...common });
      for (let index = 0; index < 4; index += 1) {
        const across = (index - 1.5) / 1.5;
        const middleToe = 1 - Math.abs(across) * 0.32;
        body.push({ name: `${name}.toe${index}`, shape: new Ellipsoid([p3[0] + across * w * 0.7, h * 0.72, p3[2] + l * (0.35 + 0.5 * middleToe * long)], [w * 0.31, h * 0.72, l * 0.36], undefined, [0, 0, 1]), k: w * 0.1, ...common });
      }
    }
  }

  // ---- the head ------------------------------------------------------------
  const nose = plan.muzzle[plan.muzzle.length - 1] as Station;
  const [, sh, sl] = plan.skull.size;
  const skull: V3 = [0, plan.skull.at[0], plan.skull.at[1]];
  const groom = (shape: ConstructorParameters<typeof RadialFlow>[0]): RadialFlow => new RadialFlow(shape, [0, nose[0], nose[1] + sl * 0.2]);
  const small = sl * 0.3;
  // The end of the neck that the head comes on is let in under the skin of the neck proper, so that the join is never seen.
  const [below, above] = plan.neck.slice(-2) as [Station, Station];
  const nape: Station[] = [[mix(below[0], above[0], 0.35), mix(below[1], above[1], 0.35), below[2] * 0.55, below[3] * 0.55], [mix(below[0], above[0], 0.75), mix(below[1], above[1], 0.75), above[2] * 0.99, above[3] * 0.99], above];
  face.push(
    { ...neckPart, name: "nape", shape: loft(nape), k: 0, bind: neckBind },
    { name: "skull", shape: groom(new Ellipsoid(skull, plan.skull.size)), k: sh * 0.35, region: Hide.Skull, fur: hair.face, lean: 0.8, falloff: small, bind: head },
    { name: "muzzle", shape: groom(loft(plan.muzzle, 0.75)), k: sh * 0.28, region: Hide.Muzzle, fur: hair.face * 0.55, lean: 0.8, falloff: small * 0.6, bind: head },
    { name: "jaw", shape: groom(loft(plan.jaw)), k: sh * 0.09, region: Hide.Jaw, fur: hair.face * 0.75, lean: 0.7, falloff: small * 0.6, bind: head },
  );
  if (plan.cheek) for (const side of [-1, 1]) {
    const [x, y, z] = plan.cheek.at;
    face.push({ name: "cheek", shape: groom(new Ellipsoid([x * side, y, z], plan.cheek.size)), k: sh * 0.3, region: Hide.Skull, fur: hair.ruff ?? hair.face * 1.4, lean: 0.7, falloff: small, bind: head });
  }
  if (plan.beard) face.push({ name: "beard", shape: loft([...plan.beard].reverse(), 0.9), k: sh * 0.1, region: Hide.Beard, fur: hair.beard ?? hair.face, lean: 0.9, falloff: small * 0.5, bind: head });
  const eye = plan.eye;
  const look = Math.hypot(...eye.look);
  for (const side of [-1, 1]) {
    const [x, y, z] = [eye.at[0] * side, eye.at[1], eye.at[2]];
    const [dx, dy, dz] = [(eye.look[0] / look) * side, eye.look[1] / look, eye.look[2] / look];
    const r = eye.size;
    // A brow and a cheekbone, so that the eye is set in the head and not stuck on it, and then the socket.
    face.push(
      { name: "orbit", shape: groom(new Ellipsoid([x - dx * r * 0.55, y - dy * r * 0.55, z - dz * r * 0.55], [r * 1.45, r * 1.4, r * 1.45])), k: r * 0.9, region: Hide.Skull, fur: hair.face * 0.7, lean: 0.85, falloff: small * 0.4, bind: head },
      { name: "socket", shape: new Ellipsoid([x + dx * r * 0.35, y + dy * r * 0.35, z + dz * r * 0.35], [r * 1.05, r * 0.95, r * 1.05]), subtract: true, k: r * 0.25, region: Hide.Skull, fur: 0 },
    );
  }

  // The coat, and what every coat has in common: bare rims round the eyes, and none on the nose.
  const rim = eye.rim === undefined ? [0.012, 0.009, 0.008] as const : hexTone(eye.rim);
  let parts: Float32Array = new Float32Array(HIDE_COUNT);
  const spot = { x: 0, y: 0, z: 0, up: 0, ahead: 0, get parts() { return parts; }, tail: 0 };
  const dab: Dab = { r: 1, g: 1, b: 1, hair: 1 };
  const paint: CoatFunction = (sample, out) => {
    spot.x = sample.x;
    spot.y = sample.y;
    spot.z = sample.z;
    spot.up = sample.ny;
    spot.ahead = sample.nz;
    parts = sample.regions;
    spot.tail = (sample.regions[Hide.Tail] as number) > 0.05 ? along(plan.tail, sample.y, sample.z) : 0;
    dab.hair = 1;
    plan.coat(spot, dab);
    const away = Math.hypot(Math.abs(sample.x) - eye.at[0], sample.y - eye.at[1], sample.z - eye.at[2]) / eye.size;
    const bare = smoothstep(1.36, 1.12, away);
    out.r = mix(dab.r, rim[0], bare);
    out.g = mix(dab.g, rim[1], bare);
    out.b = mix(dab.b, rim[2], bare);
    let length = dab.hair * smoothstep(1.2, 2.6, away);
    if (plan.nose) length *= smoothstep(plan.nose.size * 0.9, plan.nose.size * 2, Math.hypot(sample.x, sample.y - plan.nose.at[0], sample.z - plan.nose.at[1]));
    // The hair of the neck runs down to nothing much where the head comes on, as it does behind a real jaw.
    const nape = sample.regions[Hide.Neck] as number;
    if (nape > 0.1) length *= 1 - 0.8 * nape * smoothstep(0.4, 0.9, along(plan.neck, sample.y, sample.z));
    out.furScale = length;
  };

  // Each skin is grown from its own masses, and told whose skin it is by both.
  const options = { boneCount: skeleton.bones.length, regionCount: HIDE_COUNT, smoothing: 1, relaxReach: tall * 0.09, coat: paint };
  const rest = buildBody({ ...options, parts: [...body, ...face.filter((entry) => entry.name === "skull").map((entry) => ({ ...entry, ghost: true }))], cell: plan.cell });
  const visage = buildBody({ ...options, parts: face, cell: plan.headCell, relaxReach: 0 });
  const names = new Map(skeleton.bones.map((bone, index) => [bone.name, index]));
  const ears = plan.ear ? [buildBeastEar(plan.ear, 1, names), buildBeastEar(plan.ear, -1, names)] : [];
  return {
    plan,
    names,
    mesh: mergeBodies(rest, [visage, ...ears]),
    bones: skeleton.bones,
    muscles: [],
    softMasses: [],
    parts: [...body, ...face],
    boneCount: skeleton.bones.length,
    regionCount: HIDE_COUNT,
  };
}

function hexTone(hex: number): readonly [number, number, number] {
  const linear = (value: number): number => Math.pow(value / 255, 2.2);
  return [linear((hex >> 16) & 255), linear((hex >> 8) & 255), linear(hex & 255)];
}
