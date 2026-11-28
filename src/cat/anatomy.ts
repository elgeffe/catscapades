import { Ellipsoid, Limb, Loft, RadialFlow, spanBasis, type SdfShape, type V3 } from "../creature/sdf";
import type { BindFunction, BodyPart, BoneWeight } from "../creature/body-builder";
import {
  SkeletonBuilder,
  type CreatureDefinition,
  type MuscleSpec,
  type SoftMassSpec,
} from "../creature/definition";

/**
 * The cat, as anatomy.
 *
 * Units are metres, +Y up, +Z towards the nose, +X to the cat's left. The rest
 * pose is a relaxed square stance with the tail held straight back. Bones are
 * placed at real feline proportions (a ~4.5 kg shorthair, ~25 cm at the
 * withers); the flesh hung on them — rib cage, haunches, the long thigh
 * muscles, the belly pouch — is what gives the silhouette, and each of those
 * masses also knows which bone or muscle it belongs to.
 */

export const Region = {
  Torso: 0,
  Belly: 1,
  Chest: 2,
  Neck: 3,
  Head: 4,
  Cheek: 5,
  Muzzle: 6,
  Chin: 7,
  Nose: 8,
  LegFront: 9,
  LegHind: 10,
  Paw: 11,
  Tail: 12,
  Pad: 13,
} as const;
export const REGION_COUNT = 14;

export interface CatBuild {
  /** 0 = lean alley cat, 1 = gloriously round. Scales belly, pouch and haunch fat. */
  readonly chonk: number;
  /** Fur length multiplier: 0.6 sleek shorthair .. 1.8 fluffy. */
  readonly fluff: number;
}

export const DEFAULT_BUILD: CatBuild = { chonk: 0.35, fluff: 1 };

export type LegId = "FL" | "FR" | "HL" | "HR";
export const LEG_IDS: readonly LegId[] = ["FL", "FR", "HL", "HR"];

/** Rest-pose measurements the rig and the locomotion model are built from. */
export interface CatLandmarks {
  /** Number of caudal segments. */
  readonly tailSegments: number;
  readonly tailSegmentLength: number;
  /** Spine bones from the pelvis forward to the chest, inclusive. */
  readonly spineBones: readonly string[];
  /** Neck bones from the chest to the head, inclusive of the head. */
  readonly neckBones: readonly string[];
  /** Ground contact point under each paw's main pad. */
  readonly footRest: Readonly<Record<LegId, V3>>;
  /** Height of the knuckle joint above the ground when the pad is planted. */
  readonly padHeight: number;
  readonly eye: Readonly<Record<"L" | "R", V3>>;
  readonly eyeRadius: number;
  readonly earBase: Readonly<Record<"L" | "R", V3>>;
  readonly earTip: Readonly<Record<"L" | "R", V3>>;
  readonly noseTip: V3;
  readonly mouth: V3;
  readonly whiskerRoot: Readonly<Record<"L" | "R", V3>>;
  /** Centre of the brain case and the head's scale, for head-local detail. */
  readonly skull: V3;
  readonly headScale: number;
}

export interface CatAnatomy extends CreatureDefinition {
  readonly landmarks: CatLandmarks;
  readonly build: CatBuild;
  /** Bone index by name (skeleton bones, then `m:<muscle>`, then `s:<softMass>`). */
  readonly boneIndex: ReadonlyMap<string, number>;
}

type BindRef = string | BindFunction | ReadonlyArray<readonly [string, number]>;

interface PendingPart extends Omit<BodyPart, "bind"> {
  readonly bind?: BindRef;
}

const mirror = (p: V3, side: number): V3 => [p[0] * side, p[1], p[2]];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// ---- body length ---------------------------------------------------------------
// The trunk and hindquarters are authored on a long-backed reference cat and
// then mapped through `B`, which shortens the loin (and nothing else). Every
// attachment behind the rib cage goes through it, so body length is one number
// rather than a re-measure of forty muscle insertions.
const LOIN_FRONT = 0.060;
const LOIN_BACK = -0.085;
const LOIN_SCALE = 0.70;
const bodyZ = (z: number): number => {
  if (z >= LOIN_FRONT) return z;
  if (z >= LOIN_BACK) return LOIN_FRONT + (z - LOIN_FRONT) * LOIN_SCALE;
  return z + (LOIN_FRONT - LOIN_BACK) * (1 - LOIN_SCALE);
};
/** Reference-cat coordinates to rest space. */
const B = (p: V3): V3 => [p[0], p[1], bodyZ(p[2])];

// ---- joints (left side where paired) -----------------------------------------

const PELVIS: V3 = B([0, 0.206, -0.150]);
const SPINE: readonly V3[] = [
  B([0, 0.214, -0.108]),
  B([0, 0.220, -0.062]),
  B([0, 0.223, -0.016]),
  B([0, 0.224, 0.030]),
  B([0, 0.223, 0.076]),
];
const CHEST: V3 = [0, 0.217, 0.120];
const NECK: readonly V3[] = [
  [0, 0.2245, 0.1390],
  [0, 0.2365, 0.1575],
  [0, 0.2480, 0.1755],
];
/** Centre of the brain case; the head is authored relative to this point. */
const SKULL: V3 = [0, 0.2690, 0.2210];
/**
 * Head size relative to a real adult cat. A touch over 1 reads as young and
 * appealing without tipping into caricature.
 */
const HEAD_SCALE = 1.12;
/** Head-local centimetres (x left, y up, z towards the nose) to rest space. */
const H = (x: number, y: number, z: number): V3 => [
  x * 0.01 * HEAD_SCALE,
  SKULL[1] + y * 0.01 * HEAD_SCALE,
  SKULL[2] + z * 0.01 * HEAD_SCALE,
];
/** Head-local centimetre radii to metres. */
const HR = (x: number, y: number, z: number): V3 => [x * 0.01 * HEAD_SCALE, y * 0.01 * HEAD_SCALE, z * 0.01 * HEAD_SCALE];
const HEAD: V3 = H(0, -1.0, -2.45);
const JAW: V3 = H(0, -1.55, -0.9);
const NOSE_TIP: V3 = H(0, -1.25, 5.95);
const EYE: V3 = H(1.98, 0.42, 2.12);
const EYE_RADIUS = 0.0116 * HEAD_SCALE;
const EAR_BASE: V3 = H(2.95, 2.45, -0.75);
const EAR_TIP: V3 = H(4.85, 6.25, -1.45);

const TAIL_BASE: V3 = B([0, 0.221, -0.194]);
const TAIL_SEGMENTS = 16;
const TAIL_SEGMENT_LENGTH = 0.0178;

// The hind leg stands as a cat's does: thigh sloping forward at about 60 degrees,
// shin back at just under 40, the long foot near upright. Thigh and shin are
// 0.44 and 0.47 of the hip's height, which leaves the stifle open at close to a
// right angle with room to fold in the swing and to straighten in a leap.
const HIP: V3 = B([0.036, 0.197, -0.150]);
const KNEE: V3 = B([0.047, 0.123, -0.107]);
const HOCK: V3 = B([0.040, 0.0665, -0.180]);
const HIND_KNUCKLE: V3 = B([0.038, 0.016, -0.161]);

const SCAPULA: V3 = [0.040, 0.236, 0.090];
const SHOULDER: V3 = [0.049, 0.172, 0.132];
const ELBOW: V3 = [0.046, 0.106, 0.072];
const WRIST: V3 = [0.037, 0.038, 0.096];
const FRONT_KNUCKLE: V3 = [0.036, 0.015, 0.106];

const PAD_HEIGHT = 0.015;

export function buildCatAnatomy(build: CatBuild = DEFAULT_BUILD): CatAnatomy {
  const chonk = Math.min(1, Math.max(0, build.chonk));
  const fluff = build.fluff;
  const sk = new SkeletonBuilder();

  // ---- skeleton ----------------------------------------------------------------
  sk.bone("root", null, [0, 0, 0]);
  sk.bone("pelvis", "root", PELVIS);

  const spineNames: string[] = ["pelvis"];
  SPINE.forEach((joint, index) => {
    const name = `spine${index + 1}`;
    sk.bone(name, spineNames[spineNames.length - 1] as string, joint);
    spineNames.push(name);
  });
  sk.bone("chest", spineNames[spineNames.length - 1] as string, CHEST);
  spineNames.push("chest");

  const neckNames: string[] = ["chest"];
  NECK.forEach((joint, index) => {
    const name = `neck${index + 1}`;
    sk.bone(name, neckNames[neckNames.length - 1] as string, joint);
    neckNames.push(name);
  });
  sk.bone("head", neckNames[neckNames.length - 1] as string, HEAD);
  neckNames.push("head");
  sk.bone("jaw", "head", JAW);

  let tailParent = "pelvis";
  for (let index = 0; index < TAIL_SEGMENTS; index += 1) {
    const name = `tail${index}`;
    sk.bone(name, tailParent, [0, TAIL_BASE[1], TAIL_BASE[2] - index * TAIL_SEGMENT_LENGTH]);
    tailParent = name;
  }

  for (const side of [1, -1]) {
    const s = side > 0 ? "L" : "R";
    sk.bone(`ear.${s}`, "head", mirror(EAR_BASE, side));
    sk.bone(`earTip.${s}`, `ear.${s}`, mirror(mix(EAR_BASE, EAR_TIP, 0.55), side));

    sk.bone(`scapula.${s}`, "chest", mirror(SCAPULA, side));
    sk.bone(`humerus.${s}`, `scapula.${s}`, mirror(SHOULDER, side));
    sk.bone(`radius.${s}`, `humerus.${s}`, mirror(ELBOW, side));
    sk.bone(`metacarpus.${s}`, `radius.${s}`, mirror(WRIST, side));
    sk.bone(`toesF.${s}`, `metacarpus.${s}`, mirror(FRONT_KNUCKLE, side));

    sk.bone(`femur.${s}`, "pelvis", mirror(HIP, side));
    sk.bone(`tibia.${s}`, `femur.${s}`, mirror(KNEE, side));
    sk.bone(`metatarsus.${s}`, `tibia.${s}`, mirror(HOCK, side));
    sk.bone(`toesH.${s}`, `metatarsus.${s}`, mirror(HIND_KNUCKLE, side));
  }

  const muscles: MuscleSpec[] = [];
  const softMasses: SoftMassSpec[] = [];
  const pending: PendingPart[] = [];

  const trunkBind = chainBind(
    [PELVIS, ...SPINE, CHEST, add(CHEST, [0, -0.004, 0.05])],
    spineNames.map((name) => sk.index(name)),
  );
  const neckBind = chainBind(
    [CHEST, ...NECK, HEAD, add(HEAD, [0, 0.01, 0.04])],
    neckNames.map((name) => sk.index(name)),
  );

  const part = (
    name: string,
    shape: SdfShape,
    options: {
      bind?: BindRef;
      k?: number;
      region: number;
      fur: number;
      falloff?: number;
      strength?: number;
      lean?: number;
      relax?: number;
      subtract?: boolean;
    },
  ): void => {
    pending.push({
      name,
      shape,
      subtract: options.subtract,
      k: options.k ?? 0.012,
      bind: options.bind,
      falloff: options.falloff,
      strength: options.strength,
      region: options.region,
      fur: options.fur * fluff,
      lean: options.lean,
      relax: options.relax,
    });
  };

  /**
   * Hangs a muscle between two bones and adds its belly to the body. `soft`
   * is how much of the overlying skin rides the muscle rather than `host`.
   */
  const muscle = (
    name: string,
    spec: {
      from: [string, V3];
      to: [string, V3];
      radii: readonly [number, number];
      host: string;
      channel: string;
      region: number;
      fur: number;
      soft?: number;
      span?: readonly [number, number];
      relaxedHz?: number;
      tenseHz?: number;
      damping?: number;
      bulge?: number;
      travel?: number;
      k?: number;
      falloff?: number;
      sideHint?: V3;
      relax?: number;
    },
  ): void => {
    const [originBone, origin] = spec.from;
    const [insertionBone, insertion] = spec.to;
    const span = spec.span ?? [0.08, 0.92];
    const a = mix(origin, insertion, span[0]);
    const b = mix(origin, insertion, span[1]);
    const shape = Ellipsoid.along(a, b, spec.radii, spec.sideHint ?? [1, 0, 0]);
    const centre = (span[0] + span[1]) / 2;
    const soft = spec.soft ?? 0.6;
    muscles.push({
      name,
      originBone,
      origin,
      insertionBone,
      insertion,
      centre,
      channel: spec.channel,
      relaxedHz: spec.relaxedHz ?? 5,
      tenseHz: spec.tenseHz ?? 11,
      damping: spec.damping ?? 0.3,
      bulge: spec.bulge ?? 0.14,
      travel: spec.travel ?? 0.012,
      radii: spec.radii,
      basis: spanBasis(origin, insertion, spec.sideHint ?? [1, 0, 0]),
      restCentre: mix(origin, insertion, centre),
      restLength: Math.hypot(insertion[0] - origin[0], insertion[1] - origin[1], insertion[2] - origin[2]),
    });
    part(`muscle:${name}`, shape, {
      bind: [[`m:${name}`, soft], [spec.host, 1 - soft]],
      k: spec.k ?? 0.014,
      region: spec.region,
      fur: spec.fur,
      falloff: spec.falloff ?? 0.022,
      relax: spec.relax,
    });
  };

  /** Adds a passive wobbling mass (fat pad, loose skin) hosted by one bone. */
  const softMass = (
    name: string,
    spec: {
      host: string;
      centre: V3;
      radii: V3;
      euler?: V3;
      region: number;
      fur: number;
      soft?: number;
      hz?: number;
      damping?: number;
      travel?: number;
      gravity?: number;
      freedom?: V3;
      k?: number;
      falloff?: number;
      flow?: V3;
      relax?: number;
    },
  ): void => {
    const shape = spec.euler
      ? Ellipsoid.euler(spec.centre, spec.radii, spec.euler, spec.flow)
      : new Ellipsoid(spec.centre, spec.radii, undefined, spec.flow);
    const soft = spec.soft ?? 0.7;
    softMasses.push({
      name,
      hostBone: spec.host,
      restCentre: spec.centre,
      hz: spec.hz ?? 4,
      damping: spec.damping ?? 0.28,
      travel: spec.travel ?? 0.014,
      gravity: spec.gravity ?? 0.2,
      freedom: spec.freedom ?? [1, 1, 1],
      radii: spec.radii,
    });
    part(`soft:${name}`, shape, {
      bind: [[`s:${name}`, soft], [spec.host, 1 - soft]],
      k: spec.k ?? 0.016,
      region: spec.region,
      fur: spec.fur,
      falloff: spec.falloff ?? 0.024,
      relax: spec.relax,
    });
  };

  // ---- trunk ---------------------------------------------------------------------
  // Cross-sections along the body: z, centre height, half-width, half-height.
  const belly = 0.004 + chonk * 0.016;
  const girth = 1 + chonk * 0.16;
  const stations: readonly (readonly [number, number, number, number])[] = [
    [-0.192, 0.203, 0.030, 0.033],
    [-0.150, 0.193, 0.050 * girth, 0.052],
    [-0.095, 0.186 - belly * 0.4, 0.050 * girth, 0.053 + belly * 0.5],
    [-0.040, 0.182 - belly * 0.5, 0.054 * girth, 0.058 + belly * 0.6],
    [0.025, 0.179 - belly * 0.3, 0.057 * girth, 0.063 + belly * 0.4],
    [0.085, 0.178, 0.055 * (1 + chonk * 0.08), 0.066],
    [0.130, 0.184, 0.047, 0.059],
    [0.162, 0.198, 0.033, 0.041],
  ];
  part("trunk", new Loft(stations.map(([z, y, rx, ry]) => ({ at: B([0, y, z]), radii: [rx, ry] })), [1, 0, 0], 0.75), {
    relax: 1,
    bind: trunkBind,
    k: 0.02,
    region: Region.Torso,
    fur: 0.015,
    falloff: 0.036,
  });
  // Withers: the muscle that fills the saddle between the shoulder blades.
  part("withers", new Ellipsoid([0, 0.2265, 0.100], [0.029, 0.017, 0.046]), {
    relax: 1,
    bind: trunkBind,
    k: 0.02,
    region: Region.Torso,
    fur: 0.015,
    falloff: 0.03,
  });
  // Deep chest keel between the forelegs.
  part("sternum", Ellipsoid.euler([0, 0.137, 0.098], [0.031, 0.027, 0.062], [0.16, 0, 0]), {
    relax: 1,
    bind: trunkBind,
    k: 0.022,
    region: Region.Chest,
    fur: 0.014,
    falloff: 0.03,
  });

  // The primordial pouch and belly: loose, heavy, and the first thing to swing.
  softMass("bellyMid", {
    relax: 1,
    host: "spine3",
    centre: B([0, 0.131 - belly * 0.8, -0.004]),
    radii: [0.036 * girth, 0.017 + belly * 0.6, 0.046],
    region: Region.Belly,
    fur: 0.016,
    soft: 0.74,
    hz: 3.3,
    damping: 0.24,
    travel: 0.014 + chonk * 0.012,
    gravity: 0.35,
    freedom: [1, 0.8, 0.5],
    k: 0.024,
    falloff: 0.03,
  });
  softMass("bellyPouch", {
    relax: 1,
    host: "spine1",
    centre: B([0, 0.131 - belly * 1.1, -0.066]),
    radii: [0.031 * girth, 0.017 + belly * 0.8, 0.042],
    region: Region.Belly,
    fur: 0.017,
    soft: 0.82,
    hz: 2.7,
    damping: 0.2,
    travel: 0.018 + chonk * 0.016,
    gravity: 0.5,
    freedom: [1, 0.8, 0.6],
    k: 0.024,
    falloff: 0.03,
  });
  softMass("breast", {
    relax: 0.8,
    host: "chest",
    centre: [0, 0.156, 0.150],
    radii: [0.028, 0.031, 0.021],
    region: Region.Chest,
    fur: 0.019,
    soft: 0.55,
    hz: 4.6,
    damping: 0.3,
    travel: 0.008,
    gravity: 0.2,
    k: 0.02,
  });

  // ---- neck ------------------------------------------------------------------------
  part("neck", new Loft([
    { at: [0, 0.188, 0.122], radii: [0.046, 0.053] },
    { at: [0, 0.208, 0.146], radii: [0.043, 0.048] },
    { at: [0, 0.229, 0.168], radii: [0.040, 0.042] },
    { at: [0, 0.251, 0.190], radii: [0.037, 0.036] },
  ], [1, 0, 0], 0.6), {
    relax: 0.6,
    bind: neckBind,
    k: 0.018,
    region: Region.Neck,
    fur: 0.016,
    falloff: 0.03,
  });
  softMass("scruff", {
    relax: 0.6,
    host: "neck1",
    centre: [0, 0.2405, 0.1430],
    radii: [0.031, 0.014, 0.034],
    euler: [-0.6, 0, 0],
    region: Region.Neck,
    fur: 0.015,
    soft: 0.6,
    hz: 4.2,
    damping: 0.3,
    travel: 0.008,
    gravity: 0.1,
    k: 0.02,
  });
  softMass("throat", {
    relax: 0.5,
    host: "neck2",
    centre: [0, 0.2040, 0.1730],
    radii: [0.027, 0.017, 0.027],
    euler: [-0.75, 0, 0],
    region: Region.Chest,
    fur: 0.015,
    soft: 0.55,
    hz: 4.4,
    damping: 0.3,
    travel: 0.007,
    gravity: 0.25,
    k: 0.018,
  });

  // ---- head -------------------------------------------------------------------------
  // Authored in head-local centimetres about the brain case (see `H`).
  const face = (shape: SdfShape): SdfShape => new RadialFlow(shape, add(NOSE_TIP, [0, -0.004, 0.012]));
  part("cranium", face(new Ellipsoid(H(0, 0.3, -0.5), HR(4.05, 3.4, 3.9))), {
    bind: "head",
    k: 0.012,
    region: Region.Head,
    fur: 0.0075,
    falloff: 0.02,
    lean: 0.8,
  });
  part("occiput", face(new Ellipsoid(H(0, -0.4, -2.2), HR(3.4, 3.0, 2.7))), {
    relax: 0.3,
    bind: neckBind,
    k: 0.014,
    region: Region.Head,
    fur: 0.009,
    falloff: 0.022,
  });
  part("bridge", face(new Limb(H(0, 1.0, 3.2), H(0, -0.8, 5.25), [0.0128 * HEAD_SCALE, 0.0090 * HEAD_SCALE], [0.0080 * HEAD_SCALE, 0.0058 * HEAD_SCALE])), {
    bind: "head",
    k: 0.008,
    region: Region.Muzzle,
    fur: 0.0035,
    lean: 0.9,
  });
  part("muzzle", face(new Ellipsoid(H(0, -1.7, 3.85), HR(1.75, 1.28, 1.6))), {
    bind: "head",
    k: 0.009,
    region: Region.Muzzle,
    fur: 0.004,
    lean: 0.85,
  });
  for (const side of [1, -1]) {
    const s = side > 0 ? "L" : "R";
    // Brow and cheekbone close over the eyeball and give the eye its slant.
    part(`brow.${s}`, face(Ellipsoid.euler(H(side * 1.95, 2.02, 2.34), HR(1.7, 0.66, 1.1), [0.2, 0, side * -0.2])), {
      bind: "head",
      k: 0.006,
      region: Region.Head,
      fur: 0.0055,
      lean: 0.85,
    });
    // Zygomatic arch: the outer rim of the orbit. It squares the face off so
    // the eyes look forwards, as a hunter's do.
    part(`orbit.${s}`, face(new Ellipsoid(H(side * 3.25, 0.25, 1.5), HR(0.95, 1.5, 1.4))), {
      bind: "head",
      k: 0.008,
      region: Region.Head,
      fur: 0.007,
      lean: 0.85,
    });
    softMass(`cheek.${s}`, {
      host: "head",
      centre: H(side * 2.75, -1.75, 1.45),
      radii: HR(2.0, 1.6, 2.15),
      region: Region.Cheek,
      fur: 0.014,
      soft: 0.42,
      hz: 7,
      damping: 0.32,
      travel: 0.004,
      gravity: 0.15,
      k: 0.010,
      falloff: 0.016,
      flow: [side * 0.75, -0.25, -0.6],
    });
    part(`whiskerPad.${s}`, face(new Ellipsoid(H(side * 1.0, -1.88, 4.8), HR(1.1, 0.9, 0.98))), {
      bind: "head",
      k: 0.0055,
      region: Region.Muzzle,
      fur: 0.0035,
      falloff: 0.012,
      lean: 0.8,
    });
  }
  part("noseLeather", face(new Ellipsoid(H(0, -1.28, 5.55), HR(0.64, 0.46, 0.42))), {
    bind: "head",
    k: 0.003,
    region: Region.Nose,
    fur: 0,
    falloff: 0.006,
    strength: 3,
  });
  part("chin", face(new Ellipsoid(H(0, -3.0, 4.45), HR(1.12, 0.78, 1.15))), {
    bind: "jaw",
    k: 0.0045,
    region: Region.Chin,
    fur: 0.004,
    falloff: 0.012,
  });
  part("jawline", face(new Limb(H(0, -2.55, 0.9), H(0, -2.85, 3.4), [0.0185 * HEAD_SCALE, 0.0075 * HEAD_SCALE], [0.0120 * HEAD_SCALE, 0.0068 * HEAD_SCALE])), {
    bind: "jaw",
    k: 0.007,
    region: Region.Chin,
    fur: 0.006,
    falloff: 0.014,
  });

  // ---- tail -------------------------------------------------------------------------
  for (let index = 0; index < TAIL_SEGMENTS; index += 1) {
    const t0 = index / TAIL_SEGMENTS;
    const t1 = (index + 1) / TAIL_SEGMENTS;
    const radius = (t: number): number => 0.0155 - 0.0045 * t - 0.003 * t * t * t;
    const z0 = TAIL_BASE[2] - index * TAIL_SEGMENT_LENGTH;
    const z1 = z0 - TAIL_SEGMENT_LENGTH;
    part(`tail${index}`, new Limb([0, TAIL_BASE[1], z0], [0, TAIL_BASE[1], z1], radius(t0), radius(t1)), {
      bind: `tail${index}`,
      k: 0.01,
      region: Region.Tail,
      fur: 0.019 * (1 - 0.25 * t1),
      falloff: 0.02,
      lean: 0.55,
    });
  }
  // Root of the tail swells into the rump.
  part("tailRoot", new Limb(B([0, 0.214, -0.172]), B([0, 0.221, -0.204]), [0.026, 0.024], [0.017, 0.017]), {
    relax: 1,
    bind: "pelvis",
    k: 0.016,
    region: Region.Torso,
    fur: 0.015,
  });

  // ---- limbs ------------------------------------------------------------------------
  for (const side of [1, -1]) {
    const s = side > 0 ? "L" : "R";
    const m = (p: V3): V3 => mirror(p, side);
    /** Mirrors a point authored on the reference cat's trunk or hindquarters. */
    const h = (p: V3): V3 => mirror(B(p), side);
    const sideHint: V3 = [side, 0, 0];
    const front = side > 0 ? "FL" : "FR";
    const hind = side > 0 ? "HL" : "HR";

    // -- foreleg: scapula rides free on the rib cage --
    part(`scapulaBlade.${s}`, Ellipsoid.along(m([0.0235, 0.2390, 0.0900]), m([0.0490, 0.1740, 0.1310]), [0.0105, 0.0265], sideHint, 1.05), {
      relax: 1,
      bind: `scapula.${s}`,
      k: 0.02,
      region: Region.Torso,
      fur: 0.012,
      falloff: 0.022,
    });
    // Brachiocephalicus: the strap from skull to shoulder that makes a cat's
    // neck a wedge rather than a stalk.
    muscle(`neckStrap.${s}`, {
      relax: 0.6,
      from: ["head", m(H(1.9, -0.9, -2.3))],
      to: [`scapula.${s}`, m([0.0460, 0.1830, 0.1370])],
      radii: [0.0150, 0.0190],
      host: "neck2",
      channel: "none",
      region: Region.Neck,
      fur: 0.014,
      soft: 0.55,
      relaxedHz: 5,
      tenseHz: 5,
      bulge: 0,
      travel: 0.006,
      span: [0, 1],
      k: 0.018,
      sideHint,
    });
    muscle(`deltoid.${s}`, {
      relax: 1,
      from: [`scapula.${s}`, m([0.051, 0.214, 0.100])],
      to: [`humerus.${s}`, m([0.051, 0.142, 0.112])],
      radii: [0.0145, 0.023],
      host: `scapula.${s}`,
      channel: `${front}.ext`,
      region: Region.LegFront,
      fur: 0.011,
      soft: 0.55,
      relaxedHz: 6,
      tenseHz: 12,
      sideHint,
    });
    part(`upperArm.${s}`, new Limb(m(SHOULDER), m(ELBOW), [0.0185, 0.0255], [0.0155, 0.0195], sideHint), {
      relax: 0.8,
      bind: `humerus.${s}`,
      k: 0.015,
      region: Region.LegFront,
      fur: 0.012,
    });
    muscle(`triceps.${s}`, {
      relax: 0.8,
      from: [`scapula.${s}`, m([0.050, 0.198, 0.084])],
      to: [`radius.${s}`, m([0.047, 0.111, 0.058])],
      radii: [0.0155, 0.0215],
      host: `humerus.${s}`,
      channel: `${front}.ext`,
      region: Region.LegFront,
      fur: 0.011,
      soft: 0.62,
      relaxedHz: 5,
      tenseHz: 12,
      bulge: 0.18,
      sideHint,
    });
    muscle(`biceps.${s}`, {
      relax: 0.7,
      from: [`scapula.${s}`, m([0.048, 0.178, 0.141])],
      to: [`radius.${s}`, m([0.045, 0.096, 0.085])],
      radii: [0.0115, 0.0125],
      host: `humerus.${s}`,
      channel: `${front}.flex`,
      region: Region.LegFront,
      fur: 0.0105,
      soft: 0.5,
      relaxedHz: 6.5,
      tenseHz: 12,
      sideHint,
    });
    muscle(`pectoral.${s}`, {
      relax: 1,
      from: ["chest", m([0.010, 0.137, 0.126])],
      to: [`humerus.${s}`, m([0.045, 0.140, 0.114])],
      radii: [0.0165, 0.021],
      host: "chest",
      channel: `${front}.flex`,
      region: Region.Chest,
      fur: 0.014,
      soft: 0.6,
      span: [0, 1],
      relaxedHz: 5,
      tenseHz: 10,
      sideHint: [0, 1, 0],
    });
    muscle(`latissimus.${s}`, {
      relax: 1,
      from: ["spine4", h([0.030, 0.203, 0.016])],
      to: [`humerus.${s}`, m([0.046, 0.136, 0.094])],
      radii: [0.011, 0.026],
      host: "spine5",
      channel: `${front}.ext`,
      region: Region.Torso,
      fur: 0.012,
      soft: 0.5,
      relaxedHz: 4.5,
      tenseHz: 9,
      sideHint,
    });
    part(`forearm.${s}`, new Limb(m(ELBOW), m(WRIST), [0.0150, 0.0180], [0.0114, 0.0124], sideHint), {
      relax: 0.2,
      bind: `radius.${s}`,
      k: 0.01,
      region: Region.LegFront,
      fur: 0.0065,
      lean: 0.8,
    });
    muscle(`forearmFlexor.${s}`, {
      relax: 0.2,
      from: [`humerus.${s}`, m([0.046, 0.112, 0.066])],
      to: [`metacarpus.${s}`, m([0.037, 0.040, 0.092])],
      radii: [0.0105, 0.0115],
      host: `radius.${s}`,
      channel: `${front}.ext`,
      region: Region.LegFront,
      fur: 0.0065,
      soft: 0.4,
      span: [0.02, 0.62],
      relaxedHz: 8,
      tenseHz: 14,
      bulge: 0.1,
      travel: 0.005,
      k: 0.009,
      falloff: 0.016,
      sideHint,
    });
    part(`metacarpus.${s}`, new Limb(m(WRIST), m(FRONT_KNUCKLE), 0.0120, 0.0132), {
      bind: `metacarpus.${s}`,
      k: 0.008,
      region: Region.LegFront,
      fur: 0.0045,
      lean: 0.85,
    });
    addPaw(part, `F.${s}`, `toesF.${s}`, m(FRONT_KNUCKLE), side, 1.14);

    // -- hind leg: the haunch is mostly muscle --
    part(`thigh.${s}`, new Limb(m(HIP), m(KNEE), [0.0245, 0.044], [0.0185, 0.0255], sideHint), {
      relax: 1,
      bind: `femur.${s}`,
      k: 0.018,
      region: Region.LegHind,
      fur: 0.0135,
    });
    muscle(`gluteus.${s}`, {
      relax: 1,
      from: ["pelvis", h([0.030, 0.224, -0.124])],
      to: [`femur.${s}`, h([0.046, 0.184, -0.162])],
      radii: [0.0185 + chonk * 0.004, 0.027],
      host: "pelvis",
      channel: `${hind}.ext`,
      region: Region.Torso,
      fur: 0.0125,
      soft: 0.6,
      span: [-0.1, 1.05],
      relaxedHz: 4.6,
      tenseHz: 10,
      damping: 0.26,
      bulge: 0.12,
      travel: 0.012 + chonk * 0.006,
      sideHint,
    });
    muscle(`bicepsFemoris.${s}`, {
      relax: 1,
      from: ["pelvis", h([0.036, 0.206, -0.192])],
      to: [`tibia.${s}`, h([0.051, 0.104, -0.1225])],
      radii: [0.0175 + chonk * 0.004, 0.034],
      host: `femur.${s}`,
      channel: `${hind}.ext`,
      region: Region.LegHind,
      fur: 0.016,
      soft: 0.7,
      relaxedHz: 4.2,
      tenseHz: 10.5,
      damping: 0.24,
      bulge: 0.16,
      travel: 0.014 + chonk * 0.008,
      sideHint,
    });
    muscle(`quadriceps.${s}`, {
      relax: 1,
      from: ["pelvis", h([0.036, 0.212, -0.118])],
      to: [`tibia.${s}`, h([0.048, 0.113, -0.105])],
      radii: [0.0155, 0.0205],
      host: `femur.${s}`,
      channel: `${hind}.ext`,
      region: Region.LegHind,
      fur: 0.011,
      soft: 0.6,
      relaxedHz: 5,
      tenseHz: 11,
      bulge: 0.16,
      sideHint,
    });
    // The flank fold: a web of loose skin from stifle to belly.
    muscle(`flank.${s}`, {
      relax: 1,
      from: ["spine2", h([0.038, 0.146, -0.036])],
      to: [`femur.${s}`, h([0.046, 0.134, -0.107])],
      radii: [0.0075, 0.0165],
      host: "spine1",
      channel: "none",
      region: Region.Belly,
      fur: 0.014,
      soft: 0.85,
      relaxedHz: 3.4,
      tenseHz: 3.4,
      damping: 0.22,
      bulge: 0,
      travel: 0.012,
      span: [0, 1],
      sideHint,
    });
    part(`gaskin.${s}`, new Limb(m(KNEE), m(HOCK), [0.0165, 0.0235], [0.0098, 0.0116], sideHint), {
      relax: 0.25,
      bind: `tibia.${s}`,
      k: 0.012,
      region: Region.LegHind,
      fur: 0.008,
      lean: 0.75,
    });
    muscle(`gastrocnemius.${s}`, {
      relax: 0.25,
      from: [`femur.${s}`, h([0.046, 0.130, -0.124])],
      to: [`metatarsus.${s}`, h([0.040, 0.0725, -0.187])],
      radii: [0.0098, 0.0128],
      host: `tibia.${s}`,
      channel: `${hind}.ext`,
      region: Region.LegHind,
      fur: 0.008,
      soft: 0.5,
      span: [0.02, 0.66],
      relaxedHz: 7,
      tenseHz: 14,
      bulge: 0.2,
      travel: 0.006,
      k: 0.01,
      falloff: 0.016,
      sideHint,
    });
    part(`metatarsus.${s}`, new Limb(m(HOCK), m(HIND_KNUCKLE), 0.0112, 0.0128), {
      bind: `metatarsus.${s}`,
      k: 0.008,
      region: Region.LegHind,
      fur: 0.0045,
      lean: 0.85,
    });
    addPaw(part, `H.${s}`, `toesH.${s}`, m(HIND_KNUCKLE), side, 1.16);

    // Fat over the haunch: this is the rump that wobbles on every landing.
    softMass(`rump.${s}`, {
      relax: 1,
      host: "pelvis",
      centre: h([0.034, 0.214, -0.168]),
      radii: [0.021 + chonk * 0.006, 0.022 + chonk * 0.004, 0.028 + chonk * 0.004],
      region: Region.Torso,
      fur: 0.013,
      soft: 0.6,
      hz: 4.4,
      damping: 0.22,
      travel: 0.01 + chonk * 0.008,
      gravity: 0.2,
      k: 0.018,
    });
  }

  // ---- resolve names ---------------------------------------------------------------
  const boneIndex = new Map<string, number>();
  sk.bones.forEach((bone, index) => boneIndex.set(bone.name, index));
  muscles.forEach((spec, index) => boneIndex.set(`m:${spec.name}`, sk.bones.length + index));
  softMasses.forEach((spec, index) => boneIndex.set(`s:${spec.name}`, sk.bones.length + muscles.length + index));
  const resolve = (name: string): number => {
    const index = boneIndex.get(name);
    if (index === undefined) throw new Error(`Unknown bone reference "${name}".`);
    return index;
  };

  const parts: BodyPart[] = pending.map((entry) => {
    let bind: number | BindFunction | undefined;
    if (typeof entry.bind === "string") bind = resolve(entry.bind);
    else if (typeof entry.bind === "function") bind = entry.bind;
    else if (entry.bind) {
      const fixed = entry.bind.map(([name, weight]) => ({ bone: resolve(name), weight }));
      bind = (_x, _y, _z, out) => {
        for (let index = 0; index < fixed.length; index += 1) {
          const target = out[index] as BoneWeight;
          const source = fixed[index] as BoneWeight;
          target.bone = source.bone;
          target.weight = source.weight;
        }
        return fixed.length;
      };
    }
    return { ...entry, bind };
  });

  const landmarks: CatLandmarks = {
    tailSegments: TAIL_SEGMENTS,
    tailSegmentLength: TAIL_SEGMENT_LENGTH,
    spineBones: spineNames,
    neckBones: neckNames,
    footRest: {
      FL: [FRONT_KNUCKLE[0], 0, FRONT_KNUCKLE[2]],
      FR: [-FRONT_KNUCKLE[0], 0, FRONT_KNUCKLE[2]],
      HL: [HIND_KNUCKLE[0], 0, HIND_KNUCKLE[2]],
      HR: [-HIND_KNUCKLE[0], 0, HIND_KNUCKLE[2]],
    },
    padHeight: PAD_HEIGHT,
    eye: { L: EYE, R: mirror(EYE, -1) },
    eyeRadius: EYE_RADIUS,
    earBase: { L: EAR_BASE, R: mirror(EAR_BASE, -1) },
    earTip: { L: EAR_TIP, R: mirror(EAR_TIP, -1) },
    noseTip: NOSE_TIP,
    mouth: H(0, -2.3, 5.4),
    whiskerRoot: { L: H(1.45, -1.85, 5.05), R: H(-1.45, -1.85, 5.05) },
    skull: SKULL,
    headScale: HEAD_SCALE,
  };

  return {
    bones: sk.bones,
    muscles,
    softMasses,
    parts,
    boneCount: sk.bones.length + muscles.length + softMasses.length,
    regionCount: REGION_COUNT,
    landmarks,
    build,
    boneIndex,
  };
}

/** A paw: a broad pad mass with four toes that stay distinct under short fur. */
function addPaw(
  part: (name: string, shape: SdfShape, options: {
    bind?: BindRef; k?: number; region: number; fur: number; falloff?: number; strength?: number; lean?: number;
  }) => void,
  name: string,
  bone: string,
  knuckle: V3,
  side: number,
  scale: number,
): void {
  const flowFrom: V3 = [knuckle[0], knuckle[1] + 0.02, knuckle[2] - 0.02];
  const base: V3 = [knuckle[0], 0.0115 * scale, knuckle[2] + 0.008 * scale];
  part(`paw${name}`, new RadialFlow(new Ellipsoid(base, [0.0152 * scale, 0.0105 * scale, 0.0195 * scale]), flowFrom), {
    bind: bone,
    k: 0.007,
    region: Region.Paw,
    fur: 0.004,
    falloff: 0.014,
    lean: 0.8,
  });
  const spread = [-0.0108, -0.0037, 0.0037, 0.0108];
  const reach = [0.0165, 0.0225, 0.0225, 0.0165];
  spread.forEach((offset, index) => {
    const centre: V3 = [knuckle[0] + offset * scale * side, 0.0088 * scale, knuckle[2] + (reach[index] as number) * scale];
    part(`toe${name}.${index}`, new RadialFlow(new Ellipsoid(centre, [0.0049 * scale, 0.0072 * scale, 0.0088 * scale]), flowFrom), {
      bind: bone,
      k: 0.0028,
      region: Region.Paw,
      fur: 0.0035,
      falloff: 0.008,
      lean: 0.8,
    });
  });
}

/**
 * Skin binding for a mass that spans a chain of bones (trunk, neck).
 *
 * A point is projected onto the joint polyline; each bone owns the stretch
 * around the middle of its own segment and hands over smoothly to its
 * neighbours across the joints, so the hide bends like a spine rather than
 * folding at each vertebra.
 */
function chainBind(points: readonly V3[], bones: readonly number[]): BindFunction {
  if (points.length !== bones.length + 1) throw new Error("chainBind needs one more point than bones.");
  return (x, y, z, out) => {
    let best = Infinity;
    let u = 0;
    for (let index = 0; index < points.length - 1; index += 1) {
      const a = points[index] as V3;
      const b = points[index + 1] as V3;
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const abz = b[2] - a[2];
      const lengthSquared = abx * abx + aby * aby + abz * abz;
      let t = ((x - a[0]) * abx + (y - a[1]) * aby + (z - a[2]) * abz) / lengthSquared;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - (a[0] + abx * t);
      const dy = y - (a[1] + aby * t);
      const dz = z - (a[2] + abz * t);
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < best) {
        best = distance;
        u = index + t;
      }
    }
    const c = u - 0.5;
    const first = out[0] as BoneWeight;
    if (c <= 0) {
      first.bone = bones[0] as number;
      first.weight = 1;
      return 1;
    }
    if (c >= bones.length - 1) {
      first.bone = bones[bones.length - 1] as number;
      first.weight = 1;
      return 1;
    }
    const index = Math.floor(c);
    const f = c - index;
    const blend = f * f * (3 - 2 * f);
    const second = out[1] as BoneWeight;
    first.bone = bones[index] as number;
    first.weight = 1 - blend;
    second.bone = bones[index + 1] as number;
    second.weight = blend;
    return 2;
  };
}
