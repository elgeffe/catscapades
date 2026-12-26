import { Cut, Ellipsoid, evaluateOps, Feather, Fused, Limb, Loft, Moved, RadialFlow, spanBasis, type SdfOp, type SdfShape, type V3 } from "../creature/sdf";
import { lerp, smoothstep } from "../core/math";
import { skinBinding, type BindFunction, type BodyPart, type BoneWeight } from "../creature/body-builder";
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
  /**
   * 0 = lean alley cat, 1 = gloriously round, `MAX_CHONK` = an absolute unit.
   * Scales belly, pouch and haunch fat; past 1 the cat also fills out
   * sideways, its belly hangs nearer the floor and everything loose on it
   * swings further and slower.
   */
  readonly chonk: number;
  /** Fur length multiplier: 0.6 sleek shorthair .. 1.8 fluffy. */
  readonly fluff: number;
}

export const DEFAULT_BUILD: CatBuild = { chonk: 0.35, fluff: 1 };
/** The roundest a cat can be made. */
export const MAX_CHONK = 2;

export type LegId = "FL" | "FR" | "HL" | "HR";
export const LEG_IDS: readonly LegId[] = ["FL", "FR", "HL", "HR"];

/** Rest-pose measurements the rig and the locomotion model are built from. */
export interface MouthSkin {
  /**
   * Where the skin is when the mouth is shut. 0 is the line the lips meet
   * along. At -1 and below it is inside the mouth and out of sight; at 1 and
   * above it is outside, in plain view. Between the two is the rim of the
   * lips: a rounded edge, so a little of it shows on either side of the line.
   */
  cover: number;
  /** How much of it belongs to the lower jaw, 0..1. */
  jaw: number;
}

/** A tooth in rest space, from its root, sunk in the gum, to its tip. */
export interface Tooth {
  readonly root: V3;
  readonly tip: V3;
  /** Half its width at the root: across the jaw, and along it. */
  readonly radius: readonly [number, number];
  /** 1 tapers straight to a point, as a cone does. More is rounder at the end. */
  readonly blunt: number;
}

export interface CatLandmarks {
  /** Number of caudal segments. */
  readonly tailSegments: number;
  readonly tailSegmentLength: number;
  /** Spine bones from the pelvis forward to the chest, inclusive. */
  readonly spineBones: readonly string[];
  /** Neck bones from the chest to the head, inclusive of the head. */
  readonly neckBones: readonly string[];
  /**
   * The body wall, which breathes: each stretch of it is a bone lying on the
   * bone of the spine that carries it. `swell` is how much wider and how much
   * deeper that stretch is with the lungs full.
   */
  readonly bodyWall: readonly { readonly bone: string; readonly host: string; readonly swell: readonly [number, number] }[];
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
  /** How far open the mouth is in the rest pose, radians. The rig holds the jaw shut by this much. */
  readonly jawAjar: number;
  /** Where the jaw hinges. */
  readonly jawHinge: V3;
  /** What a point of rest-pose skin has to do with the mouth. */
  readonly mouthSkin: (x: number, y: number, z: number, out: MouthSkin) => void;
  /**
   * The teeth where they stand in the rest pose. The upper ones are fixed in
   * the head and the lower ones in the jaw.
   */
  readonly teeth: {
    readonly upper: readonly Tooth[];
    readonly lower: readonly Tooth[];
    /**
     * How far a point of a tooth, given where it is in the rest pose, is from
     * the edge of its gum: above zero under the gum, below where the enamel
     * is bare.
     */
    readonly gum: (upper: boolean, x: number, y: number, z: number) => number;
  };
  readonly whiskerRoot: Readonly<Record<"L" | "R", V3>>;
  /** Centre of the brain case and the head's scale, for head-local detail. */
  readonly skull: V3;
  readonly headScale: number;
  /**
   * The line a hand takes down the cat: points on the skin along the middle
   * of its top, from between the ears, down the neck and the back, to the
   * root of the tail. Each is given by where it is in the rest pose and by
   * the bones that carry the skin there, with how much of it each carries
   * (adding up to one): moved by those bones as skin is, it stays on the cat
   * however the cat bends.
   */
  readonly backLine: readonly { readonly point: V3; readonly bones: readonly { readonly bone: string; readonly weight: number }[] }[];
  /**
   * Where a cat is taken hold of to be picked up: the middle of its rib cage
   * just behind the forelegs, in the rest pose, with half how wide it is
   * there and half how deep, skin to skin. The chest carries it.
   */
  readonly ribs: { readonly at: V3; readonly half: number; readonly deep: number };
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
// How far to either side of the middle of the back the skin is asked which bones carry it, and how much each side's
// answer counts for, when the line down the back is drawn.
const BACK_ACROSS = 0.014;
const BACK_ACROSS_SHARE = 0.25;
const LOIN_SCALE = 0.76;
const bodyZ = (z: number): number => {
  if (z >= LOIN_FRONT) return z;
  if (z >= LOIN_BACK) return LOIN_FRONT + (z - LOIN_FRONT) * LOIN_SCALE;
  return z + (LOIN_FRONT - LOIN_BACK) * (1 - LOIN_SCALE);
};
/** Reference-cat coordinates to rest space. */
const B = (p: V3): V3 => [p[0], p[1], bodyZ(p[2])];
/**
 * Where two hands go round it to pick it up: how high the middle of the rib
 * cage is, and how far along the cat, which is just behind its elbows and
 * forward of the loin, where there are ribs under the hands and not belly.
 */
const RIBS_HEIGHT = 0.185;
const RIBS_Z = 0.062;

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
/**
 * The body wall breathes. Ribs swing out from the vertebrae that carry them,
 * and the belly behind them is pushed out by the diaphragm, while the spine
 * stays where it is. So each stretch of wall is a bone of its own, lying on
 * the bone of the spine that carries it, and the rig widens and deepens it
 * with the breath. One entry per bone of the spine, from the pelvis forward
 * to the chest: how much wider and how much deeper that stretch is with the
 * lungs full. The last ribs and the flank behind them move the most.
 */
const BREATH: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.016, 0.024],
  [0.04, 0.046],
  [0.056, 0.056],
  [0.058, 0.05],
  [0.046, 0.036],
  [0.024, 0.02],
];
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
/**
 * A mouth needs an inside, and skin can only be grown where there is a gap to
 * grow it in. So the cat is modelled with its mouth ajar by this many radians,
 * and the rig holds the jaw shut. Parts of the lower jaw are written where
 * they sit with the mouth closed and swung open about the hinge with `swing`.
 */
const JAW_AJAR = 0.24;
/**
 * The lips, by distance from the jaw's hinge: nearer than the first they do
 * not move with the jaw at all, further than the second they go all the way.
 */
const LIP_SOFT: readonly [number, number] = [2.0 * 0.01 * HEAD_SCALE, 4.4 * 0.01 * HEAD_SCALE];
const swing = (p: V3, angle: number): V3 => {
  const y = p[1] - JAW[1];
  const z = p[2] - JAW[2];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [p[0], JAW[1] + y * c - z * s, JAW[2] + y * s + z * c];
};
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
// 0.43 and 0.46 of the hip's height, which leaves the stifle open at close to a
// right angle with room to fold in the swing and to straighten in a leap. The
// hock stands a good third of the way up to the hip, and the feet stand nearer
// together than the hips are wide: a cat walks on a narrow track.
const HIP: V3 = B([0.034, 0.197, -0.150]);
const KNEE: V3 = B([0.043, 0.124, -0.107]);
const HOCK: V3 = B([0.034, 0.071, -0.181]);
const HIND_KNUCKLE: V3 = B([0.033, 0.016, -0.163]);

// The foreleg hangs from a shoulder blade that lies flat against a narrow
// chest, the top of it beside the spine. Upper arm and forearm are the same
// length, and the elbow is level with the bottom of the chest, half-way up the
// cat: all of the forearm shows under the body, which is what makes a cat's
// forelegs look as long as they do.
const SCAPULA: V3 = [0.028, 0.238, 0.088];
const SHOULDER: V3 = [0.036, 0.184, 0.128];
const ELBOW: V3 = [0.038, 0.124, 0.066];
const WRIST: V3 = [0.032, 0.040, 0.084];
const FRONT_KNUCKLE: V3 = [0.031, 0.015, 0.094];

const PAD_HEIGHT = 0.015;

export function buildCatAnatomy(build: CatBuild = DEFAULT_BUILD): CatAnatomy {
  // `chonk` is how round the cat is, up to a well-fed housecat; `unit` is how
  // far past that it has gone, 0..1, and is what makes it waddle-shaped.
  const chonk = Math.min(1, Math.max(0, build.chonk));
  const unit = Math.min(MAX_CHONK - 1, Math.max(0, build.chonk - 1));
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

  const bodyWall: { bone: string; host: string; swell: readonly [number, number] }[] = [];
  spineNames.forEach((host, index) => {
    const swell = BREATH[index];
    if (!swell || (swell[0] === 0 && swell[1] === 0)) return;
    const bone = `wall.${host}`;
    sk.bone(bone, host, sk.head(host));
    bodyWall.push({ bone, host, swell });
  });
  /** The stretch of body wall that a bone of the spine carries, or the bone itself if it carries none. */
  const wall = (host: string): string => (bodyWall.some((entry) => entry.host === host) ? `wall.${host}` : host);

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

  // The hide of the trunk lies on the body wall, not on the spine inside it.
  const trunkBind = chainBind(
    [PELVIS, ...SPINE, CHEST, add(CHEST, [0, -0.004, 0.05])],
    spineNames.map((name) => sk.index(wall(name))),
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
      ghost?: boolean;
    },
  ): void => {
    pending.push({
      name,
      shape,
      subtract: options.subtract,
      ghost: options.ghost,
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
  // Cross-sections along the body: z, the top of it, the bottom of it, and half
  // its width. A cat is narrow and deep in the chest, widest at the last ribs
  // and drawn up and in at the loin; its back dips a little behind the
  // shoulders and is highest over the hips. What hangs under that is fat, and
  // goes by `chonk`: the lean cat is as much of it as is bone and muscle.
  // An absolute unit also carries fat over its back, and fills out at the
  // shoulders and the rump as well as in the middle, so that it is round from
  // end to end and not a lean cat that has swallowed a melon.
  const belly = 0.001 + chonk * 0.019 + unit * 0.022;
  const girth = 1 + chonk * 0.16 + unit * 0.7;
  const back = unit * 0.012;
  const chest = 1 + chonk * 0.08 + unit * 0.55;
  const stations: readonly (readonly [number, number, number, number])[] = [
    [-0.192, 0.236 + back * 0.3, 0.172 - unit * 0.008, 0.026 * (1 + unit * 0.35)],
    [-0.150, 0.247 + back, 0.150 - unit * 0.022, 0.043 * girth],
    [-0.095, 0.245 + back, 0.147 - belly * 0.9, 0.040 * girth],
    [-0.040, 0.241 + back, 0.139 - belly * 1.1, 0.045 * girth],
    [0.025, 0.239 + back, 0.130 - belly * 0.7, 0.048 * girth],
    [0.085, 0.241 + back * 0.7, 0.126 - unit * 0.016, 0.044 * chest],
    [0.130, 0.241 + back * 0.3, 0.136 - unit * 0.008, 0.034 * (1 + unit * 0.4)],
    [0.162, 0.238, 0.162, 0.027 * (1 + unit * 0.15)],
  ];
  part("trunk", new Loft(stations.map(([z, top, bottom, rx]) => ({ at: B([0, (top + bottom) / 2, z]), radii: [rx, (top - bottom) / 2] })), [1, 0, 0], 0.75), {
    relax: 1,
    bind: trunkBind,
    k: 0.02,
    region: Region.Torso,
    fur: 0.015,
    falloff: 0.036,
  });
  // Withers: the muscle that fills the saddle between the shoulder blades. It
  // lies a little lower than the tops of them, so that they show when they rise.
  part("withers", new Ellipsoid([0, 0.2235, 0.098], [0.021, 0.016, 0.044]), {
    relax: 1,
    bind: trunkBind,
    k: 0.02,
    region: Region.Torso,
    fur: 0.015,
    falloff: 0.03,
  });
  // Deep chest keel between the forelegs.
  part("sternum", Ellipsoid.euler([0, 0.150, 0.096], [0.025, 0.025, 0.058], [0.16, 0, 0]), {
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
    host: wall("spine3"),
    centre: B([0, 0.150 - belly * 0.9, -0.004]),
    radii: [0.032 * girth, 0.014 + belly * 0.6, 0.044 + unit * 0.024],
    region: Region.Belly,
    fur: 0.016,
    soft: 0.74,
    hz: 3.3 - unit * 0.9,
    damping: 0.24,
    travel: 0.014 + chonk * 0.012 + unit * 0.02,
    gravity: 0.35,
    freedom: [1, 0.8, 0.5],
    k: 0.024 + unit * 0.016,
    falloff: 0.03,
  });
  softMass("bellyPouch", {
    relax: 1,
    host: wall("spine1"),
    centre: B([0, 0.157 - (belly - unit * 0.012) * 1.2, -0.066]),
    radii: [0.026 * girth, 0.013 + belly * 0.8, 0.038 + unit * 0.012],
    region: Region.Belly,
    fur: 0.017,
    soft: 0.82,
    hz: 2.7 - unit * 0.8,
    damping: 0.2,
    travel: 0.018 + chonk * 0.016 + unit * 0.024,
    gravity: 0.5,
    freedom: [1, 0.8, 0.6],
    k: 0.024 + unit * 0.016,
    falloff: 0.03,
  });
  softMass("breast", {
    relax: 0.8,
    host: wall("chest"),
    centre: [0, 0.167 - unit * 0.006, 0.140],
    radii: [0.023 * (1 + unit * 0.5), 0.028 * (1 + unit * 0.3), 0.018 * (1 + unit * 0.4)],
    region: Region.Chest,
    fur: 0.019,
    soft: 0.55,
    hz: 4.6 - unit * 1.2,
    damping: 0.3,
    travel: 0.008 + unit * 0.008,
    gravity: 0.2,
    k: 0.02,
  });

  // ---- neck ------------------------------------------------------------------------
  // An absolute unit has hardly any neck to speak of.
  const scarf = 1 + unit * 0.3;
  part("neck", new Loft([
    { at: [0, 0.194, 0.122], radii: [0.034 * scarf, 0.045 * scarf] },
    { at: [0, 0.211, 0.146], radii: [0.033 * scarf, 0.040 * scarf] },
    { at: [0, 0.230, 0.168], radii: [0.032 * scarf, 0.036 * (1 + unit * 0.15)] },
    { at: [0, 0.251, 0.190], radii: [0.032, 0.033] },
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
    radii: [0.025, 0.012, 0.032],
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
    // An absolute unit has a second chin, and it wobbles.
    centre: [0, 0.2070 - unit * 0.004, 0.1730],
    radii: [0.022 * (1 + unit * 0.45), 0.015 * (1 + unit * 0.5), 0.025 * (1 + unit * 0.2)],
    euler: [-0.75, 0, 0],
    region: Region.Chest,
    fur: 0.015,
    soft: 0.55,
    hz: 4.4 - unit * 1.2,
    damping: 0.3,
    travel: 0.007 + unit * 0.006,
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
    part(`brow.${s}`, face(Ellipsoid.euler(H(side * 1.95, 1.86, 1.9), HR(1.5, 0.62, 1.12), [0.24, 0, side * 0.07])), {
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
      radii: HR(2.0 * (1 + unit * 0.22), 1.6 * (1 + unit * 0.15), 2.15),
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
    part(`whiskerPad.${s}`, face(new Ellipsoid(H(side * 1.0, -1.96, 4.8), HR(1.1, 0.94, 0.98))), {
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
  // ---- mouth ------------------------------------------------------------------------
  // The lower jaw is written where it lies with the mouth shut. `grow` fattens
  // it, in metres.
  const chinShape = (grow = 0): SdfShape => new Ellipsoid(H(0, -3.0, 4.32), add(HR(1.1, 0.76, 1.06), [grow, grow, grow]));
  const jawlineShape = (grow = 0): SdfShape => new Limb(
    H(0, -2.55, 0.9),
    H(0, -2.85, 3.4),
    [0.0185 * HEAD_SCALE + grow, 0.0075 * HEAD_SCALE + grow],
    [0.0120 * HEAD_SCALE + grow, 0.0068 * HEAD_SCALE + grow],
  );
  // Chin and jawline are one bone under one skin, and what is carved to fit
  // them has to fit the fillet between them too.
  const jawShape = (grow = 0): SdfShape => new Fused(jawlineShape(grow), chinShape(grow), 0.006);
  const jawShut = jawShape();
  /**
   * How much of the jaw's swing the flesh at a point takes up, 0..1. Lips are
   * soft. At the front they go wherever the jaw goes; towards the corner of
   * the mouth they are carried less and less of the way, and behind it jaw and
   * cheek are one skin that does not move at all. So the mouth opens as a
   * wedge from its corner, and the skin there has little to fold away when it
   * shuts. The share goes by distance from the hinge, which swinging about the
   * hinge does not change: a point keeps its share wherever it is carried.
   */
  const lipShare = (y: number, z: number): number => smoothstep(LIP_SOFT[0], LIP_SOFT[1], Math.hypot(y - JAW[1], z - JAW[2]));
  const ajarCos = Math.cos(JAW_AJAR);
  const ajarSin = Math.sin(JAW_AJAR);
  /**
   * Where a point of the modelled, ajar cat goes when the mouth shuts, if the
   * jaw carries it `share` of the way. This is the very sum the rig does with
   * a skin weight of `share`, so flesh that is modelled through it shuts
   * exactly.
   */
  const shutTo = (x: number, y: number, z: number, share: number, out: [number, number, number]): void => {
    const dy = y - JAW[1];
    const dz = z - JAW[2];
    out[0] = x;
    out[1] = y + share * (dy * ajarCos + dz * ajarSin - dy);
    out[2] = z + share * (dz * ajarCos - dy * ajarSin - dz);
  };
  /** A shape of the shut jaw as it lies in the modelled pose: let fall as far as the lips there go. */
  const ajar = (shape: SdfShape): SdfShape => {
    const fallen = swing([shape.cx, shape.cy, shape.cz], JAW_AJAR);
    const centre: V3 = [shape.cx, (shape.cy + fallen[1]) / 2, (shape.cz + fallen[2]) / 2];
    const reach = Math.hypot(fallen[1] - shape.cy, fallen[2] - shape.cz) / 2;
    return new Moved(shape, (x, y, z, out) => shutTo(x, y, z, lipShare(y, z), out), centre, shape.radius + reach);
  };
  // A hair's breadth between the lips is the dark line they meet along.
  const LIP_CLEARANCE = 0.0005;
  // How thick the upper lip is at its edge.
  const LIP_EDGE = 0.0035;
  /** How far a point is from the place the shut jaw fills. Within the lips' clearance counts as in it. */
  const outsideJaw = (x: number, y: number, z: number): number => jawShut.distance(x, y, z) - LIP_CLEARANCE;
  const carried: [number, number, number] = [0, 0, 0];
  const outsideJawCarried = (x: number, y: number, z: number, share: number): number => {
    shutTo(x, y, z, share, carried);
    return outsideJaw(carried[0], carried[1], carried[2]);
  };
  /**
   * How much of the jaw's swing a point of skin about the mouth takes up, 0..1.
   *
   * Skin on the jaw takes what its place along the lips gives it, and skin on
   * the head above takes none. What is strung between the two at the corner of
   * the mouth has to fold away to nothing when the mouth shuts. It does if
   * each point of it is carried just as far as it can go without leaving the
   * place the shut jaw fills: then it comes to rest in the seam between the
   * lips, neither left behind as a flap nor pushed up into the lip.
   */
  const mouthShare = (x: number, y: number, z: number): number => {
    const share = lipShare(y, z);
    if (share <= 0) return 0;
    if (outsideJawCarried(x, y, z, share) <= 0) return share;
    const STEPS = 8;
    let above = share;
    for (let step = STEPS - 1; step >= 0; step -= 1) {
      let within = (share * step) / STEPS;
      if (outsideJawCarried(x, y, z, within) > 0) {
        above = within;
        continue;
      }
      for (let pass = 0; pass < 10; pass += 1) {
        const middle = (within + above) / 2;
        if (outsideJawCarried(x, y, z, middle) <= 0) within = middle;
        else above = middle;
      }
      return within;
    }
    // It is never where the shut jaw is. Above the jaw it is the head's; below,
    // it hangs from the jaw and goes with it.
    const step = 0.0004;
    const rise = (outsideJaw(x, y + step, z) - outsideJaw(x, y - step, z)) / (2 * step);
    return share * smoothstep(0.3, -0.1, rise);
  };
  const headBone = sk.index("head");
  const jawBone = sk.index("jaw");
  const mouthBind: BindFunction = (x, y, z, out) => {
    const share = mouthShare(x, y, z);
    const head = out[0] as BoneWeight;
    const jaw = out[1] as BoneWeight;
    head.bone = headBone;
    head.weight = 1 - share;
    jaw.bone = jawBone;
    jaw.weight = share;
    return 2;
  };
  /**
   * The lips part from the front of the mouth back to its corner, under the
   * eye. Behind the corner jaw and cheek are one flesh, which reaches from
   * where the jaw lies ajar up to where it lies shut.
   */
  const CORNER: V3 = H(0, -2.7, 2.15);
  part("commissure", face(new Cut(jawShut, CORNER, [0, 0, -1])), {
    bind: mouthBind,
    k: 0.007,
    region: Region.Chin,
    fur: 0.006,
    falloff: 0.008,
  });
  // The upper lip is carved to fit the jaw that shuts into it, so the lips meet
  // all the way round with nothing to spare. What the head was before the cut
  // is kept: the coat asks it which skin the shut lips cover.
  const mouthAt = H(0, -2.8, 3.8);
  const upperFlesh: SdfOp[] = pending
    .filter((entry) => !entry.ghost && Math.hypot(entry.shape.cx - mouthAt[0], entry.shape.cy - mouthAt[1], entry.shape.cz - mouthAt[2]) - entry.shape.radius < 0.035)
    .map((entry) => ({ shape: entry.shape, subtract: entry.subtract ?? false, k: entry.k }));
  const jawSocket = new Cut(jawShape(LIP_CLEARANCE), CORNER, [0, 0, 1]);
  // Where the jaw comes out from under the lip, the lip would thin away to
  // nothing, or end in an edge too sharp to draw. A real lip has a blunt
  // edge, so this one is cut back to one.
  const lipEdge = new Feather(upperFlesh, jawSocket, LIP_EDGE, mouthAt, 0.035);
  const mouthCut: SdfOp[] = [
    { shape: jawSocket, subtract: true, k: 0.002 },
    { shape: lipEdge, subtract: true, k: 0 },
  ];
  part("jawSocket", jawSocket, { ...(mouthCut[0] as SdfOp), region: Region.Muzzle, fur: 0 });
  part("lipEdge", lipEdge, { ...(mouthCut[1] as SdfOp), region: Region.Muzzle, fur: 0 });
  // The head as the jaw finds it when it shuts.
  const headShut: SdfOp[] = [...upperFlesh, ...mouthCut];
  part("jaw", face(ajar(jawShut)), {
    bind: mouthBind,
    k: 0.007,
    region: Region.Chin,
    fur: 0.005,
    falloff: 0.014,
  });
  // The muzzle is close enough to the jaw's lip to take a share of it, and a
  // lip that only mostly follows the jaw does not quite shut. So the jaw's own
  // skin is told outright that it is the jaw's.
  part("lowerLip", face(ajar(new Cut(jawShut, add(CORNER, [0, 0, -0.006]), [0, 0, 1]))), {
    ghost: true,
    bind: mouthBind,
    k: 0,
    region: Region.Chin,
    fur: 0.005,
    falloff: 0.003,
    strength: 120,
  });

  // ---- tail -------------------------------------------------------------------------
  for (let index = 0; index < TAIL_SEGMENTS; index += 1) {
    const t0 = index / TAIL_SEGMENTS;
    const t1 = (index + 1) / TAIL_SEGMENTS;
    const radius = (t: number): number => 0.0112 - 0.0034 * t - 0.0022 * t * t * t;
    const z0 = TAIL_BASE[2] - index * TAIL_SEGMENT_LENGTH;
    const z1 = z0 - TAIL_SEGMENT_LENGTH;
    part(`tail${index}`, new Limb([0, TAIL_BASE[1], z0], [0, TAIL_BASE[1], z1], radius(t0), radius(t1)), {
      bind: `tail${index}`,
      k: 0.01,
      region: Region.Tail,
      fur: 0.015 * (1 - 0.3 * t1),
      falloff: 0.02,
      lean: 0.55,
    });
  }
  // Root of the tail swells into the rump.
  part("tailRoot", new Limb(B([0, 0.216, -0.172]), B([0, 0.221, -0.204]), [0.022, 0.022], [0.0135, 0.0135]), {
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
    part(`scapulaBlade.${s}`, Ellipsoid.along(m([0.0195, 0.2415, 0.0875]), m([0.0370, 0.1850, 0.1275]), [0.0085, 0.0240], sideHint, 1.05), {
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
      to: [`scapula.${s}`, m([0.0350, 0.1900, 0.1320])],
      radii: [0.0110, 0.0165],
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
      from: [`scapula.${s}`, m([0.036, 0.222, 0.097])],
      to: [`humerus.${s}`, m([0.040, 0.156, 0.106])],
      radii: [0.0105, 0.0200],
      host: `scapula.${s}`,
      channel: `${front}.ext`,
      region: Region.LegFront,
      fur: 0.011,
      soft: 0.55,
      relaxedHz: 6,
      tenseHz: 12,
      sideHint,
    });
    part(`upperArm.${s}`, new Limb(m(SHOULDER), m(ELBOW), [0.0135, 0.0215], [0.0120, 0.0170], sideHint), {
      relax: 0.8,
      bind: `humerus.${s}`,
      k: 0.015,
      region: Region.LegFront,
      fur: 0.012,
    });
    muscle(`triceps.${s}`, {
      relax: 0.8,
      from: [`scapula.${s}`, m([0.036, 0.206, 0.080])],
      to: [`radius.${s}`, m([0.039, 0.131, 0.051])],
      radii: [0.0115, 0.0190],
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
      from: [`scapula.${s}`, m([0.036, 0.190, 0.136])],
      to: [`radius.${s}`, m([0.037, 0.114, 0.078])],
      radii: [0.0090, 0.0110],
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
      from: [wall("chest"), m([0.008, 0.150, 0.122])],
      to: [`humerus.${s}`, m([0.035, 0.153, 0.106])],
      radii: [0.0130, 0.0180],
      host: wall("chest"),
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
      from: [wall("spine4"), h([0.028, 0.205, 0.016])],
      to: [`humerus.${s}`, m([0.038, 0.150, 0.090])],
      radii: [0.0085, 0.0220],
      host: wall("spine5"),
      channel: `${front}.ext`,
      region: Region.Torso,
      fur: 0.012,
      soft: 0.5,
      relaxedHz: 4.5,
      tenseHz: 9,
      sideHint,
    });
    part(`forearm.${s}`, new Limb(m(ELBOW), m(WRIST), [0.0125, 0.0155], [0.0100, 0.0108], sideHint), {
      relax: 0.2,
      bind: `radius.${s}`,
      k: 0.01,
      region: Region.LegFront,
      fur: 0.0065,
      lean: 0.8,
    });
    muscle(`forearmFlexor.${s}`, {
      relax: 0.2,
      from: [`humerus.${s}`, m([0.038, 0.129, 0.060])],
      to: [`metacarpus.${s}`, m([0.032, 0.042, 0.080])],
      radii: [0.0090, 0.0105],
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
    part(`metacarpus.${s}`, new Limb(m(WRIST), m(FRONT_KNUCKLE), 0.0106, 0.0124), {
      bind: `metacarpus.${s}`,
      k: 0.008,
      region: Region.LegFront,
      fur: 0.0045,
      lean: 0.85,
    });
    addPaw(part, `F.${s}`, `toesF.${s}`, m(FRONT_KNUCKLE), side, 1.14);

    // -- hind leg: the haunch is mostly muscle --
    part(`thigh.${s}`, new Limb(m(HIP), m(KNEE), [0.0200, 0.0400], [0.0150, 0.0225], sideHint), {
      relax: 1,
      bind: `femur.${s}`,
      k: 0.018,
      region: Region.LegHind,
      fur: 0.0135,
    });
    muscle(`gluteus.${s}`, {
      relax: 1,
      from: ["pelvis", h([0.026, 0.227, -0.124])],
      to: [`femur.${s}`, h([0.040, 0.186, -0.162])],
      radii: [0.0150 + chonk * 0.005, 0.025],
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
      from: ["pelvis", h([0.031, 0.207, -0.192])],
      to: [`tibia.${s}`, h([0.045, 0.106, -0.1225])],
      radii: [0.0145 + chonk * 0.005, 0.031],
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
      from: ["pelvis", h([0.031, 0.213, -0.118])],
      to: [`tibia.${s}`, h([0.043, 0.114, -0.103])],
      radii: [0.0130, 0.0190],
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
      from: [wall("spine2"), h([0.033, 0.160, -0.036])],
      to: [`femur.${s}`, h([0.041, 0.140, -0.105])],
      radii: [0.0065 + unit * 0.006, 0.0150 + unit * 0.01],
      host: wall("spine1"),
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
    part(`gaskin.${s}`, new Limb(m(KNEE), m(HOCK), [0.0140, 0.0210], [0.0088, 0.0105], sideHint), {
      relax: 0.25,
      bind: `tibia.${s}`,
      k: 0.012,
      region: Region.LegHind,
      fur: 0.008,
      lean: 0.75,
    });
    muscle(`gastrocnemius.${s}`, {
      relax: 0.25,
      from: [`femur.${s}`, h([0.042, 0.131, -0.124])],
      to: [`metatarsus.${s}`, h([0.034, 0.077, -0.188])],
      radii: [0.0088, 0.0118],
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
    part(`metatarsus.${s}`, new Limb(m(HOCK), m(HIND_KNUCKLE), 0.0100, 0.0120), {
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
      centre: h([0.029, 0.217, -0.168]),
      radii: [0.0165 + chonk * 0.009 + unit * 0.011, 0.020 + chonk * 0.005 + unit * 0.008, 0.026 + chonk * 0.005 + unit * 0.008],
      region: Region.Torso,
      fur: 0.013,
      soft: 0.6,
      hz: 4.4,
      damping: 0.22,
      travel: 0.01 + chonk * 0.008 + unit * 0.01,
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

  const mouthSpot: [number, number, number] = [0, 0, 0];
  /**
   * How far apart the lips are at a point on or between them, with the mouth
   * shut. For the head's skin that is how far off the jaw is, and for the
   * jaw's how far off the head.
   */
  const lipsApart = (x: number, y: number, z: number): number =>
    Math.max(jawShut.distance(x, y, z), evaluateOps(headShut, x, y, z));
  // Lips this far apart or less are touching. A little more than the hair's
  // breadth they are held apart by, since the fillet of the cut adds to it.
  const LIPS_MEET = 0.0009;
  // Outside the line the lips meet along, they are bare until this much
  // further apart. It is not far: a cat is furred to the edge of its mouth.
  const LIP_BARE = 0.0006;
  // Inside it, they are pigmented for this far before the lining begins. It
  // has to be more than the skin's vertices are apart, or lining shows at the
  // line.
  const LIP_RIM = 0.005;
  const RIM_STEPS = 3;
  const RIM_WAYS = 8;
  const jawNormal: [number, number, number] = [0, 0, 0];
  /** Which way the shut jaw's surface faces at a point on or near it. */
  const jawFacing = (x: number, y: number, z: number, out: [number, number, number]): void => {
    const e = 0.0003;
    const nx = jawShut.distance(x + e, y, z) - jawShut.distance(x - e, y, z);
    const ny = jawShut.distance(x, y + e, z) - jawShut.distance(x, y - e, z);
    const nz = jawShut.distance(x, y, z + e) - jawShut.distance(x, y, z - e);
    const length = Math.hypot(nx, ny, nz) || 1;
    out[0] = nx / length;
    out[1] = ny / length;
    out[2] = nz / length;
  };
  /**
   * How far in from the line the lips meet along a point of the seam between
   * them is, up to `LIP_RIM`. It walks out over the jaw every way from under
   * the point until it comes to where the lips have parted.
   */
  const insideLips = (x: number, y: number, z: number): number => {
    const stride = LIP_RIM / RIM_STEPS;
    jawFacing(x, y, z, jawNormal);
    let [nx, ny, nz] = jawNormal;
    // Down onto the jaw.
    const down = jawShut.distance(x, y, z);
    const fx = x - nx * down;
    const fy = y - ny * down;
    const fz = z - nz * down;
    const under = evaluateOps(headShut, fx, fy, fz);
    if (under >= LIPS_MEET) return 0;
    // Two directions along the jaw's surface, square to each other.
    let ux = 0;
    let uy = -nz;
    let uz = ny;
    if (Math.abs(nx) > 0.9) {
      ux = -nz;
      uy = 0;
      uz = nx;
    }
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;
    let depth = LIP_RIM;
    for (let way = 0; way < RIM_WAYS; way += 1) {
      const c = Math.cos((way * 2 * Math.PI) / RIM_WAYS);
      const s = Math.sin((way * 2 * Math.PI) / RIM_WAYS);
      let dx = ux * c + vx * s;
      let dy = uy * c + vy * s;
      let dz = uz * c + vz * s;
      let qx = fx;
      let qy = fy;
      let qz = fz;
      let before = under;
      for (let step = 1; step <= RIM_STEPS; step += 1) {
        if ((step - 1) * stride >= depth) break;
        qx += dx * stride;
        qy += dy * stride;
        qz += dz * stride;
        // Back onto the jaw, and on the same way along it.
        jawFacing(qx, qy, qz, jawNormal);
        [nx, ny, nz] = jawNormal;
        const off = jawShut.distance(qx, qy, qz);
        qx -= nx * off;
        qy -= ny * off;
        qz -= nz * off;
        const along = dx * nx + dy * ny + dz * nz;
        dx -= nx * along;
        dy -= ny * along;
        dz -= nz * along;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        const apart = evaluateOps(headShut, qx, qy, qz);
        if (apart >= LIPS_MEET) {
          const reached = (step - 1 + (LIPS_MEET - before) / (apart - before)) * stride;
          if (reached < depth) depth = reached;
          break;
        }
        before = apart;
      }
    }
    return depth;
  };

  // ---- teeth ------------------------------------------------------------------------
  // Teeth are written where they stand with the mouth shut: each rooted in the
  // gum of its own jaw and reaching into the flesh of the other. That is why
  // none of them shows until the mouth opens.
  /** How high the gum is at a place over the shut jaw: the top of the jaw there. */
  const gumLine = (x: number, z: number): number => {
    let above = H(0, -1.6, 0)[1];
    let within = H(0, -2.95, 0)[1];
    for (let pass = 0; pass < 24; pass += 1) {
      const middle = (above + within) / 2;
      if (jawShut.distance(x, middle, z) > 0) above = middle;
      else within = middle;
    }
    return (above + within) / 2;
  };
  // How far a tooth's root goes into its own gum.
  const TOOTH_SUNK = 0.0015;
  // A shut tooth is buried in the other jaw, all but where it crosses the
  // hair's breadth between the lips, and that much of it can be glimpsed
  // along the seam. So the gum is made to climb the tooth that far and a
  // little further, and enamel begins this deep in the flesh opposite. What
  // is glimpsed is then gum, which is what lies behind a cat's lips.
  const ENAMEL_DEEP = 0.0004;
  const toothSpot: [number, number, number] = [0, 0, 0];
  const toothGum = (upper: boolean, x: number, y: number, z: number): number => {
    if (upper) return jawShut.distance(x, y, z) + ENAMEL_DEEP;
    // The jaw's teeth are asked about where the jaw has them when it is shut.
    shutTo(x, y, z, 1, toothSpot);
    return evaluateOps(headShut, toothSpot[0], toothSpot[1], toothSpot[2]) + ENAMEL_DEEP;
  };
  const upperTeeth: Tooth[] = [];
  const lowerTeeth: Tooth[] = [];
  /**
   * A tooth on each side. In head centimetres: where it leaves the gum, how
   * long it is, how wide across the jaw and along it, how blunt, and how far
   * its tip leans out to the side and forward.
   */
  const tooth = (
    upper: boolean,
    hx: number,
    hz: number,
    length: number,
    width: readonly [number, number],
    blunt: number,
    lean: readonly [number, number] = [0, 0],
  ): void => {
    const cm = 0.01 * HEAD_SCALE;
    for (const side of [1, -1]) {
      const [x, , z] = H(hx * side, 0, hz);
      // The lower teeth stand on the jaw. The upper ones hang from the roof
      // carved to fit it, a hair's breadth higher.
      const gum = gumLine(x, z) + (upper ? LIP_CLEARANCE : 0);
      const out = upper ? -1 : 1;
      // The jaw's teeth go with it to where the skin was grown.
      const stand = (p: V3): V3 => (upper ? p : swing(p, JAW_AJAR));
      (upper ? upperTeeth : lowerTeeth).push({
        root: stand([x, gum - out * TOOTH_SUNK, z]),
        tip: stand([x + lean[0] * side * cm, gum + out * length * cm, z + lean[1] * cm]),
        radius: [width[0] * cm, width[1] * cm],
        blunt,
      });
    }
  };
  // Fangs, the upper pair outside the lower and behind them, as a cat's are.
  tooth(true, 0.72, 4.42, 0.68, [0.15, 0.15], 1.35, [0.03, -0.07]);
  tooth(false, 0.48, 4.52, 0.5, [0.11, 0.11], 1.35, [0.02, -0.04]);
  // Six small incisors between each pair, the upper row just ahead of the lower.
  for (const hx of [0.09, 0.26, 0.42]) tooth(true, hx, 4.66 - 0.5 * hx * hx, 0.2, [0.06, 0.05], 2.2);
  for (const hx of [0.07, 0.2, 0.32]) tooth(false, hx, 4.58 - 0.6 * hx * hx, 0.18, [0.05, 0.045], 2.2);
  // Cheek teeth: blades set along the jaw, in the upper jaw only. That far
  // back the lower lip is soft and goes only part of the way with the jaw, so
  // nothing stiff can sit in it.
  tooth(true, 0.68, 3.98, 0.26, [0.085, 0.17], 1.25);
  tooth(true, 0.7, 3.52, 0.32, [0.095, 0.22], 1.25);

  // The top of the cat, found on the skin itself: straight up from each joint of the spine to where the flesh ends.
  // The skin there does not belong to the bone under it. Over a joint it is shared by the bones that meet there,
  // behind the skull it goes mostly with the head, and at the root of the tail mostly with the hips: so each point
  // is given the bones the skin at it has, and is carried as the skin is.
  const skin: SdfOp[] = parts.filter((part) => !part.ghost).map((part) => ({ shape: part.shape, subtract: part.subtract ?? false, k: part.k }));
  const boneNames: string[] = [];
  boneIndex.forEach((index, name) => {
    boneNames[index] = name;
  });
  const boneCount = sk.bones.length + muscles.length + softMasses.length;
  const topOver = (bone: string, z: number): CatLandmarks["backLine"][number] => {
    const joint = sk.head(bone);
    let inside = joint[1];
    let outside = joint[1] + 0.2;
    for (let step = 0; step < 24; step += 1) {
      const middle = (inside + outside) / 2;
      if (evaluateOps(skin, 0, middle, z) < 0) inside = middle;
      else outside = middle;
    }
    // A hand is wider than a line, and the hide across the top of a cat is loose: what the hand lies on goes with
    // the skin a finger's width to either side as much as with the strip down the middle. That matters over the
    // shoulders, where the blades stand up either side of the spine when the cat crouches and take the skin
    // between them up too.
    const share = new Map<string, number>();
    for (const [x, part] of [[0, 1 - 2 * BACK_ACROSS_SHARE], [BACK_ACROSS, BACK_ACROSS_SHARE], [-BACK_ACROSS, BACK_ACROSS_SHARE]] as const) {
      let under = joint[1];
      let over = inside + 0.01;
      for (let step = 0; step < 20; step += 1) {
        const middle = (under + over) / 2;
        if (evaluateOps(skin, x, middle, z) < 0) under = middle;
        else over = middle;
      }
      for (const entry of skinBinding(parts, boneCount, x, under, z)) {
        const name = boneNames[entry.bone] as string;
        share.set(name, (share.get(name) ?? 0) + entry.weight * part);
      }
    }
    const bones = [...share].map(([name, weight]) => ({ bone: name, weight })).sort((a, b) => b.weight - a.weight);
    if (bones.length === 0) throw new Error(`Nothing carries the skin over "${bone}".`);
    return { point: [0, inside, z], bones };
  };
  const backLine = [
    topOver("head", SKULL[2] + 0.004),
    topOver("head", HEAD[2]),
    ...neckNames.slice(1, -1).reverse().map((bone) => topOver(bone, sk.head(bone)[2])),
    ...spineNames.slice().reverse().map((bone) => topOver(bone, sk.head(bone)[2])),
    topOver("tail0", sk.head("tail0")[2]),
  ];

  const landmarks: CatLandmarks = {
    tailSegments: TAIL_SEGMENTS,
    tailSegmentLength: TAIL_SEGMENT_LENGTH,
    spineBones: spineNames,
    neckBones: neckNames,
    bodyWall,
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
    jawAjar: JAW_AJAR,
    jawHinge: JAW,
    mouthSkin: (x, y, z, out) => {
      const whole = lipShare(y, z);
      // Only the jaw's own skin, and what is strung across the mouth, goes
      // with the jaw here: the cheek beside it hangs from it but stays put.
      const onJaw = smoothstep(0.003, 0.001, outsideJawCarried(x, y, z, whole));
      const between = outsideJaw(x, y, z) <= 0 ? 1 : 0;
      const share = mouthShare(x, y, z) * Math.max(onJaw, between);
      // Where the skin is once the mouth has shut, and how far apart the lips
      // are there.
      shutTo(x, y, z, share, mouthSpot);
      const [sx, sy, sz] = mouthSpot;
      const apart = lipsApart(sx, sy, sz);
      const cover = apart >= LIPS_MEET ? (apart - LIPS_MEET) / LIP_BARE : -insideLips(sx, sy, sz) / LIP_RIM;
      out.jaw = whole > 1e-4 ? share / whole : 0;
      // Behind the corner of the mouth there are no lips.
      out.cover = Math.max(cover, (CORNER[2] - z) / 0.001);
    },
    teeth: { upper: upperTeeth, lower: lowerTeeth, gum: toothGum },
    whiskerRoot: { L: H(1.45, -1.85, 5.05), R: H(-1.45, -1.85, 5.05) },
    skull: SKULL,
    headScale: HEAD_SCALE,
    backLine,
    ribs: { at: [0, RIBS_HEIGHT, RIBS_Z], half: lerp(0.048 * girth, 0.044 * chest, (RIBS_Z - 0.025) / 0.06), deep: 0.057 + belly * 0.15 + back * 0.5 },
  };

  return {
    bones: sk.bones,
    muscles,
    softMasses,
    parts,
    boneCount,
    regionCount: REGION_COUNT,
    landmarks,
    build,
    boneIndex,
  };
}

/** How far each toe is to the side of the middle of the paw, metres, before the paw is scaled. */
export const TOE_SPREAD = [-0.0124, -0.0043, 0.0043, 0.0124] as const;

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
  const base: V3 = [knuckle[0], 0.0115 * scale, knuckle[2] + 0.0055 * scale];
  part(`paw${name}`, new RadialFlow(new Ellipsoid(base, [0.0152 * scale, 0.0105 * scale, 0.0195 * scale]), flowFrom), {
    bind: bone,
    k: 0.007,
    region: Region.Paw,
    fur: 0.0032,
    falloff: 0.014,
    lean: 0.8,
  });
  const spread = TOE_SPREAD;
  const reach = [0.0165, 0.0225, 0.0225, 0.0165];
  spread.forEach((offset, index) => {
    const centre: V3 = [knuckle[0] + offset * scale * side, 0.0088 * scale, knuckle[2] + (reach[index] as number) * scale];
    part(`toe${name}.${index}`, new RadialFlow(new Ellipsoid(centre, [0.0049 * scale, 0.0078 * scale, 0.0092 * scale]), flowFrom), {
      bind: bone,
      k: 0.0018,
      region: Region.Paw,
      fur: 0.0019,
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
