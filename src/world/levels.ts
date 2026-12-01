import type { Physics } from "../physics/physics";
import { buildCampsite } from "./campsite";
import { buildGarden } from "./garden";
import { buildGym } from "./gym";
import { buildHigh } from "./high";
import { buildHome } from "./home";
import { buildLevel, type Level } from "./level";
import { buildMarket } from "./market";
import { buildNight } from "./night";
import { buildPound } from "./pound";
import { buildRooftops } from "./rooftops";
import { buildStreet } from "./street";

/**
 * The places the game is played in, in the order the story visits them.
 * Each is built by a file of its own, and that file is the only one that
 * knows where things are there.
 */

export type LevelId = "tutorial" | "flat" | "garden" | "street" | "market" | "rooftops" | "night" | "pound" | "campsite" | "high" | "home";

export const LEVEL_ORDER: readonly LevelId[] = ["tutorial", "flat", "garden", "street", "market", "rooftops", "night", "pound", "campsite", "high", "home"];

export function isLevelId(value: string | null): value is LevelId {
  return value !== null && (LEVEL_ORDER as readonly string[]).includes(value);
}

export interface Place {
  build(physics: Physics, visual?: boolean): Level;
  /** Whether the person is about. */
  readonly human: boolean;
  /** What there is to hunt, if anything. */
  readonly fly: "fly" | "bird" | false;
}

export const PLACES: Readonly<Record<LevelId, Place>> = {
  // The spare room first thing in the morning, before anybody else is up.
  tutorial: { build: buildGym, human: false, fly: false },
  flat: { build: buildLevel, human: true, fly: "fly" },
  garden: { build: buildGarden, human: true, fly: "bird" },
  street: { build: buildStreet, human: false, fly: false },
  // The city. Nobody lives in any of it: who is about is a matter for each place's scene (`src/game/scenes`).
  market: { build: buildMarket, human: false, fly: false },
  rooftops: { build: buildRooftops, human: false, fly: false },
  night: { build: buildNight, human: false, fly: false },
  // The way home. Nobody here is the cat's.
  pound: { build: buildPound, human: false, fly: false },
  campsite: { build: buildCampsite, human: false, fly: false },
  high: { build: buildHigh, human: false, fly: false },
  // Home again. The person is asleep on the sofa, and is the scene's, not the house's.
  home: { build: buildHome, human: false, fly: false },
};
