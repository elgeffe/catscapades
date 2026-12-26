import * as THREE from "three";
import { clamp01, fbm3, hash3, smoothstep } from "../core/math";
import { Hide, type Coat, type CoatSpot, type Dab } from "./plan";

/**
 * What the animals are wearing. A coat is asked about one spot of skin at a
 * time and answers with a colour. The rules are those real coats go by:
 * darker along the back than underneath, dark where a leg goes through wet
 * grass, and never one flat colour anywhere.
 */

type Tone = readonly [number, number, number];

const colour = new THREE.Color();

export function tone(hex: number): Tone {
  colour.setHex(hex);
  return [colour.r, colour.g, colour.b];
}

function lay(dab: Dab, over: Tone, amount: number): void {
  const a = clamp01(amount);
  dab.r += (over[0] - dab.r) * a;
  dab.g += (over[1] - dab.g) * a;
  dab.b += (over[2] - dab.b) * a;
}

function start(dab: Dab, base: Tone): void {
  dab.r = base[0];
  dab.g = base[1];
  dab.b = base[2];
}

/** The unevenness of any real coat: `size` is how big the patches of it are. */
function mottle(spot: CoatSpot, dab: Dab, size: number, amount: number): void {
  const n = 1 + (fbm3(spot.x / size, spot.y / size, spot.z / size, 3, 5) - 0.5) * 2 * amount;
  dab.r *= n;
  dab.g *= n;
  dab.b *= n;
}

const part = (spot: CoatSpot, id: number): number => spot.parts[id] as number;
const head = (spot: CoatSpot): number => part(spot, Hide.Skull) + part(spot, Hide.Muzzle) + part(spot, Hide.Jaw);

export interface TwoTone {
  readonly back: number;
  readonly side: number;
  readonly under: number;
}

/** Dark on top, the side colour round the middle, pale underneath. */
function countershade(spot: CoatSpot, dab: Dab, tones: { back: Tone; side: Tone; under: Tone }, under = -0.35): void {
  start(dab, tones.side);
  lay(dab, tones.back, smoothstep(0.35, 0.95, spot.up));
  lay(dab, tones.under, smoothstep(under + 0.22, under - 0.3, spot.up));
}

const three = (tones: TwoTone): { back: Tone; side: Tone; under: Tone } => ({ back: tone(tones.back), side: tone(tones.side), under: tone(tones.under) });

export function foxCoat(eyes: number): Coat {
  const tones = three({ back: 0x96491f, side: 0xb9632d, under: 0xe9dfd0 });
  const white = tone(0xf1e9dc);
  const black = tone(0x1d1713);
  return (spot, dab) => {
    countershade(spot, dab, tones, -0.45);
    // White from the lip down the throat to the chest, and the cheeks.
    lay(dab, white, part(spot, Hide.Jaw) * 1.4);
    lay(dab, white, (part(spot, Hide.Neck) + part(spot, Hide.Trunk) + part(spot, Hide.Haunch) * 0.5) * smoothstep(0.35, 0.75, spot.ahead - spot.up) * smoothstep(0.06, 0.13, spot.z));
    const face = head(spot);
    lay(dab, white, face * smoothstep(eyes - 0.012, eyes - 0.03, spot.y) * smoothstep(-0.1, 0.0, 0.3 - spot.up) * smoothstep(0.004, 0.014, Math.abs(spot.x)));
    // Black stockings, higher up the front of the leg than the back of it.
    const leg = part(spot, Hide.Leg) + part(spot, Hide.Foot) + part(spot, Hide.Haunch) * 0.6;
    lay(dab, black, leg * smoothstep(0.17, 0.1, spot.y + (fbm3(spot.x * 60, spot.y * 60, spot.z * 60, 2) - 0.5) * 0.04));
    const tail = part(spot, Hide.Tail);
    lay(dab, tone(0x7a3c1c), tail * smoothstep(0.2, 0.6, spot.tail) * 0.45);
    lay(dab, white, tail * smoothstep(0.78, 0.86, spot.tail));
    mottle(spot, dab, 0.05, 0.22);
  };
}

export function badgerCoat(eyes: number): Coat {
  const grey = tone(0x8d8a83);
  const pale = tone(0xb9b5aa);
  const black = tone(0x17161a);
  const white = tone(0xeeeae0);
  return (spot, dab) => {
    start(dab, grey);
    // Grizzled: each hair is pale, then dark, then pale again.
    lay(dab, pale, fbm3(spot.x * 90, spot.y * 90, spot.z * 40, 2) * 0.9 - 0.15);
    lay(dab, black, smoothstep(-0.05, -0.45, spot.up) * (1 - head(spot)));
    lay(dab, black, (part(spot, Hide.Leg) + part(spot, Hide.Foot)) * 1.3 + part(spot, Hide.Haunch) * smoothstep(0.12, 0.07, spot.y));
    lay(dab, white, part(spot, Hide.Tail) * smoothstep(0.3, 0.9, spot.tail) * 0.6);
    const face = clamp01(head(spot) * 1.5 + part(spot, Hide.Neck) * smoothstep(0.2, 0.27, spot.z));
    lay(dab, white, face);
    // The two stripes run from beside the nose, through the eye, and out over the ear.
    const line = 0.017 + (0.4 - spot.z) * 0.09;
    const wide = 0.008 + (0.4 - spot.z) * 0.06;
    const stripe = smoothstep(wide, wide * 0.6, Math.abs(Math.abs(spot.x) - line)) * smoothstep(eyes - 0.045, eyes - 0.025, spot.y);
    lay(dab, black, face * stripe);
    lay(dab, black, part(spot, Hide.Jaw) * smoothstep(0.32, 0.28, spot.z) + part(spot, Hide.Neck) * smoothstep(-0.3, -0.6, spot.up));
  };
}

export function plainCoat(tones: TwoTone, options: { legs?: number; tail?: number; nose?: number; patch?: number; white?: number; seed?: number; eyes: number; low?: number }): Coat {
  const all = three(tones);
  const patch = options.patch === undefined ? null : tone(options.patch);
  const white = options.white === undefined ? null : tone(options.white);
  const legs = options.legs === undefined ? null : tone(options.legs);
  const tail = options.tail === undefined ? null : tone(options.tail);
  const nose = options.nose === undefined ? null : tone(options.nose);
  const seed = options.seed ?? 3;
  const low = options.low ?? 0.1;
  return (spot, dab) => {
    countershade(spot, dab, all);
    if (patch) {
      // Big soft-edged patches: on the back, over one eye and down one ear, not the same on both sides.
      const n = fbm3(spot.x * 5.5 + seed, spot.y * 5.5, spot.z * 5.5, 2, seed);
      lay(dab, patch, smoothstep(0.47, 0.5, n + spot.up * 0.05) * (1 - head(spot)) * (1 - part(spot, Hide.Foot)) * (1 - part(spot, Hide.Leg)) * smoothstep(0.03, 0.0, spot.z));
      lay(dab, patch, head(spot) * smoothstep(0.004, 0.012, spot.x + (n - 0.5) * 0.02) * (1 - part(spot, Hide.Muzzle)) * smoothstep(options.eyes - 0.05, options.eyes - 0.02, spot.y));
      lay(dab, patch, head(spot) * smoothstep(0.02, 0.03, -spot.x) * smoothstep(options.eyes + 0.0, options.eyes + 0.02, spot.y));
    }
    if (legs) lay(dab, legs, (part(spot, Hide.Leg) * smoothstep(low * 2.2, low, spot.y) + part(spot, Hide.Foot)) * 0.95);
    if (tail) lay(dab, tail, part(spot, Hide.Tail) * smoothstep(0.35, 0.8, spot.tail));
    if (nose) lay(dab, nose, part(spot, Hide.Muzzle) * 0.75 + part(spot, Hide.Jaw) * 0.4);
    if (white) {
      lay(dab, white, part(spot, Hide.Foot) + part(spot, Hide.Leg) * smoothstep(low * 1.3, low * 0.8, spot.y));
      lay(dab, white, (part(spot, Hide.Neck) + part(spot, Hide.Trunk)) * smoothstep(0.3, 0.7, spot.ahead - spot.up) * smoothstep(0.05, 0.16, spot.z));
      lay(dab, white, part(spot, Hide.Tail) * smoothstep(0.8, 0.9, spot.tail));
      // The blaze up between its eyes.
      lay(dab, white, part(spot, Hide.Muzzle) + part(spot, Hide.Jaw) + part(spot, Hide.Skull) * smoothstep(0.012, 0.005, Math.abs(spot.x)));
    }
    mottle(spot, dab, 0.06, 0.2);
  };
}

export function rabbitCoat(base: number): Coat {
  const side = tone(base);
  const pale = colour.setHex(base).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
  const white = tone(0xf0ebdf);
  const ticking = tone(pale ? 0xd9cfbb : 0x3a3026);
  return (spot, dab) => {
    start(dab, side);
    // Every hair is banded, which from a yard off is a kind of pepper.
    lay(dab, ticking, smoothstep(0.45, 0.8, fbm3(spot.x * 190, spot.y * 190, spot.z * 110, 2)) * 0.5 * smoothstep(-0.2, 0.5, spot.up));
    lay(dab, white, smoothstep(-0.25, -0.6, spot.up) * 0.9);
    lay(dab, white, part(spot, Hide.Tail) * smoothstep(0.5, -0.1, spot.up) + part(spot, Hide.Jaw) * 0.8);
    mottle(spot, dab, 0.04, 0.18);
  };
}

export function deerCoat(eyes: number): Coat {
  const tones = three({ back: 0x65452e, side: 0x8f6444, under: 0xe6dcca });
  const white = tone(0xf3ece0);
  const dark = tone(0x2c2018);
  return (spot, dab) => {
    countershade(spot, dab, tones, -0.5);
    const trunk = part(spot, Hide.Trunk) + part(spot, Hide.Haunch);
    // Spots in loose rows along the flank, and a dark line down the spine.
    const v = spot.y / 0.052;
    const u = spot.z / 0.058 + (Math.floor(v) % 2) * 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const jx = hash3(i, j, spot.x > 0 ? 1 : 0, 3) - 0.5;
    const jy = hash3(i, j, spot.x > 0 ? 1 : 0, 4) - 0.5;
    const away = Math.hypot(u - i - 0.5 - jx * 0.4, v - j - 0.5 - jy * 0.4);
    lay(dab, white, trunk * smoothstep(0.27, 0.18, away) * smoothstep(-0.25, 0.05, spot.up) * smoothstep(0.98, 0.85, spot.up) * 0.85);
    lay(dab, dark, trunk * smoothstep(0.018, 0.006, Math.abs(spot.x)) * smoothstep(0.6, 0.9, spot.up) * 0.75);
    // The white behind, either side of the tail, and the black line round it.
    const rump = trunk * smoothstep(-0.27, -0.31, spot.z) * smoothstep(0.62, 0.72, spot.y);
    lay(dab, white, rump);
    lay(dab, dark, part(spot, Hide.Tail) * smoothstep(0.0, 0.4, spot.up) * 0.9);
    lay(dab, white, part(spot, Hide.Tail) * smoothstep(0.0, -0.4, spot.up));
    lay(dab, white, part(spot, Hide.Jaw) * 0.8 + part(spot, Hide.Neck) * smoothstep(-0.55, -0.9, spot.up) * 0.6);
    lay(dab, dark, part(spot, Hide.Muzzle) * smoothstep(0.545, 0.565, spot.z) * 0.8);
    lay(dab, tones.back, part(spot, Hide.Skull) * smoothstep(eyes, eyes + 0.025, spot.y) * 0.5);
    lay(dab, tone(0x8a6a4a), part(spot, Hide.Leg) * smoothstep(0.45, 0.2, spot.y) * 0.6);
    lay(dab, dark, part(spot, Hide.Foot) * smoothstep(0.062, 0.05, spot.y));
    if (spot.y < 0.055) dab.hair = 0;
    mottle(spot, dab, 0.09, 0.16);
  };
}

export function goatCoat(base: number): Coat {
  const white = tone(base);
  const cream = tone(0xc9b592);
  const dark = tone(0x2a2521);
  return (spot, dab) => {
    start(dab, white);
    lay(dab, cream, fbm3(spot.x * 9, spot.y * 5, spot.z * 9, 3) * 0.9 - 0.15);
    lay(dab, cream, smoothstep(-0.2, -0.8, spot.up) * 0.5 + part(spot, Hide.Leg) * smoothstep(0.35, 0.1, spot.y) * 0.5);
    lay(dab, tone(0xb99a86), part(spot, Hide.Muzzle) * smoothstep(0.49, 0.52, spot.z) * 0.8);
    lay(dab, dark, part(spot, Hide.Foot) * smoothstep(0.056, 0.045, spot.y));
    // Long under the belly and down the thighs, and short on the back, where it parts.
    dab.hair = 0.65 + 0.75 * smoothstep(0.4, -0.5, spot.up);
    if (spot.y < 0.05) dab.hair = 0;
  };
}

export function lynxCoat(eyes: number): Coat {
  const tones = three({ back: 0x94714a, side: 0xb8976a, under: 0xeee6d6 });
  const black = tone(0x231a14);
  const white = tone(0xf4eee2);
  return (spot, dab) => {
    countershade(spot, dab, tones, -0.35);
    const body = 1 - head(spot);
    // Spots: small on the legs, long on the back, and none under the belly.
    const leg = part(spot, Hide.Leg) + part(spot, Hide.Foot);
    const size = 0.036 - 0.012 * leg;
    const px = (spot.x + spot.y * 0.6) / size;
    const pz = spot.z / (size * 1.35);
    const i = Math.floor(px);
    const j = Math.floor(pz);
    let nearest = 9;
    for (let di = -1; di <= 1; di += 1) for (let dj = -1; dj <= 1; dj += 1) {
      const cx = i + di + 0.2 + 0.6 * hash3(i + di, j + dj, 1, 9);
      const cz = j + dj + 0.2 + 0.6 * hash3(i + di, j + dj, 2, 9);
      nearest = Math.min(nearest, Math.hypot(px - cx, pz - cz) / (0.6 + 0.7 * hash3(i + di, j + dj, 3, 9)));
    }
    lay(dab, black, body * smoothstep(0.36, 0.22, nearest) * smoothstep(-0.4, 0.0, spot.up + leg * 0.6) * 0.75);
    lay(dab, black, part(spot, Hide.Tail) * smoothstep(0.55, 0.65, spot.tail));
    const face = head(spot);
    lay(dab, white, part(spot, Hide.Jaw) + part(spot, Hide.Muzzle) * smoothstep(eyes - 0.02, eyes - 0.035, spot.y));
    // Pale spectacles, a dark line down from the corner of the eye, and stripes on the brow.
    lay(dab, white, face * smoothstep(0.034, 0.02, Math.hypot(Math.abs(spot.x) - 0.034, (spot.y - eyes) * 0.9)) * 0.7);
    lay(dab, black, face * smoothstep(0.0055, 0.002, Math.abs(Math.abs(spot.x) - 0.016)) * smoothstep(eyes + 0.02, eyes + 0.035, spot.y) * 0.7);
    lay(dab, black, face * smoothstep(0.006, 0.002, Math.abs(spot.y - eyes + 0.018 + (Math.abs(spot.x) - 0.05) * 0.5)) * smoothstep(0.045, 0.055, Math.abs(spot.x)) * 0.7);
    // The ruff: pale, and barred with black at the points of it.
    lay(dab, white, face * smoothstep(0.045, 0.06, Math.abs(spot.x)) * smoothstep(eyes - 0.01, eyes - 0.035, spot.y) * 0.8);
    lay(dab, black, face * smoothstep(0.052, 0.062, Math.abs(spot.x)) * smoothstep(0.012, 0.005, Math.abs(spot.y - eyes + 0.052)) * 0.7);
    mottle(spot, dab, 0.05, 0.16);
  };
}

export function hedgehogCoat(): Coat {
  const fur = tone(0xa88762);
  const mask = tone(0x4a382a);
  const dark = tone(0x2f251d);
  return (spot, dab) => {
    start(dab, fur);
    mottle(spot, dab, 0.012, 0.35);
    lay(dab, dark, (part(spot, Hide.Trunk)) * smoothstep(0.0, 0.25, spot.up));
    if (part(spot, Hide.Trunk) > 0.5 && spot.up > 0.1) dab.hair = 0.15;
    lay(dab, mask, part(spot, Hide.Muzzle) * 0.85 + part(spot, Hide.Foot) * 0.8);
  };
}

export function tortoiseSkin(): Coat {
  const skin = tone(0x8a8058);
  const dark = tone(0x4b4630);
  return (spot, dab) => {
    start(dab, skin);
    // Scales: a net of dark creases.
    const s = 0.0075;
    const i = Math.floor(spot.y / s);
    const u = (spot.x + spot.z) / s + (i % 2) * 0.5;
    const du = Math.abs(u - Math.floor(u) - 0.5) * 2;
    const dv = Math.abs(spot.y / s - i - 0.5) * 2;
    lay(dab, dark, smoothstep(0.55, 0.95, Math.max(du, dv)) * 0.7);
    mottle(spot, dab, 0.02, 0.3);
  };
}

export function frogSkin(base: number): Coat {
  const green = tone(base);
  const pale = tone(0xd9dba6);
  const dark = tone(0x2b3a22);
  return (spot, dab) => {
    start(dab, green);
    const spots = fbm3(spot.x * 95, spot.y * 60, spot.z * 95, 2, 11);
    lay(dab, dark, smoothstep(0.56, 0.62, spots) * smoothstep(-0.1, 0.3, spot.up) * 0.8);
    // The pale fold along each side of the back.
    lay(dab, pale, part(spot, Hide.Trunk) * smoothstep(0.003, 0.0012, Math.abs(Math.abs(spot.x) - 0.0185)) * smoothstep(0.1, 0.4, spot.up) * 0.7);
    lay(dab, pale, smoothstep(-0.1, -0.5, spot.up));
    mottle(spot, dab, 0.008, 0.2);
  };
}
