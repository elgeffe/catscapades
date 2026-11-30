import type { BindFunction, BodyPart, BoneWeight } from "../creature/body-builder";
import { SkeletonBuilder, type CreatureDefinition } from "../creature/definition";
import { Ellipsoid, Limb, Loft, type SdfShape, type V3 } from "../creature/sdf";
import { buildHand, type HandMarks } from "./hand";

/**
 * The person who lives in the flat, described the same way as the cat: a
 * skeleton and the masses hung on it. They are drawn far more simply (no
 * muscles, no fur) but grow out of the same machinery, so they are one smooth
 * skinned body rather than a stack of capsules.
 *
 * Axes as for the cat: +X is their left, +Y up, +Z the way they face.
 */

export const HumanRegion = { SKIN: 0, HAIR: 1, TOP: 2, TROUSERS: 3, SLIPPERS: 4 } as const;
export const HUMAN_REGION_COUNT = 5;

export type Side = "L" | "R";
export const SIDES: readonly Side[] = ["L", "R"];

export interface HumanLandmarks {
  readonly pelvis: V3;
  readonly hip: Readonly<Record<Side, V3>>;
  readonly knee: Readonly<Record<Side, V3>>;
  readonly ankle: Readonly<Record<Side, V3>>;
  readonly shoulder: Readonly<Record<Side, V3>>;
  readonly elbow: Readonly<Record<Side, V3>>;
  readonly wrist: Readonly<Record<Side, V3>>;
  /** Middle of the palm. */
  readonly palm: Readonly<Record<Side, V3>>;
  /** Each hand: its joints, and which way round it is. */
  readonly hand: Readonly<Record<Side, HandMarks>>;
  readonly head: V3;
  readonly eye: Readonly<Record<Side, V3>>;
  readonly mouth: V3;
  readonly crown: V3;
  readonly thigh: number;
  /** How far the front of the thigh is from the middle of it, at the hip and at the knee: where a hand laid on it lies. */
  readonly thighFront: readonly [number, number];
  readonly shin: number;
  readonly upperArm: number;
  readonly forearm: number;
  /** Height of the pelvis joint above the floor when standing straight. */
  readonly standing: number;
}

export interface HumanAnatomy extends CreatureDefinition {
  /**
   * The flesh of the hands, which is no part of `parts`: a finger is thinner
   * than the body's skin is drawn, so the hands are grown by themselves, far
   * more finely, and joined on at the cuffs.
   */
  readonly handParts: readonly BodyPart[];
  readonly landmarks: HumanLandmarks;
}

/** How far the front of a thigh is from the middle of it, at the hip and at the knee, metres. */
const THIGH_FRONT = [0.09, 0.064] as const;
/** How far short of the wrist the sleeve of the jumper stops, to where its rounded end begins: metres. */
const CUFF = 0.028;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const mirror = (a: V3): V3 => [-a[0], a[1], a[2]];
const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function buildHumanAnatomy(): HumanAnatomy {
  const sk = new SkeletonBuilder();
  const PELVIS: V3 = [0, 0.93, 0];
  const SPINE: V3 = [0, 1.03, 0];
  const CHEST: V3 = [0, 1.19, 0];
  const NECK: V3 = [0, 1.405, 0];
  const HEAD: V3 = [0, 1.49, 0.008];
  sk.bone("pelvis", null, PELVIS);
  sk.bone("spine", "pelvis", SPINE);
  sk.bone("chest", "spine", CHEST);
  sk.bone("neck", "chest", NECK);
  sk.bone("head", "neck", HEAD);

  // Arms rest a little way out from the body, so that sleeves and sides grow as separate surfaces.
  const armAngle = (38 * Math.PI) / 180;
  const armDirection: V3 = [Math.sin(armAngle), -Math.cos(armAngle), 0];
  const UPPER_ARM = 0.27;
  const FOREARM = 0.25;
  const shoulderL: V3 = [0.188, 1.365, 0];
  const elbowL = add(shoulderL, scale(armDirection, UPPER_ARM));
  const wristL = add(elbowL, scale(armDirection, FOREARM));
  const hipL: V3 = [0.095, 0.875, 0];
  const kneeL: V3 = [0.1, 0.475, 0.006];
  const ankleL: V3 = [0.1, 0.078, 0];

  const side = <T extends V3>(left: T): Record<Side, V3> => ({ L: left, R: mirror(left) });
  const shoulder = side(shoulderL);
  const elbow = side(elbowL);
  const wrist = side(wristL);
  const hip = side(hipL);
  const knee = side(kneeL);
  const ankle = side(ankleL);
  for (const s of SIDES) {
    sk.bone(`upperArm.${s}`, "chest", shoulder[s]);
    sk.bone(`forearm.${s}`, `upperArm.${s}`, elbow[s]);
    sk.bone(`hand.${s}`, `forearm.${s}`, wrist[s]);
    sk.bone(`thigh.${s}`, "pelvis", hip[s]);
    sk.bone(`shin.${s}`, `thigh.${s}`, knee[s]);
    sk.bone(`foot.${s}`, `shin.${s}`, ankle[s]);
  }
  // A hand hangs with its fingers down the line of the arm, its palm to the thigh and its thumb to the front.
  const handParts: BodyPart[] = [];
  const hand = {} as Record<Side, HandMarks>;
  for (const s of SIDES) {
    const sign = s === "L" ? 1 : -1;
    const built = buildHand(sk, {
      suffix: s,
      bone: `hand.${s}`,
      wrist: wrist[s],
      along: [sign * armDirection[0], armDirection[1], 0],
      facing: [sign * armDirection[1], -armDirection[0], 0],
      thumbward: [0, 0, 1],
      region: HumanRegion.SKIN,
    });
    handParts.push(...built.parts);
    hand[s] = built.marks;
  }
  const palm: Record<Side, V3> = { L: hand.L.palm, R: hand.R.palm };

  const parts: BodyPart[] = [];
  const part = (
    name: string,
    shape: SdfShape,
    options: { bind: string | BindFunction; region: number; k?: number; falloff?: number; strength?: number },
  ): void => {
    parts.push({
      name,
      shape,
      k: options.k ?? 0.018,
      bind: typeof options.bind === "string" ? sk.index(options.bind) : options.bind,
      falloff: options.falloff ?? 0.03,
      strength: options.strength,
      region: options.region,
      fur: 0,
    });
  };

  /** Shares a point between two bones. */
  const share = (a: string, b: string, weight: number): BindFunction => {
    const ia = sk.index(a);
    const ib = sk.index(b);
    return (_x, _y, _z, out) => {
      (out[0] as BoneWeight).bone = ia;
      (out[0] as BoneWeight).weight = 1 - weight;
      (out[1] as BoneWeight).bone = ib;
      (out[1] as BoneWeight).weight = weight;
      return 2;
    };
  };
  // The trunk bends smoothly from the hips to the chest.
  const pelvisIndex = sk.index("pelvis");
  const spineIndex = sk.index("spine");
  const chestIndex = sk.index("chest");
  const trunk: BindFunction = (_x, y, _z, out) => {
    const t = Math.min(1, Math.max(0, (y - 0.95) / (1.26 - 0.95)));
    const a = out[0] as BoneWeight;
    const b = out[1] as BoneWeight;
    if (t < 0.5) {
      a.bone = pelvisIndex;
      a.weight = 1 - t * 2;
      b.bone = spineIndex;
      b.weight = t * 2;
    } else {
      a.bone = spineIndex;
      a.weight = 2 - t * 2;
      b.bone = chestIndex;
      b.weight = t * 2 - 1;
    }
    return 2;
  };

  const { SKIN, HAIR, TOP, TROUSERS, SLIPPERS } = HumanRegion;

  part("hips", new Ellipsoid([0, 0.905, -0.006], [0.16, 0.112, 0.118]), { bind: "pelvis", region: TROUSERS, k: 0.03 });
  part(
    "torso",
    new Loft(
      [
        { at: [0, 0.945, 0], radii: [0.168, 0.122] },
        { at: [0, 1.0, 0], radii: [0.162, 0.118] },
        { at: [0, 1.1, 0.002], radii: [0.146, 0.104] },
        { at: [0, 1.21, 0.006], radii: [0.154, 0.108] },
        { at: [0, 1.31, 0.004], radii: [0.166, 0.102] },
        // The yoke: out as far as the joints of the shoulders, and from there
        // one slope up to the neck, the way the muscle from neck to shoulder runs.
        { at: [0, 1.372, 0.002], radii: [0.176, 0.094] },
        { at: [0, 1.398, 0], radii: [0.164, 0.086] },
        { at: [0, 1.416, 0], radii: [0.128, 0.074] },
        { at: [0, 1.434, 0], radii: [0.088, 0.062] },
        { at: [0, 1.454, 0], radii: [0.054, 0.052] },
      ],
      [1, 0, 0],
      0.6,
    ),
    { bind: trunk, region: TOP, k: 0.012, strength: 1.5 },
  );
  part("neck", new Limb([0, 1.4, 0], [0, 1.5, 0.008], 0.047, 0.045), { bind: "neck", region: SKIN, k: 0.014 });
  part("skull", new Ellipsoid([0, 1.578, 0.016], [0.097, 0.118, 0.106]), { bind: "head", region: SKIN, k: 0.012 });
  part("jaw", new Ellipsoid([0, 1.518, 0.04], [0.064, 0.05, 0.062]), { bind: "head", region: SKIN, k: 0.03 });
  part("nose", new Ellipsoid([0, 1.556, 0.119], [0.013, 0.02, 0.021]), { bind: "head", region: SKIN, k: 0.01 });
  part("hair", new Ellipsoid([0, 1.624, -0.02], [0.108, 0.097, 0.119]), { bind: "head", region: HAIR, k: 0.006, falloff: 0.014, strength: 2 });
  part("bun", new Ellipsoid([0, 1.716, -0.062], [0.046, 0.04, 0.046]), { bind: "head", region: HAIR, k: 0.012, falloff: 0.014, strength: 2 });

  for (const s of SIDES) {
    const sign = s === "L" ? 1 : -1;
    part(`ear.${s}`, new Ellipsoid([sign * 0.097, 1.568, 0.004], [0.012, 0.029, 0.019]), { bind: "head", region: SKIN, k: 0.008 });
    // The cap of muscle over the joint. It tops out where the slope from the
    // neck arrives and rounds over into the arm: any higher and it sits on
    // the shoulder like a ball with a dip between it and the neck.
    part(`shoulder.${s}`, new Ellipsoid([sign * 0.184, 1.35, 0], [0.056, 0.05, 0.062]), {
      bind: share("chest", `upperArm.${s}`, 0.5),
      region: TOP,
      k: 0.03,
    });
    // The arm starts a little way down from the joint, for the same reason: its rounded end is as wide as the arm.
    const armTop = add(shoulder[s], scale([sign * armDirection[0], armDirection[1], 0], 0.022));
    part(`upperArm.${s}`, new Limb(armTop, elbow[s], 0.05, 0.047, [0, 0, 1]), { bind: `upperArm.${s}`, region: TOP, k: 0.016 });
    // The sleeve stops short of the wrist, and the hand comes out of the end of it.
    const cuff = add(wrist[s], scale(hand[s].along, -CUFF));
    part(`forearm.${s}`, new Limb(elbow[s], cuff, 0.047, 0.038, [0, 0, 1]), { bind: `forearm.${s}`, region: TOP, k: 0.012 });
    part(`thigh.${s}`, new Limb(hip[s], knee[s], [0.084, THIGH_FRONT[0]], [0.06, THIGH_FRONT[1]]), { bind: `thigh.${s}`, region: TROUSERS, k: 0.02 });
    part(`shin.${s}`, new Limb(knee[s], add(ankle[s], [0, 0.012, 0]), [0.057, 0.062], [0.042, 0.045]), { bind: `shin.${s}`, region: TROUSERS, k: 0.014 });
    part(`foot.${s}`, new Ellipsoid([sign * 0.1, 0.038, 0.052], [0.05, 0.038, 0.12]), { bind: `foot.${s}`, region: SLIPPERS, k: 0.012, falloff: 0.02 });
  }

  return {
    bones: sk.bones,
    muscles: [],
    softMasses: [],
    parts,
    handParts,
    boneCount: sk.bones.length,
    regionCount: HUMAN_REGION_COUNT,
    landmarks: {
      pelvis: PELVIS,
      hip,
      knee,
      ankle,
      shoulder,
      elbow,
      wrist,
      palm,
      hand,
      head: HEAD,
      eye: side([0.035, 1.588, 0.108]),
      mouth: [0, 1.525, 0.1145],
      crown: [0, 1.76, -0.03],
      thigh: distance(hipL, kneeL),
      thighFront: THIGH_FRONT,
      shin: distance(kneeL, ankleL),
      upperArm: UPPER_ARM,
      forearm: FOREARM,
      standing: PELVIS[1],
    },
  };
}
