import type { HumanColours } from "../human/human-model";

/**
 * Everybody in the game: what colours they are and what they look like. Only
 * what is different about somebody is said here; the rest is as it is for
 * the person whose flat it is (human/look.ts).
 *
 * People are grown one shape at a time, so two who differ only in colours and
 * pattern cost no more than one.
 */

export const PEOPLE = {
  // ---- the flat -----------------------------------------------------------------------
  owner: { skin: 0xe8b996, hair: 0x5a3a2a, top: 0x8fa58a, trousers: 0x3a3d42, slippers: 0xd8a23f },

  // ---- the market ---------------------------------------------------------------------
  fishmonger: {
    skin: 0xc98f6f, hair: 0x9a9894, top: 0xdfe6ea, trousers: 0x2f4f6a, slippers: 0x2f3a34,
    look: { girth: 1.16, belly: 0.055, bust: 0, broad: 1.14, age: 0.65, nose: 1.25, jaw: 1.25, hair: "crop", beard: "moustache", brow: 1.7, eyes: 0x4f6a78, lips: 0xa8604f, glasses: "none", neck: "shirt", sleeve: "rolled", cloth: "woven", pattern: "stripes", accent: 0x4a6f92, shoes: "boots", over: "apron", overColour: 0x24405c, hat: "flat", hatColour: 0x3f454a },
  },
  customer: {
    skin: 0xe2b79d, hair: 0xd9d4cc, top: 0x8a5a83, trousers: 0x54505c, slippers: 0x5a4030,
    look: { girth: 1.1, belly: 0.03, bust: 0.7, broad: 0.96, age: 1, nose: 1.05, hair: "curls", brow: 0.7, eyes: 0x5f7a86, lips: 0xb4505a, glasses: "round", neck: "crew", legs: "skirt", shoes: "shoes", accent: 0xe6d9c8, over: "coat" },
  },
  greengrocer: {
    skin: 0x9a6a4f, hair: 0x1f1a18, top: 0xd8cfae, trousers: 0x5b4a3a, slippers: 0x33363b,
    look: { girth: 1.04, belly: 0.015, bust: 0, broad: 1.08, age: 0.35, nose: 1.15, jaw: 1.15, hair: "parting", beard: "full", brow: 1.6, eyes: 0x33200f, lips: 0x8a4a3c, glasses: "none", neck: "open", sleeve: "rolled", cloth: "woven", pattern: "check", accent: 0x8c5a3a, shoes: "boots", over: "apron", overColour: 0x3f6f4a },
  },
  florist: {
    skin: 0xe6b496, hair: 0xb5563f, top: 0xe9c13f, trousers: 0x4f6f7c, slippers: 0x7a4a4a,
    look: { girth: 0.96, bust: 0.6, broad: 0.93, age: 0, nose: 0.9, jaw: 0.75, hair: "long", brow: 0.8, eyes: 0x4f7a4a, lips: 0xc2545a, glasses: "none", neck: "crew", sleeve: "rolled", pattern: "stripes", accent: 0xf6efdc, shoes: "trainers", over: "apron", overColour: 0x7a5a6a, hat: "sun", hatColour: 0xd8bd84 },
  },
  regular: {
    skin: 0xe6c1a8, hair: 0x6a5240, top: 0xb5483a, trousers: 0x3c4b63, slippers: 0x2c2d31,
    look: { girth: 1.12, belly: 0.06, bust: 0, broad: 1.05, age: 0.75, nose: 1.2, jaw: 1.1, hair: "bald", beard: "stubble", brow: 1.3, eyes: 0x5a6f7a, lips: 0xa8604f, glasses: "square", neck: "shirt", cloth: "woven", pattern: "check", accent: 0x2f2a3a, shoes: "shoes" },
  },
  tourist: {
    skin: 0xdfa98a, hair: 0xe3c66a, top: 0x3f9aa8, trousers: 0xc9b48a, slippers: 0xf3efe7,
    look: { girth: 1.02, bust: 0, broad: 1.02, age: 0.05, jaw: 1.05, hair: "quiff", beard: "stubble", eyes: 0x3f6f8a, lips: 0xb86a5a, glasses: "none", neck: "open", sleeve: "short", cloth: "woven", pattern: "stripes", accent: 0xf3efe7, legs: "shorts", shoes: "trainers", hat: "cap", hatColour: 0xe9e2d2 },
  },
  busker: {
    skin: 0x7a5540, hair: 0x15110f, top: 0x2f3a36, trousers: 0x6a4f3b, slippers: 0x9c3d2e,
    look: { girth: 0.95, bust: 0, broad: 1, age: 0.2, nose: 1.15, jaw: 1, hair: "curls", beard: "full", brow: 1.3, eyes: 0x2a180c, lips: 0x7a3f38, glasses: "none", neck: "crew", pattern: "band", accent: 0xd9a03f, shoes: "boots", over: "gilet", overColour: 0x7a4a2f, hat: "beanie", hatColour: 0x9c3d2e },
  },

  // ---- the night, and the pound -------------------------------------------------------
  warden: {
    skin: 0xd9a385, hair: 0x33302c, top: 0x3a4f3f, trousers: 0x2c2d31, slippers: 0x15130f,
    look: { girth: 1.08, belly: 0.025, bust: 0, broad: 1.14, age: 0.45, nose: 1.1, jaw: 1.3, hair: "crop", beard: "moustache", brow: 1.7, eyes: 0x4a4a3a, lips: 0x9a5a4c, glasses: "none", neck: "shirt", cloth: "woven", accent: 0xc9b46a, shoes: "boots", over: "hivis", overColour: 0xd7e03a, hat: "peaked", hatColour: 0x24302a },
  },
  cook: {
    skin: 0xb98a6a, hair: 0x15110f, top: 0xf3efe7, trousers: 0x4a4a52, slippers: 0x2c2d31,
    look: { girth: 1.18, belly: 0.06, bust: 0, broad: 1.08, age: 0.4, nose: 1.05, jaw: 1.15, hair: "crop", beard: "stubble", brow: 1.4, eyes: 0x2f1d10, lips: 0x95564a, glasses: "none", neck: "crew", sleeve: "rolled", cloth: "woven", accent: 0xc0453a, shoes: "shoes", over: "apron", overColour: 0xe9e6de, hat: "chef", hatColour: 0xf6f3ec },
  },
  umbrella: {
    skin: 0xe2b79d, hair: 0x8c8c8c, top: 0x2f3a4a, trousers: 0x33363b, slippers: 0x3a2d22,
    look: { girth: 1, bust: 0.5, broad: 0.97, age: 0.6, hair: "bob", brow: 0.9, eyes: 0x4a6070, lips: 0xb0484a, glasses: "square", neck: "roll", cloth: "woven", accent: 0xb5483a, shoes: "boots", over: "coat" },
  },

  // ---- the street ---------------------------------------------------------------------
  eater: {
    skin: 0xd9a47c, hair: 0x3b2a20, top: 0x4f7a94, trousers: 0x2c2d31, slippers: 0x3a2a20,
    look: { girth: 1.03, belly: 0.02, bust: 0, broad: 1.03, age: 0.25, jaw: 1.1, hair: "parting", beard: "stubble", brow: 1.3, eyes: 0x4a3018, lips: 0xa8604f, glasses: "none", neck: "shirt", cloth: "woven", accent: 0xe9e4d8, shoes: "shoes", over: "gilet", overColour: 0x2c3a4c },
  },
  loader: {
    skin: 0xb98563, hair: 0x1f1b18, top: 0x3f4a54, trousers: 0x3a3f45, slippers: 0x8a6238,
    look: { girth: 1.06, bust: 0, broad: 1.2, age: 0.15, nose: 1.1, jaw: 1.3, hair: "crop", beard: "stubble", brow: 1.6, eyes: 0x2f1d10, lips: 0x95564a, glasses: "none", neck: "crew", sleeve: "short", cloth: "woven", shoes: "boots", over: "hivis", overColour: 0xf07a2a, hat: "cap", hatColour: 0x2c3a4c },
  },

  // ---- the rooftops -------------------------------------------------------------------
  trumpeter: {
    skin: 0xb98a6a, hair: 0x2a2320, top: 0xf3efe7, trousers: 0x2f3a36, slippers: 0x5b4a3a,
    look: { girth: 0.97, bust: 0, broad: 1.02, age: 0.3, nose: 1.2, jaw: 1, hair: "quiff", beard: "moustache", brow: 1.5, eyes: 0x33200f, lips: 0x9a5a4c, glasses: "none", neck: "open", sleeve: "rolled", cloth: "woven", accent: 0xd8cfc0, shoes: "shoes" },
  },
  sunbather: {
    skin: 0xe0a184, hair: 0xb9b5ae, top: 0xe6a48c, trousers: 0x3f6f8f, slippers: 0xe9c13f,
    look: { girth: 1.12, belly: 0.03, bust: 0.7, age: 0.7, hair: "bob", brow: 0.7, eyes: 0x4f7a86, lips: 0xc2545a, glasses: "round", neck: "open", sleeve: "short", cloth: "woven", pattern: "check", accent: 0xf6efdc, legs: "shorts", hat: "sun", hatColour: 0xe6d3a0 },
  },

  // ---- the campsite -------------------------------------------------------------------
  camper: {
    skin: 0xe8b996, hair: 0x7a4a2a, top: 0xc9453a, trousers: 0x3a4a5a, slippers: 0x5a4030,
    look: { girth: 0.98, bust: 0.5, broad: 0.96, age: 0.1, hair: "tail", brow: 0.9, eyes: 0x5a7a4a, lips: 0xb8605a, glasses: "none", neck: "open", sleeve: "rolled", cloth: "woven", pattern: "check", accent: 0x2c2a30, shoes: "boots" },
  },
  fisher: {
    skin: 0xc98f6a, hair: 0x9a9a9a, top: 0x8a8468, trousers: 0x3a3a32, slippers: 0x33402f,
    look: { girth: 1.06, belly: 0.03, bust: 0, broad: 1.06, age: 0.85, nose: 1.25, jaw: 1.1, hair: "crop", beard: "full", brow: 1.7, eyes: 0x5a7080, lips: 0xa0604f, glasses: "none", neck: "roll", accent: 0x6a4a2f, shoes: "boots", over: "gilet", overColour: 0x4f5a3a, hat: "beanie", hatColour: 0x3a4f5a },
  },
  watcher: {
    skin: 0xf0c8a8, hair: 0xd9c9a8, top: 0x8a7a4a, trousers: 0x5a5040, slippers: 0x3a3028,
    look: { girth: 0.97, bust: 0.4, broad: 0.95, age: 0.55, nose: 1.1, jaw: 0.85, hair: "long", brow: 0.8, eyes: 0x5f7a86, lips: 0xb8645a, glasses: "round", neck: "crew", cloth: "knit", pattern: "band", accent: 0xe6d9b8, shoes: "boots", over: "gilet", overColour: 0x4a5a4a, hat: "ranger", hatColour: 0x9a8458 },
  },
  dad: {
    skin: 0x8a5a3c, hair: 0x1d1a18, top: 0x3f78a8, trousers: 0x6a624e, slippers: 0xe9e2d2,
    look: { girth: 1.08, belly: 0.04, bust: 0, broad: 1.08, age: 0.3, nose: 1.1, jaw: 1.1, hair: "bald", beard: "full", brow: 1.4, eyes: 0x2a180c, lips: 0x7f463c, glasses: "square", neck: "crew", sleeve: "short", cloth: "woven", pattern: "stripes", accent: 0xf3efe7, legs: "shorts", shoes: "trainers" },
  },

  // ---- the high pass ------------------------------------------------------------------
  ranger: {
    skin: 0xc98f6a, hair: 0x4a3a2c, top: 0xb0a47c, trousers: 0x4a4a3a, slippers: 0x4a3222,
    look: { girth: 1.02, bust: 0.4, broad: 1.06, age: 0.35, jaw: 1, hair: "tail", brow: 1.1, eyes: 0x4a5a38, lips: 0xa85a4c, glasses: "none", neck: "shirt", sleeve: "rolled", cloth: "woven", accent: 0x5a4030, shoes: "boots", hat: "ranger", hatColour: 0x6a5638 },
  },
  hiker: {
    skin: 0xf0c8a8, hair: 0xc9a46a, top: 0xe6dcc8, trousers: 0x3a4a5a, slippers: 0x7a4a2c,
    look: { girth: 0.96, bust: 0, broad: 1.02, age: 0.05, hair: "crop", beard: "full", brow: 1, eyes: 0x4a7a9a, lips: 0xb8645a, glasses: "none", neck: "roll", accent: 0x3a4a5a, legs: "shorts", shoes: "boots", over: "gilet", overColour: 0xc9453a, hat: "beanie", hatColour: 0xe0a83a },
  },
} as const satisfies Record<string, HumanColours>;

export type PersonName = keyof typeof PEOPLE;
