import type { BindFunction, BodyPart, BoneWeight } from "../creature/body-builder";
import type { SkeletonBuilder } from "../creature/definition";
import { Ellipsoid, Limb, Loft, type SdfShape, type V3 } from "../creature/sdf";

/**
 * A hand: the joints of it, the flesh on them, and the shapes it can be
 * folded into.
 *
 * It is modelled open, with the fingers fanned out and the thumb held away to
 * the side, for the same reason the arms are modelled away from the body: so
 * that the things grow as separate surfaces. Nobody holds a hand like that.
 * The rig closes it up again, and how far it was opened is written down here
 * so that it can.
 *
 * Everything is placed in the hand's own terms: so far along it from the
 * wrist towards the fingertips, so far across it towards the thumb, so far
 * through it towards the palm. A left hand and a right are the same numbers
 * in two frames.
 */

export const FINGERS = ["index", "middle", "ring", "little"] as const;
export type Finger = (typeof FINGERS)[number];
export const DIGITS = ["thumb", ...FINGERS] as const;
export type Digit = (typeof DIGITS)[number];

/** What the rig needs to know about one finger, or the thumb. All of it is in the rest pose. */
export interface DigitMarks {
  /** Its three bones, from the hand outwards. */
  readonly bones: readonly [string, string, string];
  /** Where its three joints are, and the middle of the ball its tip ends in. */
  readonly joints: readonly [V3, V3, V3];
  readonly tip: V3;
  /** How far the skin of the tip is from the middle of it, metres. */
  readonly pad: number;
  /** The way it points. */
  readonly along: V3;
  /** A turn about this folds it towards the palm. Unit length. */
  readonly fold: V3;
  /**
   * A turn of its first joint about this carries a finger across the hand
   * towards the thumb, and the thumb in against the side of the hand.
   */
  readonly fan: V3;
  /**
   * How far it was modelled turned about `fan` from where it lies when the
   * hand is closed up: fingers side by side, thumb in. Radians, and for the
   * fingers on the far side of the hand from the thumb less than nothing.
   */
  readonly splay: number;
}

export interface HandMarks {
  readonly wrist: V3;
  /** The middle of the palm, half way through the hand. */
  readonly palm: V3;
  /** How far the skin of the palm is from there, metres. */
  readonly depth: number;
  /** The way the fingers point, the way the palm faces and the way across to the thumb. Unit length, square to one another. */
  readonly along: V3;
  readonly facing: V3;
  readonly thumbward: V3;
  readonly digits: Readonly<Record<Digit, DigitMarks>>;
  /** A turn of the thumb's first joint about this swings it round in front of the palm. */
  readonly oppose: V3;
}

/**
 * A shape for a hand to be in. Angles are radians.
 */
export interface HandShape {
  /** How far each finger is folded down at its knuckle: index, middle, ring, little. Less than nothing bends it back. */
  readonly knuckle: readonly [number, number, number, number];
  /** How far each is curled up beyond that, at its middle joint. The end joint follows it. */
  readonly curl: readonly [number, number, number, number];
  /** How far apart the fingers are held: 0 side by side, 1 fanned out as far as they were modelled. */
  readonly spread: number;
  /** The thumb: 0 in against the side of the hand, 1 held out away from it. */
  readonly thumbOut: number;
  /** How far it is swung round in front of the palm. */
  readonly thumbAcross: number;
  /** How far it is bent at its two joints. */
  readonly thumbCurl: number;
}

/** A hand shape that can be changed: the one a hand is in now, on its way to the one it has been asked for. */
export class Fingers implements HandShape {
  readonly knuckle: [number, number, number, number] = [0, 0, 0, 0];
  readonly curl: [number, number, number, number] = [0, 0, 0, 0];
  spread = 0;
  thumbOut = 0;
  thumbAcross = 0;
  thumbCurl = 0;

  constructor(shape?: HandShape) {
    if (shape) this.copy(shape);
  }

  copy(shape: HandShape): this {
    for (let finger = 0; finger < 4; finger += 1) {
      this.knuckle[finger] = shape.knuckle[finger] as number;
      this.curl[finger] = shape.curl[finger] as number;
    }
    this.spread = shape.spread;
    this.thumbOut = shape.thumbOut;
    this.thumbAcross = shape.thumbAcross;
    this.thumbCurl = shape.thumbCurl;
    return this;
  }

  /** Moves this shape a fraction `t` of the way to another. */
  blend(shape: HandShape, t: number): this {
    if (t <= 0) return this;
    if (t >= 1) return this.copy(shape);
    for (let finger = 0; finger < 4; finger += 1) {
      this.knuckle[finger] = (this.knuckle[finger] as number) + ((shape.knuckle[finger] as number) - (this.knuckle[finger] as number)) * t;
      this.curl[finger] = (this.curl[finger] as number) + ((shape.curl[finger] as number) - (this.curl[finger] as number)) * t;
    }
    this.spread += (shape.spread - this.spread) * t;
    this.thumbOut += (shape.thumbOut - this.thumbOut) * t;
    this.thumbAcross += (shape.thumbAcross - this.thumbAcross) * t;
    this.thumbCurl += (shape.thumbCurl - this.thumbCurl) * t;
    return this;
  }
}

type Four = readonly [number, number, number, number];
const four = (value: number | Four): Four => (typeof value === "number" ? [value, value, value, value] : value);
const shape = (knuckle: number | Four, curl: number | Four, spread: number, thumbOut: number, thumbAcross: number, thumbCurl: number): HandShape => ({
  knuckle: four(knuckle),
  curl: four(curl),
  spread,
  thumbOut,
  thumbAcross,
  thumbCurl,
});

/**
 * The shapes a hand is asked for by name. A hand left to itself is never
 * flat: the fingers curl, and the further from the thumb the more.
 */
export const HAND_SHAPES = {
  /** As it was grown, with nothing folded: for looking at in the lab. */
  modelled: shape(0, 0, 1, 1, 0, 0),
  /** Hanging, or lying in a lap. */
  relaxed: shape([0.3, 0.38, 0.46, 0.54], [0.48, 0.58, 0.66, 0.74], 0.3, 0.35, 0.4, 0.3),
  /** Laid flat on something. */
  flat: shape([0.05, 0.04, 0.05, 0.07], [0.07, 0.06, 0.07, 0.09], 0.2, 0.45, 0.1, 0.1),
  /** Laid over something round: a cat's back. */
  cupped: shape([0.3, 0.34, 0.36, 0.38], [0.36, 0.4, 0.42, 0.46], 0.35, 0.75, 0.3, 0.2),
  /** Every finger as far from every other as it will go: alarm. */
  splayed: shape([-0.14, -0.16, -0.14, -0.1], [0.1, 0.08, 0.1, 0.14], 1, 1, 0, -0.1),
  /** Shut. */
  fist: shape([1.38, 1.42, 1.44, 1.46], [1.72, 1.74, 1.74, 1.72], 0, 0.3, 0.95, 0.7),
  /** Shut but for one finger. */
  point: shape([0.04, 1.42, 1.46, 1.48], [0.05, 1.72, 1.74, 1.72], 0, 0.25, 1.05, 0.85),
  /** Round a thing as thick as a finger, with the thumb along the top of it: a pointer, a pen. */
  pen: shape([1.05, 1.2, 1.3, 1.38], [1.45, 1.6, 1.68, 1.7], 0, 0.3, 0.75, 0.5),
  /** Round a thing as thick as a mug. */
  grip: shape([0.62, 0.66, 0.7, 0.74], [0.82, 0.86, 0.9, 0.92], 0.15, 0.8, 0.85, 0.3),
  /** Under a thing that is flat, with the thumb over the edge of it. */
  hold: shape([0.3, 0.34, 0.38, 0.42], [0.4, 0.44, 0.48, 0.52], 0.25, 0.6, 0.7, 0.2),
  /** Behind a book held open: fingers flat up the back of it, and the thumb round the edge onto the page. */
  book: shape([-0.1, -0.1, -0.1, -0.08], [0.06, 0.05, 0.06, 0.1], 0.15, 0.7, 1.1, 0.35),
  /** Over a keyboard: every finger bent enough to come down on its tip. */
  keys: shape([0.38, 0.42, 0.42, 0.36], [0.72, 0.78, 0.76, 0.68], 0.55, 0.6, 0.3, 0.2),
  /** On a hip: fingers round the front of it and the thumb behind. */
  hip: shape([0.36, 0.4, 0.44, 0.5], [0.4, 0.46, 0.5, 0.56], 0.4, 1, 0.15, 0.1),
  /** Open to take hold of something. */
  open: shape([0.16, 0.18, 0.2, 0.24], [0.3, 0.32, 0.34, 0.38], 0.7, 0.9, 0.5, 0.1),
} as const satisfies Record<string, HandShape>;

export type HandShapeName = keyof typeof HAND_SHAPES;

/** How far the end joint of a finger bends for what the middle one does: the two share a tendon. */
export const END_JOINT = 0.68;
/** How the thumb's bend is shared between its two joints. */
export const THUMB_JOINTS = [0.55, 1] as const;

interface FingerSpec {
  /** Where the knuckle is: along the hand from the wrist, and across it towards the thumb, metres. */
  readonly knuckle: readonly [number, number];
  /** How long each of its three bones is, the last of them to the middle of the ball its tip ends in. */
  readonly lengths: readonly [number, number, number];
  /** How thick it is at the knuckle, at the two joints after it and at the tip: radii. */
  readonly radii: readonly [number, number, number, number];
  /** How far it is modelled fanned out towards the thumb, radians. */
  readonly splay: number;
}

const FINGER_SPECS: Readonly<Record<Finger, FingerSpec>> = {
  index: { knuckle: [0.086, 0.0285], lengths: [0.038, 0.023, 0.015], radii: [0.0096, 0.0089, 0.0081, 0.0073], splay: 0.28 },
  middle: { knuckle: [0.09, 0.009], lengths: [0.042, 0.026, 0.016], radii: [0.0098, 0.0091, 0.0083, 0.0075], splay: 0.09 },
  ring: { knuckle: [0.085, -0.0105], lengths: [0.039, 0.024, 0.015], radii: [0.0094, 0.0087, 0.0079, 0.0071], splay: -0.1 },
  little: { knuckle: [0.077, -0.029], lengths: [0.03, 0.018, 0.013], radii: [0.0084, 0.0077, 0.007, 0.0063], splay: -0.3 },
};

/**
 * The thumb. It starts at the heel of the hand, and is modelled held out to
 * the side and a little in front of the palm. Its pad does not face the way
 * the palm does but round towards the fingers, which is what lets it meet
 * them.
 */
const THUMB = {
  /** Its first joint: along the hand, across it, and through it towards the palm. */
  base: [0.014, 0.02, 0.004],
  lengths: [0.04, 0.03, 0.019],
  radii: [0.0125, 0.0105, 0.0092, 0.008],
  /** How far out to the side it is modelled, and how far in front of the palm, radians. */
  out: 0.73,
  forward: 0.21,
  /** How far it can be brought back in against the hand from there. */
  tuck: 0.36,
  /** How far round towards the fingers its pad faces. */
  turned: 0.7,
} as const;

/** How far each bone of a finger is blended into what is already there, metres: the first into the palm, the others into the bone before. */
const FINGER_BLEND = [0.006, 0.0016, 0.001] as const;

/** How far the fingers lie behind the middle of the palm: a palm is fleshier in front than a hand is behind. */
const FINGERS_BACK = 0.0015;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mix = (a: V3, sa: number, b: V3, sb: number, c: V3 = [0, 0, 0], sc = 0): V3 => [
  a[0] * sa + b[0] * sb + c[0] * sc,
  a[1] * sa + b[1] * sb + c[1] * sc,
  a[2] * sa + b[2] * sb + c[2] * sc,
];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};

export interface HandFrame {
  /** What the hand's bones and parts are called after: "L" or "R". */
  readonly suffix: string;
  /** The bone the hand itself is, which the digits hang from. */
  readonly bone: string;
  readonly wrist: V3;
  /** Unit length and square to one another: the way the fingers point, the way the palm faces, the way across to the thumb. */
  readonly along: V3;
  readonly facing: V3;
  readonly thumbward: V3;
  /** The coat region skin belongs to. */
  readonly region: number;
}

/**
 * Adds a hand's bones to a skeleton, and returns the flesh to grow on them
 * and what the rig needs to know to fold it.
 */
export function buildHand(sk: SkeletonBuilder, frame: HandFrame): { parts: BodyPart[]; marks: HandMarks } {
  const { suffix, wrist, along: d, facing: n, thumbward: t, region } = frame;
  /** A point of the hand: so far along it, across it and through it. */
  const at = (a: number, s: number, p: number): V3 => add(wrist, mix(d, a, t, s, n, p));

  const hand = sk.index(frame.bone);
  const parts: BodyPart[] = [];
  const part = (name: string, shape: SdfShape, bind: number | BindFunction, k: number, falloff: number): void => {
    parts.push({ name: `${name}.${suffix}`, shape, k, bind, falloff, region, fur: 0 });
  };
  const share = (a: number, b: number, weight: number): BindFunction => (_x, _y, _z, out) => {
    (out[0] as BoneWeight).bone = a;
    (out[0] as BoneWeight).weight = 1 - weight;
    (out[1] as BoneWeight).bone = b;
    (out[1] as BoneWeight).weight = weight;
    return 2;
  };

  // ---- the palm ---------------------------------------------------------------------------
  // Narrow and deep at the wrist, wide and thin at the knuckles. It starts a little way
  // up inside the cuff, so that a bent wrist does not show where it ends.
  part(
    "palm",
    new Loft(
      [
        { at: at(0.002, 0, 0), radii: [0.025, 0.014] },
        { at: at(0.022, 0, 0.0005), radii: [0.0315, 0.015] },
        { at: at(0.05, 0, 0.0005), radii: [0.0378, 0.014] },
        { at: at(0.078, 0, 0), radii: [0.0376, 0.0118] },
      ],
      t,
      0.7,
    ),
    hand,
    0.006,
    0.012,
  );
  // The heel of the hand, on the side away from the thumb.
  part("heel", new Ellipsoid(at(0.03, -0.021, 0.006), [0.011, 0.0105, 0.025], [t, n, d]), hand, 0.008, 0.01);

  // ---- the thumb --------------------------------------------------------------------------
  const flat = mix(d, Math.cos(THUMB.out), t, Math.sin(THUMB.out));
  const thumbAlong = unit(mix(flat, Math.cos(THUMB.forward), n, Math.sin(THUMB.forward)));
  // In the plane of the palm, square to the thumb and towards the fingers.
  const inward = mix(d, Math.sin(THUMB.out), t, -Math.cos(THUMB.out));
  const leaning = mix(n, Math.cos(THUMB.turned), inward, Math.sin(THUMB.turned));
  const thumbPad = unit(mix(leaning, 1, thumbAlong, -dot(leaning, thumbAlong)));
  const thumbJoints: V3[] = [at(THUMB.base[0], THUMB.base[1], THUMB.base[2])];
  for (const length of THUMB.lengths) thumbJoints.push(add(thumbJoints[thumbJoints.length - 1] as V3, mix(thumbAlong, length, d, 0)));
  const thumbBones = [1, 2, 3].map((n1) => `thumb${n1}.${suffix}`) as [string, string, string];
  thumbBones.forEach((name, index) => sk.bone(name, index === 0 ? frame.bone : (thumbBones[index - 1] as string), thumbJoints[index] as V3));
  const thumbIndex = thumbBones.map((name) => sk.index(name));
  // The ball of the thumb belongs half to the hand and half to the thumb: it is what moves when the thumb comes across.
  part("ball", new Ellipsoid(at(0.031, 0.02, 0.0075), [0.014, 0.0105, 0.022], [unit(cross(n, thumbAlong)), n, unit(mix(flat, 1, d, 0))]), share(hand, thumbIndex[0] as number, 0.5), 0.008, 0.01);
  for (let bone = 0; bone < 3; bone += 1) {
    part(
      `thumb${bone + 1}`,
      new Limb(thumbJoints[bone] as V3, thumbJoints[bone + 1] as V3, THUMB.radii[bone] as number, THUMB.radii[bone + 1] as number),
      thumbIndex[bone] as number,
      bone === 0 ? 0.008 : (FINGER_BLEND[bone] as number),
      bone === 0 ? 0.008 : 0.005,
    );
  }

  const digits = {} as Record<Digit, DigitMarks>;
  digits.thumb = {
    bones: thumbBones,
    joints: [thumbJoints[0] as V3, thumbJoints[1] as V3, thumbJoints[2] as V3],
    tip: thumbJoints[3] as V3,
    pad: THUMB.radii[3],
    along: thumbAlong,
    fold: unit(cross(thumbAlong, thumbPad)),
    fan: unit(cross(flat, d)),
    splay: THUMB.tuck,
  };

  // ---- the fingers ------------------------------------------------------------------------
  for (const finger of FINGERS) {
    const spec = FINGER_SPECS[finger];
    const pointing = unit(mix(d, Math.cos(spec.splay), t, Math.sin(spec.splay)));
    const joints: V3[] = [at(spec.knuckle[0], spec.knuckle[1], -FINGERS_BACK)];
    for (const length of spec.lengths) joints.push(add(joints[joints.length - 1] as V3, mix(pointing, length, d, 0)));
    const bones = [1, 2, 3].map((n1) => `${finger}${n1}.${suffix}`) as [string, string, string];
    bones.forEach((name, index) => sk.bone(name, index === 0 ? frame.bone : (bones[index - 1] as string), joints[index] as V3));
    for (let bone = 0; bone < 3; bone += 1) {
      part(
        `${finger}${bone + 1}`,
        new Limb(joints[bone] as V3, joints[bone + 1] as V3, spec.radii[bone] as number, spec.radii[bone + 1] as number),
        sk.index(bones[bone] as string),
        // Blending two things that already meet swells the join. At a knuckle that is wanted; further down a finger, less and less.
        FINGER_BLEND[bone] as number,
        bone === 0 ? 0.006 : 0.005,
      );
    }
    digits[finger] = {
      bones,
      joints: [joints[0] as V3, joints[1] as V3, joints[2] as V3],
      tip: joints[3] as V3,
      pad: spec.radii[3],
      along: pointing,
      fold: unit(cross(pointing, n)),
      fan: unit(cross(pointing, t)),
      splay: spec.splay,
    };
  }

  return {
    parts,
    marks: {
      wrist,
      palm: at(0.05, 0, 0),
      depth: 0.0145,
      along: d,
      facing: n,
      thumbward: t,
      digits,
      oppose: unit(cross(t, n)),
    },
  };
}
