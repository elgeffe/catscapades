/**
 * What somebody looks like, apart from their colours: how they are built, how
 * they do their hair, and what they have put on. Their bones are the same
 * bones whoever they are, so everything that moves one person moves another.
 */

export type HairStyle = "bun" | "crop" | "parting" | "bald" | "bob" | "long" | "tail" | "curls" | "quiff";
export type HatStyle = "flat" | "beanie" | "sun" | "ranger" | "chef" | "cap" | "peaked";

export interface Look {
  /** How big round they are, as a multiple; and what they carry in front, metres. */
  readonly girth: number;
  readonly belly: number;
  readonly bust: number;
  /** How broad across the shoulders and heavy in the arm, as a multiple. */
  readonly broad: number;
  /** 0 is thirty and 1 is seventy-five. */
  readonly age: number;
  readonly nose: number;
  /** How square and heavy the jaw is. */
  readonly jaw: number;
  readonly hair: HairStyle;
  readonly beard: "none" | "stubble" | "full" | "moustache";
  readonly brow: number;
  readonly eyes: number;
  readonly lips: number;
  readonly glasses: "none" | "round" | "square";
  readonly neck: "roll" | "crew" | "shirt" | "open";
  readonly sleeve: "long" | "rolled" | "short";
  readonly cloth: "knit" | "woven";
  readonly pattern: "plain" | "stripes" | "check" | "band";
  /** The second colour of whatever is patterned, and of cuffs and collars. */
  readonly accent: number;
  readonly legs: "trousers" | "skirt" | "shorts";
  readonly shoes: "slippers" | "shoes" | "boots" | "trainers";
  readonly over: "none" | "apron" | "coat" | "robe" | "hivis" | "gilet";
  readonly overColour: number;
  readonly hat?: HatStyle;
  readonly hatColour: number;
}

/** The person whose flat it is: the way they have always been. */
export const PLAIN_LOOK: Look = {
  girth: 1, belly: 0, bust: 0.35, broad: 1, age: 0.1, nose: 1, jaw: 0.9,
  hair: "bun", beard: "none", brow: 1, eyes: 0x5a3a22, lips: 0xb0604f, glasses: "round",
  neck: "roll", sleeve: "long", cloth: "knit", pattern: "plain", accent: 0xf3efe7,
  legs: "trousers", shoes: "slippers", over: "none", overColour: 0x3a4a5a, hatColour: 0x4a4a42,
};

export function lookOf(look: Partial<Look> | undefined): Look {
  return look ? { ...PLAIN_LOOK, ...look } : PLAIN_LOOK;
}
