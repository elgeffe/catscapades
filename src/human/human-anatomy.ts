import type { BindFunction, BodyPart, BoneWeight } from "../creature/body-builder";
import { SkeletonBuilder, type CreatureDefinition } from "../creature/definition";
import { fbm3, smoothstep } from "../core/math";
import { Ellipsoid, Limb, Loft, Rippled, type SdfShape, type V3 } from "../creature/sdf";
import { buildHand, type HandMarks } from "./hand";
import { PLAIN_LOOK, type Look } from "./look";

/**
 * The person who lives in the flat, described the same way as the cat: a
 * skeleton and the masses hung on it. They are drawn far more simply (no
 * muscles, no fur) but grow out of the same machinery, so they are one smooth
 * skinned body rather than a stack of capsules.
 *
 * Axes as for the cat: +X is their left, +Y up, +Z the way they face.
 */

export const HumanRegion = { SKIN: 0, HAIR: 1, TOP: 2, TROUSERS: 3, SLIPPERS: 4, SLEEVE: 5 } as const;
export const HUMAN_REGION_COUNT = 6;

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
  /** The head and neck, which are grown by themselves for the same reason: a face is looked at. */
  readonly headParts: readonly BodyPart[];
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

export function buildHumanAnatomy(look: Look = PLAIN_LOOK): HumanAnatomy {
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
  const headParts: BodyPart[] = [];
  const part = (
    name: string,
    shape: SdfShape,
    options: { bind: string | BindFunction; region: number; k?: number; falloff?: number; strength?: number; subtract?: boolean },
    into = parts,
  ): void => {
    into.push({
      name,
      shape,
      subtract: options.subtract,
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

  const { SKIN, TOP, SLEEVE, TROUSERS, SLIPPERS } = HumanRegion;
  const { girth, broad, belly, bust } = look;
  const wide = (value: number): number => value * girth;
  const thin = look.cloth === "woven" ? 0.0035 : 0.0022;

  // Cloth hangs in folds where it is slack: over the belt, inside the elbow, behind the knee and on the shoe.
  const slack = (y: number, z: number, x: number): number => thin * Math.exp(-(((y - 0.985) / 0.05) ** 2)) * Math.sin(y * 190 + fbm3(x * 9, y * 5, z * 9, 2, 3) * 14);
  const creased = (shape: SdfShape, joint: V3, along: V3, amount: number): SdfShape => new Rippled(shape, amount, (x, y, z) => {
    const t = (x - joint[0]) * along[0] + (y - joint[1]) * along[1] + (z - joint[2]) * along[2];
    return amount * Math.exp(-((t / 0.075) ** 2)) * Math.sin(t * 185 + fbm3(x * 14, y * 14, z * 14, 2, 5) * 11);
  });

  part("hips", new Ellipsoid([0, 0.905, -0.006], [wide(0.16), 0.112, wide(0.118)]), { bind: "pelvis", region: TROUSERS, k: 0.03 });
  const torso = new Loft(
    [
      { at: [0, 0.945, 0], radii: [wide(0.168), wide(0.122)] },
      { at: [0, 1.0, belly * 0.4], radii: [wide(0.162) + belly * 0.3, wide(0.118) + belly * 0.5] },
      { at: [0, 1.1, 0.002 + belly * 0.45], radii: [wide(0.146) + belly * 0.35, wide(0.104) + belly * 0.55] },
      { at: [0, 1.21, 0.006 + belly * 0.1], radii: [wide(0.154), wide(0.108) + belly * 0.1] },
      { at: [0, 1.31, 0.004], radii: [0.166 * (0.6 + 0.4 * girth), 0.102 * (0.6 + 0.4 * girth)] },
      // The yoke: out as far as the joints of the shoulders, and from there
      // one slope up to the neck, the way the muscle from neck to shoulder runs.
      { at: [0, 1.372, 0.002], radii: [0.176, 0.094] },
      { at: [0, 1.398, 0], radii: [0.164, 0.086] },
      { at: [0, 1.416, 0], radii: [0.128, 0.074] },
      { at: [0, 1.434, 0], radii: [0.088, 0.062] },
      ...(look.neck === "roll" ? [{ at: [0, 1.454, 0] as V3, radii: [0.054, 0.052] as const }] : [{ at: [0, 1.443, 0.002] as V3, radii: [0.066, 0.056] as const }]),
    ],
    [1, 0, 0],
    0.6,
  );
  part("torso", new Rippled(torso, 0.005, (x, y, z) => slack(y, z, x)), { bind: trunk, region: TOP, k: 0.012, strength: 1.5 });
  if (bust > 0) for (const sign of [1, -1]) part("bust", new Ellipsoid([sign * 0.062, 1.255, 0.066], [0.062, 0.062, 0.03 + 0.032 * bust]), { bind: "chest", region: TOP, k: 0.045 });
  if (look.neck === "roll") {
    // The collar of a roll-neck is turned down over itself.
    part("collar", new Rippled(new Limb([0, 1.436, 0.001], [0, 1.468, 0.004], [0.061, 0.058], [0.0555, 0.0535], [1, 0, 0], 0.25), 0.002, (_x, y) => 0.0014 * Math.sin(y * 520)), { bind: share("chest", "neck", 0.6), region: TOP, k: 0.006 });
  } else if (look.neck === "crew") {
    part("collar", new Limb([0, 1.434, 0.001], [0, 1.449, 0.003], [0.0695, 0.061], [0.0635, 0.0575], [1, 0, 0], 0.25), { bind: share("chest", "neck", 0.3), region: TOP, k: 0.003 });
  } else {
    // Two points of a collar, either side of the open neck of a shirt.
    for (const sign of [1, -1]) {
      part("collar", new Limb([sign * 0.062, 1.446, -0.012], [sign * 0.036, 1.428, 0.066], [0.0065, 0.019], [0.006, 0.021], [1, 0.5 * sign, 0.4], 1), { bind: share("chest", "neck", 0.3), region: TOP, k: 0.002, strength: 2 });
    }
    part("collarBack", new Limb([-0.05, 1.45, -0.036], [0.05, 1.45, -0.036], [0.016, 0.008], [0.016, 0.008], [0, 1, 0], 1), { bind: share("chest", "neck", 0.3), region: TOP, k: 0.01, strength: 2 });
  }

  for (const s of SIDES) {
    const sign = s === "L" ? 1 : -1;
    const along: V3 = [sign * armDirection[0], armDirection[1], 0];
    const arm = (value: number): number => value * (0.45 * broad + 0.35 * girth + 0.2);
    // The cap of muscle over the joint. It tops out where the slope from the
    // neck arrives and rounds over into the arm: any higher and it sits on
    // the shoulder like a ball with a dip between it and the neck.
    part(`shoulder.${s}`, new Ellipsoid([sign * 0.176, 1.3475, 0], [0.056, 0.044, 0.06 * broad]), {
      bind: share("chest", `upperArm.${s}`, 0.5),
      region: TOP,
      k: 0.036,
    });
    // The arm starts a little way down from the joint, for the same reason: its rounded end is as wide as the arm.
    const armTop = add(shoulder[s], scale(along, 0.034));
    // The sleeve stops short of the wrist, and the hand comes out of the end of it.
    const cuff = add(wrist[s], scale(hand[s].along, -CUFF));
    const point = (distanceAlong: number): V3 => add(shoulder[s], scale(along, distanceAlong));
    if (look.sleeve === "short") {
      const hem = point(0.155);
      part(`upperArm.${s}`, new Limb(armTop, hem, arm(0.052), arm(0.056), [0, 0, 1], 0.3), { bind: `upperArm.${s}`, region: SLEEVE, k: 0.016 });
      part(`bareArm.${s}`, new Limb(point(0.13), elbow[s], arm(0.043), arm(0.036), [0, 0, 1]), { bind: `upperArm.${s}`, region: SKIN, k: 0.003 });
    } else {
      part(`upperArm.${s}`, creased(new Limb(armTop, elbow[s], [arm(0.047), arm(0.052)], arm(0.046), [0, 0, 1]), elbow[s], along, thin), { bind: `upperArm.${s}`, region: SLEEVE, k: 0.026 });
    }
    if (look.sleeve === "long") {
      part(`forearm.${s}`, creased(new Limb(elbow[s], cuff, arm(0.047), 0.038, [0, 0, 1]), elbow[s], along, thin), { bind: `forearm.${s}`, region: SLEEVE, k: 0.012 });
    } else {
      if (look.sleeve === "rolled") {
        part(`forearm.${s}`, new Limb(elbow[s], point(UPPER_ARM + 0.055), arm(0.047), arm(0.047), [0, 0, 1], 0.4), { bind: `forearm.${s}`, region: SLEEVE, k: 0.012 });
        part(`turnUp.${s}`, new Limb(point(UPPER_ARM + 0.045), point(UPPER_ARM + 0.078), arm(0.052), arm(0.051), [0, 0, 1], 0.22), { bind: `forearm.${s}`, region: SLEEVE, k: 0.003 });
      }
      // A bare forearm: thickest a third of the way down, and wider than it is deep at the wrist.
      part(`bareForearm.${s}`, new Limb(elbow[s], add(wrist[s], scale(along, 0.004)), arm(0.036), [0.0275, 0.0205], [0, 0, 1]), { bind: `forearm.${s}`, region: SKIN, k: 0.004, strength: 0.8 });
      part(`muscle.${s}`, new Ellipsoid(point(UPPER_ARM + 0.07), [arm(0.034), 0.07, arm(0.041)], undefined, along), { bind: `forearm.${s}`, region: SKIN, k: 0.02, strength: 0.8 });
    }

    const ankleTop = add(ankle[s], [0, 0.012, 0]);
    const bare = look.legs === "skirt" || look.legs === "shorts";
    if (look.legs === "skirt") {
      part(`thigh.${s}`, new Limb(hip[s], knee[s], [wide(0.08), wide(0.086)], [0.052, 0.055]), { bind: `thigh.${s}`, region: TROUSERS, k: 0.02 });
    } else {
      part(`thigh.${s}`, creased(new Limb(hip[s], knee[s], [0.084 * (0.4 + 0.6 * girth), THIGH_FRONT[0] * (0.4 + 0.6 * girth)], [0.06, THIGH_FRONT[1]]), knee[s], [0, -1, 0], thin), { bind: `thigh.${s}`, region: TROUSERS, k: 0.02 });
    }
    if (bare) {
      // A calf, and an ankle to it.
      part(`shin.${s}`, new Limb(knee[s], ankleTop, [0.046, 0.049], [0.029, 0.034]), { bind: `shin.${s}`, region: SKIN, k: 0.012 });
      part(`calf.${s}`, new Ellipsoid(add(knee[s], [0, -0.115, -0.018]), [0.043, 0.1, 0.046]), { bind: `shin.${s}`, region: SKIN, k: 0.02 });
    } else {
      const hem = add(ankle[s], [0, look.shoes === "boots" ? 0.09 : 0.012, 0]);
      const leg = new Limb(knee[s], hem, [0.057, 0.062], look.shoes === "boots" ? [0.05, 0.053] : [0.045, 0.049], [1, 0, 0], 0.5);
      part(`shin.${s}`, creased(creased(leg, knee[s], [0, -1, 0], thin), add(hem, [0, 0.05, 0]), [0, -1, 0], thin * 1.2), { bind: `shin.${s}`, region: TROUSERS, k: 0.014 });
    }
    const foot = { bind: `foot.${s}`, region: SLIPPERS, k: 0.012, falloff: 0.02 };
    const fx = sign * 0.1;
    if (look.shoes === "slippers") {
      part(`foot.${s}`, new Ellipsoid([fx, 0.038, 0.052], [0.05, 0.038, 0.12]), foot);
    } else {
      // An upper over the foot, a toe, and a sole and a heel that it all stands on.
      const chunky = look.shoes === "shoes" ? 0 : 0.004;
      part(`foot.${s}`, new Limb([fx, 0.052, -0.01], [fx, 0.036, 0.105], [0.039 + chunky, 0.04], [0.041 + chunky, 0.026 + chunky], [1, 0, 0], 1), foot);
      part(`toe.${s}`, new Ellipsoid([fx, 0.036, 0.122], [0.042 + chunky, 0.025 + chunky, 0.045]), { ...foot, k: 0.02 });
      part(`sole.${s}`, new Limb([fx, 0.0105, -0.028], [fx, 0.0105, 0.128], [0.043 + chunky, 0.0105 + chunky * 0.4], [0.046 + chunky, 0.0105 + chunky * 0.4], [1, 0, 0], 3), { ...foot, k: 0.002 });
      if (look.shoes === "boots") part(`shaft.${s}`, new Limb([fx, 0.06, -0.004], [fx, 0.19, -0.004], [0.043, 0.048], [0.052, 0.055], [1, 0, 0], 0.35), { ...foot, bind: share(`foot.${s}`, `shin.${s}`, 0.6), k: 0.014 });
      else part(`tongue.${s}`, new Ellipsoid([fx, 0.075, 0.018], [0.031, 0.03, 0.042]), { ...foot, k: 0.012 });
    }
  }

  buildHead(look, (name, shape, options) => part(name, shape, options, headParts));

  return {
    bones: sk.bones,
    muscles: [],
    softMasses: [],
    parts,
    handParts,
    headParts,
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

type AddPart = (name: string, shape: SdfShape, options: { bind: string; region: number; k?: number; falloff?: number; strength?: number; subtract?: boolean }) => void;

/** The head on its neck: a skull with a face modelled on the front of it, and hair. */
function buildHead(look: Look, part: AddPart): void {
  const { SKIN, HAIR } = HumanRegion;
  const { jaw, nose, age } = look;
  const skin = { bind: "head", region: SKIN };
  part("neck", new Limb([0, 1.4, -0.004], [0, 1.5, 0.004], [0.05 * (0.5 + 0.5 * jaw), 0.049], 0.046), { bind: "neck", region: SKIN, k: 0 });
  part("skull", new Ellipsoid([0, 1.582, 0.01], [0.092, 0.116, 0.104]), { ...skin, k: 0.012 });
  part("face", new Ellipsoid([0, 1.548, 0.048], [0.069, 0.068, 0.061]), { ...skin, k: 0.03 });
  part("jaw", new Ellipsoid([0, 1.508, 0.042], [0.053 + 0.012 * (jaw - 0.8), 0.036, 0.055]), { ...skin, k: 0.028 });
  part("chin", new Ellipsoid([0, 1.4885, 0.082], [0.022 + 0.01 * (jaw - 0.8), 0.0155, 0.017]), { ...skin, k: 0.022 });
  part("brow", new Limb([-0.042, 1.609, 0.09], [0.042, 1.609, 0.09], 0.0105 * (0.6 + 0.4 * jaw), 0.0105 * (0.6 + 0.4 * jaw)), { ...skin, k: 0.024 });
  for (const sign of [1, -1]) {
    part("cheek", new Ellipsoid([sign * 0.043, 1.549 - 0.006 * age, 0.081], [0.023, 0.02, 0.021]), { ...skin, k: 0.022 });
    // Somebody of seventy has a fold beside the mouth and a bag under the eye.
    if (age > 0.4) part("jowl", new Ellipsoid([sign * 0.041, 1.512, 0.066], [0.018, 0.02, 0.022]), { ...skin, k: 0.016 });
    part("socket", new Ellipsoid([sign * 0.035, 1.587, 0.122], [0.0215, 0.0135, 0.0165]), { ...skin, subtract: true, k: 0.013 });
    part("ear", new Ellipsoid([sign * 0.0945, 1.566, 0.004], [0.0095, 0.031, 0.0185]), { ...skin, k: 0.006 });
    part("earBowl", new Ellipsoid([sign * 0.105, 1.57, 0.0075], [0.0075, 0.0185, 0.0095]), { ...skin, subtract: true, k: 0.004 });
    part("nostril", new Ellipsoid([sign * 0.0098 * nose, 1.5515, 0.119], [0.0066 * nose, 0.006 * nose, 0.0082 * nose]), { ...skin, k: 0.006 });
  }
  part("bridge", new Limb([0, 1.595, 0.103], [0, 1.557, 0.1235 + 0.004 * nose], 0.0062, 0.0082 * nose), { ...skin, k: 0.013 });
  part("nose", new Ellipsoid([0, 1.5555, 0.124 + 0.0045 * nose], [0.0098 * nose, 0.009 * nose, 0.0098 * nose]), { ...skin, k: 0.008 });
  part("muzzle", new Ellipsoid([0, 1.523, 0.093], [0.029, 0.02, 0.0165]), { ...skin, k: 0.016 });
  part("philtrum", new Ellipsoid([0, 1.5385, 0.1155], [0.0022, 0.0075, 0.003]), { ...skin, subtract: true, k: 0.004 });

  const hair = { bind: "head", region: HAIR, falloff: 0.012, strength: 2.4 };
  // Combed into locks, that run back and down from the brow; or teased out into curls.
  const locks = (shape: SdfShape, deep = 0.0028, many = 26): SdfShape => new Rippled(shape, deep, (x, y, z) => {
    const round = Math.atan2(x, 0.02 - z);
    return deep * Math.sin(round * many + fbm3(x * 16, y * 11, z * 16, 2, 9) * 9);
  });
  const curled = (shape: SdfShape, deep: number, size: number): SdfShape => new Rippled(shape, deep, (x, y, z) => deep * 2 * (fbm3(x / size, y / size, z / size, 2, 4) - 0.42));
  // Hair begins at a line: high over the forehead, higher at the temples the older they are, and down in front of the ear.
  const cap = (grow: number, fringe = false): SdfShape => {
    const whole = new Ellipsoid([0, 1.6215 + grow * 0.4, -0.017], [0.1 + grow, 0.0935 + grow, 0.109 + grow]);
    if (fringe) return whole;
    return new Rippled(whole, 0, (x, y, z) => {
      const out = Math.abs(x) / 0.085;
      const line = 1.6555 + 0.012 * age * Math.sin(Math.min(1, out) * Math.PI) - 0.06 * out ** 4;
      return -0.03 * smoothstep(line + 0.0045, line - 0.0045, y) * smoothstep(0.022, 0.034, z);
    });
  };
  switch (look.hair) {
    case "bun":
      part("hair", locks(cap(0.004)), { ...hair, k: 0.004 });
      part("bun", locks(new Ellipsoid([0, 1.716, -0.062], [0.045, 0.039, 0.045]), 0.0032, 15), { ...hair, k: 0.008 });
      part("bobble", new Ellipsoid([0, 1.693, -0.048], [0.034, 0.012, 0.034]), { ...hair, k: 0.004 });
      break;
    case "crop":
      part("hair", curled(cap(-0.0015), 0.0028, 0.012), { ...hair, k: 0.004 });
      break;
    case "parting":
      part("hair", locks(cap(0.002), 0.0026, 30), { ...hair, k: 0.004 });
      part("sweep", locks(new Limb([-0.045, 1.672, 0.066], [0.056, 1.664, 0.062], [0.021, 0.024], [0.016, 0.02], [0, 1, 0]), 0.002, 40), { ...hair, k: 0.014 });
      break;
    case "quiff":
      part("hair", curled(cap(-0.001), 0.0026, 0.012), { ...hair, k: 0.004 });
      part("quiff", locks(new Limb([-0.035, 1.692, 0.062], [0.035, 1.692, 0.062], [0.03, 0.03], [0.026, 0.03], [0, 1, 0]), 0.004, 22), { ...hair, k: 0.016 });
      break;
    case "bald":
      // What is left of it, round the back from ear to ear.
      for (const sign of [1, -1]) part("corner", curled(new Ellipsoid([sign * 0.056, 1.574, -0.066], [0.019, 0.026, 0.018]), 0.0024, 0.011), { ...hair, k: 0.01 });
      for (const sign of [1, -1]) part("fringe", curled(new Limb([sign * 0.089, 1.592, -0.018], [0, 1.565, -0.094], [0.026, 0.0085], [0.03, 0.012], [0, 1, 0]), 0.0024, 0.011), { ...hair, k: 0.005 });
      break;
    case "bob":
      part("hair", locks(cap(0.008, true), 0.003, 28), { ...hair, k: 0.004 });
      for (const sign of [1, -1]) part("side", locks(new Limb([sign * 0.09, 1.61, -0.008], [sign * 0.083, 1.505, 0.004], [0.022, 0.052], [0.02, 0.048], [1, 0, 0]), 0.003, 28), { ...hair, k: 0.018 });
      part("back", locks(new Limb([0, 1.61, -0.075], [0, 1.505, -0.062], [0.088, 0.042], [0.082, 0.032], [1, 0, 0]), 0.003, 28), { ...hair, k: 0.03 });
      break;
    case "long":
      part("hair", locks(cap(0.006), 0.003, 30), { ...hair, k: 0.004 });
      for (const sign of [1, -1]) part("side", locks(new Limb([sign * 0.088, 1.61, -0.03], [sign * 0.084, 1.45, -0.034], [0.021, 0.056], [0.019, 0.054], [1, 0, 0]), 0.003, 30), { ...hair, k: 0.016 });
      part("back", locks(new Limb([0, 1.61, -0.075], [0, 1.4, -0.095], [0.09, 0.04], [0.084, 0.022], [1, 0, 0]), 0.0035, 30), { ...hair, k: 0.03 });
      break;
    case "tail":
      part("hair", locks(cap(0.002)), { ...hair, k: 0.004 });
      part("bobble", new Ellipsoid([0, 1.655, -0.128], [0.018, 0.018, 0.012]), { ...hair, k: 0.006 });
      part("tail", locks(new Limb([0, 1.655, -0.135], [0, 1.5, -0.165], [0.026, 0.026], [0.016, 0.014]), 0.003, 12), { ...hair, k: 0.012 });
      break;
    case "curls":
      part("hair", look.hat ? curled(cap(0.003), 0.007, 0.018) : curled(cap(0.02), 0.011, 0.021), { ...hair, k: 0.006 });
      break;
  }
  if (look.beard === "full") {
    const beard = { ...hair, k: 0.006 };
    part("beard", curled(new Ellipsoid([0, 1.4945, 0.062], [0.057 + 0.01 * (jaw - 0.8), 0.036, 0.0505]), 0.004, 0.011), beard);
    for (const sign of [1, -1]) {
      part("whiskers", curled(new Limb([sign * 0.079, 1.56, 0.022], [sign * 0.052, 1.505, 0.058], [0.011, 0.016], [0.015, 0.018]), 0.003, 0.011), beard);
      part("moustache", curled(new Limb([0, 1.541, 0.112], [sign * 0.03, 1.528, 0.1], [0.0055, 0.006], [0.005, 0.006]), 0.0015, 0.009), beard);
    }
  } else if (look.beard === "moustache") {
    for (const sign of [1, -1]) part("moustache", curled(new Limb([0, 1.5405, 0.1165], [sign * 0.034, 1.53, 0.1], [0.0075, 0.0085], [0.004, 0.005]), 0.0016, 0.009), { ...hair, k: 0.003 });
  }
}
