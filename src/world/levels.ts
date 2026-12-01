import type { Physics } from "../physics/physics";
import { buildGarden } from "./garden";
import { buildLevel, type Level } from "./level";
import { buildStreet } from "./street";

/**
 * The places the game is played in, in the order the story visits them.
 * Each is built by a file of its own, and that file is the only one that
 * knows where things are there.
 */

export type LevelId = "tutorial" | "flat" | "garden" | "street";

export const LEVEL_ORDER: readonly LevelId[] = ["tutorial", "flat", "garden", "street"];

export function isLevelId(value: string | null): value is LevelId {
  return value !== null && (LEVEL_ORDER as readonly string[]).includes(value);
}

export interface Place {
  build(physics: Physics, visual?: boolean): Level;
  /** Whether the person is about. */
  readonly human: boolean;
  readonly fly: boolean;
}

export const PLACES: Readonly<Record<LevelId, Place>> = {
  // The flat first thing in the morning, before anybody else is up: the same rooms, and nobody to mind.
  tutorial: { build: buildLevel, human: false, fly: false },
  flat: { build: buildLevel, human: true, fly: true },
  garden: { build: buildGarden, human: true, fly: true },
  street: { build: buildStreet, human: false, fly: false },
};
