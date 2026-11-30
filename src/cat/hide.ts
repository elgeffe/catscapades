import { buildBody, type BodyMesh } from "../creature/body-builder";
import { buildCatAnatomy, type CatAnatomy, type CatBuild } from "./anatomy";
import { createCoat, type CatCoat, type CoatStyle } from "./coat";

/**
 * The cat's hide: all of its skin but the ears, grown over its anatomy and
 * painted with its coat.
 *
 * Growing one is the slow part of making a cat: a second or two of sums, with
 * nothing in them that needs a screen. So it is kept here on its own, where
 * another thread can do it (`hide.worker.ts`) while the game carries on, and
 * everything it takes to grow one is a handful of plain values that can be
 * sent there.
 */

export interface HideOrder {
  readonly build: CatBuild;
  readonly coat: CoatStyle;
  /** Skin sample size in metres. Smaller is denser; 0.003 is about 45k vertices. */
  readonly cell: number;
  /** How far bone weights spread through loose skin, in metres. 0 leaves every border hard. */
  readonly relax: number;
}

/** What goes to the thread that grows hides, and what comes back. `id` says which answer is to which question. */
export interface HideRequest {
  readonly id: number;
  readonly order: HideOrder;
}

export interface HideReply {
  readonly id: number;
  readonly hide: BodyMesh;
}

/** True if two builds are the same cat. */
export function sameBuild(a: CatBuild, b: CatBuild): boolean {
  return (Object.keys(a) as (keyof CatBuild)[]).every((key) => a[key] === b[key]);
}

/** A coat cut for one particular cat: the patterns are laid out from its own landmarks. */
export function coatFor(style: CoatStyle, anatomy: CatAnatomy): CatCoat {
  return createCoat(style, anatomy.landmarks, anatomy.landmarks.skull, anatomy.landmarks.headScale);
}

export function growHide(anatomy: CatAnatomy, coat: CatCoat, cell: number, relax: number): BodyMesh {
  return buildBody({
    parts: anatomy.parts,
    boneCount: anatomy.boneCount,
    regionCount: anatomy.regionCount,
    cell,
    smoothing: 2,
    relaxReach: relax,
    coat: coat.paint,
  });
}

/** Grows a hide from nothing but the order for one, which is what the other thread has to go on. */
export function growHideToOrder(order: HideOrder): BodyMesh {
  const anatomy = buildCatAnatomy(order.build);
  return growHide(anatomy, coatFor(order.coat, anatomy), order.cell, order.relax);
}

/** The memory a hide is held in, so that it can be handed from one thread to another and not copied. */
export function hideBuffers(hide: BodyMesh): ArrayBufferLike[] {
  const arrays = [
    hide.positions,
    hide.normals,
    hide.indices,
    hide.skinIndex0,
    hide.skinWeight0,
    hide.skinIndex1,
    hide.skinWeight1,
    hide.colors,
    hide.fur,
    hide.regions,
    hide.furLength,
  ];
  return [...new Set(arrays.map((array) => array.buffer))];
}
