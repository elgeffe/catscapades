import type { V3 } from "../creature/sdf";

/**
 * What it takes to describe an animal on four legs: where its joints are,
 * how thick it is along its length, and what its coat looks like. One of
 * these is a page of measurements and nothing else. `body.ts` puts the flesh
 * on, `beast-rig.ts` moves it, and neither knows a fox from a goat.
 *
 * Lengths are metres. The animal stands on y = 0 and looks along +z, and
 * only its left half is written down (x to the left, and more than nought).
 */

/** A cross-section on the middle line: height, distance forward, half-width, half-height. */
export type Station = readonly [y: number, z: number, wide: number, high: number];

/** A joint seen from the side: height, and distance forward. */
export type Joint = readonly [y: number, z: number];

export interface LegPlan {
  /** How far out from the middle the top of the leg is, and the foot. */
  readonly x: number;
  readonly out?: number;
  /**
   * Shoulder, elbow, wrist, knuckles; or hip, knee, hock, knuckles. The last
   * is where the leg meets the foot.
   */
  readonly joints: readonly [Joint, Joint, Joint, Joint];
  /** How thick the leg is at each of them. */
  readonly thick: readonly [number, number, number, number];
  readonly foot: "paw" | "hoof" | "flat";
  /** Half-width, half-height and half-length of the foot. */
  readonly size: V3;
}

export interface EarPlan {
  readonly at: V3;
  /** Which way it stands from its root, and which way the bowl of it faces. */
  readonly up: V3;
  readonly facing: V3;
  readonly length: number;
  readonly width: number;
  /** 0 comes to a point, 1 is round. */
  readonly round: number;
  /** How far the end of it hangs over, radians: 0 stands up, 2 and more hangs down. */
  readonly fold?: number;
  readonly inside: number;
  readonly outside: number;
  readonly tip?: number;
  readonly fur?: number;
}

export interface EyePlan {
  readonly at: V3;
  readonly look: V3;
  readonly size: number;
  readonly iris: number;
  readonly pupil: "round" | "slit" | "bar";
  /** The rim of the lids. */
  readonly rim?: number;
  /** How much of the eye the upper lid covers when it is open, 0..1. */
  readonly lid?: number;
}

/** What part of the animal a bit of skin belongs to. */
export const Hide = {
  Trunk: 0,
  Neck: 1,
  Skull: 2,
  Muzzle: 3,
  Jaw: 4,
  Tail: 5,
  Haunch: 6,
  Leg: 7,
  Foot: 8,
  Beard: 9,
} as const;
export const HIDE_COUNT = 10;

/** What a coat is asked about one spot on the animal as it stands, and what it answers. */
export interface CoatSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Which way the skin faces: 1 is straight up. */
  readonly up: number;
  /** And how much it faces the way the animal is looking. */
  readonly ahead: number;
  /** Share of the spot each part of the animal has; adds up to one. */
  readonly parts: Float32Array;
  /** 0 at the root of the tail, 1 at the end of it. */
  readonly tail: number;
}

export interface Dab {
  /** Linear colour. */
  r: number;
  g: number;
  b: number;
  /** Multiplier on how long the hair is. */
  hair: number;
}

export type Coat = (spot: CoatSpot, dab: Dab) => void;

export interface BeastPlan {
  readonly name: string;
  /** Size of the sample the skin is grown from: the body's, and the head's, which is finer. */
  readonly cell: number;
  readonly headCell: number;
  /** Layers of fur on the best setting. 0 is bare skin. */
  readonly shells: number;
  /** Hair length over each part, metres. */
  readonly hair: { readonly body: number; readonly neck: number; readonly face: number; readonly leg: number; readonly tail: number; readonly beard?: number; readonly ruff?: number };
  /** 0 the coat stands on end, 1 it lies flat. */
  readonly lean?: number;
  /** How coarse the hair is: 1 is a cat's. */
  readonly strand?: number;
  /** How shiny the skin or coat is: 1 is not at all. */
  readonly rough?: number;
  /** From the rump forward to the front of the chest. */
  readonly trunk: readonly Station[];
  /** From inside the chest up to the back of the skull. */
  readonly neck: readonly Station[];
  readonly skull: { readonly at: Joint; readonly size: V3 };
  /** Upper jaw, from inside the skull out to the nose. */
  readonly muzzle: readonly Station[];
  readonly jaw: readonly Station[];
  readonly cheek?: { readonly at: V3; readonly size: V3 };
  readonly beard?: readonly Station[];
  readonly eye: EyePlan;
  readonly nose?: { readonly at: Joint; readonly size: number; readonly colour: number };
  readonly ear?: EarPlan;
  /** From the root to the tip. */
  readonly tail: readonly Station[];
  readonly front: LegPlan;
  readonly hind: LegPlan;
  readonly coat: Coat;
  readonly horns?: { readonly at: V3; readonly length: number; readonly thick: number; readonly colour: number };
  readonly claws?: { readonly length: number; readonly colour: number };
  readonly extra?: "shell" | "spines" | "tufts";
  readonly motion: Motion;
}

/** How it moves and how it stands about. */
export interface Motion {
  /** "walk" goes from a walk to a trot to a gallop as it hurries; "hop" goes in bounds at any speed. */
  readonly gait: "walk" | "hop" | "plod";
  /** What it does when it has been left where it is for a while. */
  readonly rest: "stand" | "sit" | "lie";
  /** How far its nose goes down when it is minding its own business: the turn of the neck, radians. 0 does not. */
  readonly graze: number;
  /** Goes up on its hind legs when it sees something. */
  readonly upright?: boolean;
  /** How the tail is held when it is pleased or on the move: up from how it rests, radians; and how much it wags. */
  readonly tailUp?: number;
  readonly wag?: number;
}
