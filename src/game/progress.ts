import { isLevelId, LEVEL_ORDER, type LevelId } from "../world/levels";

/**
 * How far through the story the player has got, kept between visits. As
 * with the settings, storage may be missing: then every visit starts at the
 * beginning, and nothing throws.
 */

export interface Progress {
  /** The place to play next. */
  level: LevelId;
  /** How far along `LEVEL_ORDER` the player may go: the furthest place they have finished the one before. */
  reached: number;
}

const KEY = "catscapades.progress.v1";
/** The flat is open from the start: the lesson before it can be skipped by anybody who would rather find out for themselves. */
const OPEN = LEVEL_ORDER.indexOf("flat");

export function loadProgress(): Progress {
  const progress: Progress = { level: "tutorial", reached: OPEN };
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (typeof stored !== "object" || stored === null) return progress;
    const values = stored as Record<string, unknown>;
    if (typeof values.reached === "number" && Number.isFinite(values.reached)) {
      progress.reached = Math.min(LEVEL_ORDER.length - 1, Math.max(OPEN, Math.floor(values.reached)));
    }
    if (typeof values.level === "string" && isLevelId(values.level) && LEVEL_ORDER.indexOf(values.level) <= progress.reached) progress.level = values.level;
  } catch {
    // No storage, or nonsense in it: from the beginning, then.
  }
  return progress;
}

export function saveProgress(progress: Progress): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Nowhere to keep it.
  }
}

/** `level` has been finished: the one after it is open, and is where to go next. */
export function finished(progress: Progress, level: LevelId): void {
  const next = Math.min(LEVEL_ORDER.length - 1, LEVEL_ORDER.indexOf(level) + 1);
  progress.reached = Math.max(progress.reached, next);
}
