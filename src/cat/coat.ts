import * as THREE from "three";
import { clamp01, fbm3, smoothstep } from "../core/math";
import type { CoatFunction } from "../creature/body-builder";
import type { V3 } from "../creature/sdf";
import { Region, TOE_SPREAD, type CatLandmarks, type MouthSkin } from "./anatomy";

/**
 * Coat patterns, painted in rest space from the cat's own anatomy.
 *
 * Stripes follow the ribs across the flanks, ring the legs and tail, draw the
 * tabby "M" on the forehead and line the eyes. Because they are evaluated per
 * skin vertex they ride the muscle and fat simulation exactly: a stripe over a
 * haunch visibly slides and wobbles with it, which is half of what makes the
 * soft tissue readable.
 */

export type CoatPattern = "mackerel" | "solid" | "tuxedo" | "points" | "calico";

export interface CoatStyle {
  readonly id: string;
  readonly label: string;
  readonly pattern: CoatPattern;
  /** Main fur colour (sRGB hex). */
  readonly base: number;
  /** Stripes, points and patches. */
  readonly dark: number;
  /** Belly, throat and muzzle. */
  readonly light: number;
  /** White spotting: 0 none, 0.5 bib and mittens, 1 mostly white. */
  readonly white: number;
  readonly nose: number;
  readonly pad: number;
  readonly earSkin: number;
  readonly iris: number;
  readonly irisInner: number;
}

export const COATS: readonly CoatStyle[] = [
  {
    id: "tabby",
    label: "Brown tabby",
    pattern: "mackerel",
    base: 0xa98a66,
    dark: 0x2b2019,
    light: 0xeadfca,
    white: 0.5,
    nose: 0xc47f72,
    pad: 0x5b3f3c,
    earSkin: 0xd9a39a,
    iris: 0x9bb23f,
    irisInner: 0xd9c25a,
  },
  {
    id: "ginger",
    label: "Ginger tabby",
    pattern: "mackerel",
    base: 0xd98a3d,
    dark: 0x9c4d1a,
    light: 0xf6e3c4,
    white: 0.3,
    nose: 0xd98d86,
    pad: 0xd9978f,
    earSkin: 0xe2aaa0,
    iris: 0xc9952e,
    irisInner: 0xe6c85a,
  },
  {
    id: "silver",
    label: "Silver tabby",
    pattern: "mackerel",
    base: 0xb9b7b0,
    dark: 0x23221f,
    light: 0xeeeeea,
    white: 0.2,
    nose: 0xb9706a,
    pad: 0x3a3030,
    earSkin: 0xd6a59e,
    iris: 0x7fae52,
    irisInner: 0xc9cf6b,
  },
  {
    id: "tuxedo",
    label: "Tuxedo",
    pattern: "tuxedo",
    base: 0x1d1b1c,
    dark: 0x0f0e0f,
    light: 0xf2efe9,
    white: 0.55,
    nose: 0x2c2224,
    pad: 0x2a2021,
    earSkin: 0x6b4a48,
    iris: 0xd0b33a,
    irisInner: 0xe3d36a,
  },
  {
    id: "smoke",
    label: "Blue smoke",
    pattern: "solid",
    base: 0x6f7682,
    dark: 0x4a505b,
    light: 0x9aa0aa,
    white: 0,
    nose: 0x5a5560,
    pad: 0x4f4a55,
    earSkin: 0xa98f93,
    iris: 0xc98b2e,
    irisInner: 0xe7c05a,
  },
  {
    id: "points",
    label: "Seal point",
    pattern: "points",
    base: 0xe7dcc8,
    dark: 0x3a2a22,
    light: 0xf3ece0,
    white: 0,
    nose: 0x4a3531,
    pad: 0x4a3531,
    earSkin: 0x8a625c,
    iris: 0x4f8fd0,
    irisInner: 0x9cc7ee,
  },
  {
    id: "calico",
    label: "Calico",
    pattern: "calico",
    base: 0xd9853a,
    dark: 0x1f1a19,
    light: 0xf5f1ea,
    white: 0.75,
    nose: 0xd58f88,
    pad: 0xd9978f,
    earSkin: 0xe2aaa0,
    iris: 0xa8b043,
    irisInner: 0xdccb5d,
  },
];

export function coatById(id: string): CoatStyle {
  return COATS.find((coat) => coat.id === id) ?? (COATS[0] as CoatStyle);
}

export interface CatCoat {
  readonly style: CoatStyle;
  readonly paint: CoatFunction;
  /**
   * Colour for the ear shells, which are modelled separately. `front` is the
   * concave inner face; `u` runs across the ear, `v` from base to tip.
   */
  earColor(u: number, v: number, front: boolean, side: number, out: THREE.Color): number;
}

function linear(hex: number): THREE.Color {
  return new THREE.Color().setHex(hex, THREE.SRGBColorSpace);
}

export function createCoat(style: CoatStyle, landmarks: CatLandmarks, skull: V3, headScale: number): CatCoat {
  const base = linear(style.base);
  const dark = linear(style.dark);
  const light = linear(style.light);
  const white = linear(0xf6f3ec);
  const nose = linear(style.nose);
  const pad = linear(style.pad);
  const earSkin = linear(style.earSkin);
  const mouthLine = linear(0x2a1b1a);
  const lipSkin = linear(style.pad).lerp(mouthLine, 0.3).multiplyScalar(0.85);
  const gum = linear(0xb65f66);
  const tongue = linear(0xdc8f93);
  const throat = linear(0x3b1519);
  const scratch = new THREE.Color();
  const inside = new THREE.Color();
  const mouth: MouthSkin = { cover: 0, jaw: 0 };
  const eyeRadius = landmarks.eyeRadius;
  const unit = 100 / headScale;

  /** Distance from a point to a polyline, in metres. */
  const polylineDistance = (x: number, y: number, z: number, points: readonly V3[]): number => {
    let best = Infinity;
    for (let index = 0; index < points.length - 1; index += 1) {
      const a = points[index] as V3;
      const b = points[index + 1] as V3;
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const abz = b[2] - a[2];
      const t = clamp01(((x - a[0]) * abx + (y - a[1]) * aby + (z - a[2]) * abz) / (abx * abx + aby * aby + abz * abz));
      const d = Math.hypot(x - a[0] - abx * t, y - a[1] - aby * t, z - a[2] - abz * t);
      if (d < best) best = d;
    }
    return best;
  };
  const head = (x: number, y: number, z: number): V3 => [x / unit, skull[1] + y / unit, skull[2] + z / unit];
  // The groove that runs from the nose down to the lip.
  const philtrum: readonly V3[] = [head(0, -1.74, 5.9), head(0, -2.3, 5.62), head(0, -2.5, 5.36)];

  /** 0..1 darkness of the tabby striping at a point. */
  const tabby = (
    x: number, y: number, z: number, ny: number, regions: Float32Array, hx: number, hy: number, hz: number,
  ): number => {
    const torso = (regions[Region.Torso] as number) + (regions[Region.Belly] as number) * 0.5
      + (regions[Region.Chest] as number) * 0.4 + (regions[Region.Neck] as number);
    const legs = (regions[Region.LegFront] as number) + (regions[Region.LegHind] as number);
    const tail = regions[Region.Tail] as number;
    const headWeight = (regions[Region.Head] as number) + (regions[Region.Cheek] as number);
    const warp = (fbm3(x * 26, y * 26, z * 26, 3, 11) - 0.5);
    let value = 0;

    if (torso > 0.01) {
      // Flank bars follow the ribs: vertical, leaning back towards the belly.
      const phase = (z + (0.225 - y) * 0.32 + warp * 0.032) / 0.0335;
      let bar = smoothstep(0.42, 0.78, 0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
      // Break the bars up so they read as fur, not paint.
      bar *= smoothstep(0.28, 0.5, fbm3(x * 34 + 5, y * 34, z * 34, 3, 29));
      const flank = smoothstep(-0.62, 0.05, ny);
      const spine = smoothstep(0.80, 0.97, ny) * smoothstep(0.03, 0.012, Math.abs(x));
      value += torso * Math.max(bar * flank * 0.9, spine * 0.85);
    }
    if (legs > 0.01) {
      const phase = (y + z * 0.25 + warp * 0.018) / 0.0235;
      const ring = smoothstep(0.5, 0.8, 0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
      value += legs * ring * 0.85 * smoothstep(0.03, 0.07, y);
    }
    if (tail > 0.01) {
      const phase = (z + warp * 0.01) / 0.0305;
      const ring = smoothstep(0.45, 0.75, 0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
      const tip = smoothstep(-0.415, -0.455, z);
      const top = smoothstep(0.75, 1, ny) * 0.6;
      value += tail * Math.max(ring * 0.9, tip, top);
    }
    if (headWeight > 0.01) {
      // Forehead "M" and the lines that run back over the crown.
      const crown = smoothstep(1.3, 2.4, hy) * smoothstep(3.6, 2.6, hz);
      const lines = smoothstep(0.55, 0.85, 0.5 + 0.5 * Math.cos((Math.abs(hx) + warp * 0.6) / 0.98 * Math.PI * 2));
      // Cheek swirls sweeping back from the outer corner of the eye.
      const cheek = smoothstep(2.3, 3.1, Math.abs(hx)) * smoothstep(2.6, 1.2, hz) * smoothstep(1.2, 0.2, hy) * smoothstep(-3.2, -1.4, hy);
      const swirl = smoothstep(0.5, 0.82, 0.5 + 0.5 * Math.sin((hy + hz * 0.42 + warp) / 1.25 * Math.PI * 2));
      value += headWeight * Math.max(crown * lines * 0.9, cheek * swirl * 0.8);
    }
    return clamp01(value);
  };

  // Between the two toes of one side of a paw, metres from the middle of it.
  const TOE_CLEFT = ((TOE_SPREAD[2] + TOE_SPREAD[3]) / 2) * 1.15;

  const paint: CoatFunction = (sample, out) => {
    const { x, y, z, ny, nz, regions } = sample;
    const hx = x * unit;
    const hy = (y - skull[1]) * unit;
    const hz = (z - skull[2]) * unit;
    const color = scratch.copy(base);
    let furScale = 1;

    const belly = (regions[Region.Belly] as number);
    const chest = (regions[Region.Chest] as number);
    const muzzle = (regions[Region.Muzzle] as number);
    const chin = (regions[Region.Chin] as number);
    const paw = (regions[Region.Paw] as number);
    const legs = (regions[Region.LegFront] as number) + (regions[Region.LegHind] as number);
    const headWeight = (regions[Region.Head] as number) + (regions[Region.Cheek] as number);
    const mottle = fbm3(x * 60, y * 60, z * 60, 3, 3) - 0.5;

    // Countershading: every cat is paler underneath.
    const under = clamp01(belly * 0.9 + chest * 0.7 + chin + smoothstep(0.1, -0.75, ny) * (1 - legs - paw) * 0.55);
    // Muzzle: pale whisker pads, base colour up the bridge of the nose.
    const muzzlePale = muzzle * smoothstep(-0.6, -1.5, hy);

    switch (style.pattern) {
      case "mackerel": {
        const stripes = tabby(x, y, z, ny, regions, hx, hy, hz);
        color.lerp(light, clamp01(under * 0.85 + muzzlePale * 0.8));
        color.lerp(dark, stripes * (1 - under * 0.8));
        break;
      }
      case "solid": {
        color.lerp(light, under * 0.35);
        color.lerp(dark, smoothstep(0.6, 1, ny) * 0.35);
        break;
      }
      case "tuxedo": {
        // Black coat; the white comes from the spotting pass below.
        color.lerp(dark, 0.5 + mottle * 0.3);
        break;
      }
      case "points": {
        const extremity = clamp01(
          (regions[Region.Tail] as number)
          + legs * smoothstep(0.13, 0.05, y)
          + paw
          + (muzzle + chin) * 0.9
          + headWeight * smoothstep(1.4, 3.2, hz) * 0.9,
        );
        color.lerp(light, under * 0.5);
        color.lerp(dark, extremity);
        break;
      }
      case "calico": {
        const patch = fbm3(x * 11 + 3, y * 11, z * 11, 3, 71);
        const black = smoothstep(0.56, 0.6, patch);
        const orange = smoothstep(0.46, 0.42, patch);
        color.copy(white);
        color.lerp(base, orange);
        color.lerp(dark, black);
        break;
      }
    }

    // White spotting spreads from the feet and belly upwards.
    if (style.white > 0) {
      const amount = style.white;
      const socks = (paw + legs * smoothstep(0.035 + amount * 0.06, 0.015 + amount * 0.03, y + mottle * 0.012));
      // Up the front of the neck to the chin, and ragged at the edges: white hair grows in among the rest.
      const ahead = (1 - legs - paw - headWeight - muzzle - chin) * smoothstep(0.02, 0.05, z) * smoothstep(-0.1, 0.45, nz - ny * 0.6)
        * smoothstep(0.046, 0.026, Math.abs(x));
      const front = smoothstep(0.32, 0.8, ahead + mottle * 0.6);
      const bib = front * smoothstep(0.3, 0.6, amount + 0.25) + belly * smoothstep(0.35, 0.7, amount + 0.1);
      const blaze = (muzzle + chin) * smoothstep(0.25, 0.55, amount)
        + headWeight * smoothstep(0.5, 0.9, amount) * smoothstep(1.1, 0.5, Math.abs(hx)) * smoothstep(1.5, 2.8, hz);
      let spotting = clamp01(socks + bib + blaze);
      if (style.pattern === "calico" || amount > 0.7) spotting = Math.max(spotting, under * amount);
      color.lerp(white, spotting);
    }

    // Subtle tonal variation so large areas never look airbrushed.
    color.multiplyScalar(1 + mottle * 0.16);

    // ---- face detail -----------------------------------------------------------
    if (headWeight + muzzle + chin > 0.01) {
      for (const side of [1, -1]) {
        const eye = side > 0 ? landmarks.eye.L : landmarks.eye.R;
        const distance = Math.hypot(x - eye[0], y - eye[1], z - eye[2]) - eyeRadius;
        // Pale "spectacles", then a dark liner hard against the eye.
        if (style.pattern === "mackerel") color.lerp(light, smoothstep(0.0085, 0.003, distance) * 0.55);
        color.lerp(mouthLine, smoothstep(0.0024, 0.0008, distance) * 0.92);
        if (distance < 0.0035) furScale = Math.min(furScale, smoothstep(0, 0.0035, distance) * 0.8 + 0.2);
      }
      color.lerp(mouthLine, smoothstep(0.0024, 0.0009, polylineDistance(x, y, z, philtrum)) * 0.85);
    }
    if (sample.region === Region.Nose || (regions[Region.Nose] as number) > 0.45) {
      color.copy(nose);
      // Nostril shadows either side of the philtrum.
      const nostril = Math.min(
        Math.hypot(hx - 0.28, hy + 1.38, (hz - 5.85) * 0.6),
        Math.hypot(hx + 0.28, hy + 1.38, (hz - 5.85) * 0.6),
      );
      color.lerp(mouthLine, smoothstep(0.2, 0.08, nostril) * 0.8);
      furScale = 0;
    }
    // The mouth. Whatever the shut lips press together is lining: gums, a
    // tongue lying in the floor, dark towards the throat. Along the line they
    // meet on, the lips are a bare rim, pigmented as the paw pads are.
    if (hz > 1.4 && hy < -1.4 && hy > -5.5 && Math.abs(hx) < 2.6) {
      landmarks.mouthSkin(x, y, z, mouth);
      const cover = mouth.cover;
      const rim = smoothstep(1, 0.6, cover);
      if (rim > 0) {
        color.lerp(lipSkin, rim * 0.96);
        furScale *= 1 - rim;
        const deep = smoothstep(-0.7, -1, cover);
        if (deep > 0) {
          inside.copy(gum);
          // The tongue is measured out from the hinge, so that it lies the same
          // way in the jaw however far the jaw was open when the skin was grown.
          // Its tip stops short of the front teeth.
          const along = Math.hypot(y - landmarks.jawHinge[1], z - landmarks.jawHinge[2]) * unit;
          const tip = clamp01((along - 4.1) / 1.2);
          const half = 0.8 * Math.sqrt(1 - tip * tip);
          const onTongue = mouth.jaw * smoothstep(0.2, 0.75, ny) * smoothstep(half, half - 0.2, Math.abs(hx));
          inside.lerp(tongue, onTongue);
          inside.multiplyScalar(1 - 0.22 * onTongue * smoothstep(0.14, 0.03, Math.abs(hx)) * smoothstep(5.0, 4.4, along));
          inside.lerp(throat, smoothstep(3.6, 2.2, hz) * 0.9);
          color.lerp(inside, deep);
        }
      }
    }
    // The clefts between the toes, which are in shadow however white the paw is.
    if (paw > 0.3 && y < 0.024) {
      const foot = z > (landmarks.footRest.HL[2] + landmarks.footRest.FL[2]) / 2 ? landmarks.footRest.FL : landmarks.footRest.HL;
      const across = Math.abs(Math.abs(x) - foot[0]);
      const cleft = Math.min(across, Math.abs(across - TOE_CLEFT));
      color.multiplyScalar(1 - 0.55 * smoothstep(0.0019, 0.0004, cleft) * smoothstep(0.016, 0.023, z - foot[2]));
    }
    // Paw pads: bare leather under the foot.
    if (paw > 0.3 && ny < -0.55 && y < 0.012) {
      color.copy(pad);
      furScale = 0;
    }

    out.r = color.r;
    out.g = color.g;
    out.b = color.b;
    out.furScale = furScale;
  };

  const earColor = (u: number, v: number, front: boolean, _side: number, out: THREE.Color): number => {
    if (front) {
      // A bowl of thin skin, pinkest where the light comes through it and dark
      // down in the ear, with long pale hair from the inner edge and the base
      // thinning out across it.
      const inner = smoothstep(0.62, 0.06, u);
      const outer = smoothstep(0.76, 0.97, u);
      const hair = clamp01(0.1 + inner * (1 - 0.55 * v) + outer * 0.9 + smoothstep(0.5, 0.05, v) * 0.8);
      out.copy(earSkin).multiplyScalar(0.62 + 0.42 * smoothstep(0, 0.55, v));
      out.lerp(light, hair * 0.72);
      return hair;
    }
    out.copy(base);
    if (style.pattern === "mackerel") out.lerp(dark, smoothstep(0.35, 0.95, v) * 0.75 + smoothstep(0.14, 0.02, Math.min(u, 1 - u)) * 0.4);
    else if (style.pattern === "points" || style.pattern === "tuxedo") out.lerp(dark, 0.9);
    else if (style.pattern === "calico") out.lerp(dark, 0.7);
    return 1;
  };

  return { style, paint, earColor };
}
