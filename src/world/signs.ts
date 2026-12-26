import * as THREE from "three";
import type { Builder } from "./builder";

/**
 * Anything with words on it: shop fronts, street names, number plates, the
 * side of a van. Each is a flat board with its lettering painted on, and is
 * only ever there to be looked at.
 */

export interface SignOptions {
  readonly ink?: number;
  readonly paper?: number;
  /** A line round the edge, in the colour of the lettering. */
  readonly border?: boolean;
  readonly font?: "serif" | "sans" | "hand";
  /** Words with nothing behind them, for what is painted straight on to a thing. */
  readonly bare?: boolean;
  readonly bold?: boolean;
  /** Lit from inside, as a shop sign is after dark. */
  readonly lit?: boolean;
}

const FACES = {
  serif: "Georgia, 'Times New Roman', 'DejaVu Serif', serif",
  sans: "'Helvetica Neue', Arial, 'DejaVu Sans', sans-serif",
  hand: "'Comic Sans MS', 'Segoe Print', 'Bradley Hand', cursive",
} as const;

const css = (colour: number): string => `#${colour.toString(16).padStart(6, "0")}`;

/** A board with words on it, one line for each `\n`. It faces +z of the frame it is put up in. */
export function sign(b: Builder, words: string, at: readonly [number, number, number], width: number, height: number, options: SignOptions = {}, turn = 0): void {
  if (!b.visual || typeof document === "undefined") return;
  const paper = options.paper ?? 0xf3efe7;
  const ink = options.ink ?? 0x22252a;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1024 / width, 256 / height, 900);
  canvas.width = Math.max(16, Math.round(width * scale));
  canvas.height = Math.max(16, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  // What shows at the edges of bare lettering is the paper colour thinned to nothing.
  context.fillStyle = options.bare ? `${css(ink)}02` : css(paper);
  context.fillRect(0, 0, w, h);
  context.fillStyle = css(ink);
  context.strokeStyle = css(ink);
  if (options.border) {
    context.lineWidth = Math.max(2, h * 0.02);
    context.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
  }
  context.textAlign = "center";
  context.textBaseline = "middle";
  const lines = words.split("\n");
  const row = (h * (options.border ? 0.74 : 0.9)) / lines.length;
  lines.forEach((line, index) => {
    let size = row * 0.8;
    const face = (): string => `${options.bold === false ? "" : "bold "}${size}px ${FACES[options.font ?? "sans"]}`;
    context.font = face();
    const wide = context.measureText(line).width;
    const room = w * (options.border ? 0.86 : 0.94);
    if (wide > room) size *= room / wide;
    context.font = face();
    context.fillText(line, w / 2, h / 2 + (index - (lines.length - 1) / 2) * row + size * 0.05);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const material = options.lit
    ? new THREE.MeshBasicMaterial({ map: texture })
    : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.62, transparent: options.bare === true, polygonOffset: true, polygonOffsetFactor: -1 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.receiveShadow = true;
  mesh.name = "sign";
  b.add(mesh, new THREE.Matrix4().makeRotationY(turn).setPosition(at[0], at[1], at[2]));
}
