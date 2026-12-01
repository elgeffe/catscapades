import { LEVEL_ORDER, type LevelId } from "../world/levels";

/**
 * How far through the story a cat has got. Each basket keeps one of these
 * (see `saves.ts`).
 */

export interface Progress {
  /** The place to play next. */
  level: LevelId;
  /** How far along `LEVEL_ORDER` the player may go: the furthest place they have finished the one before. */
  reached: number;
}

/** `level` has been finished: the one after it is open, and is where to go next. */
export function finished(progress: Progress, level: LevelId): void {
  const next = Math.min(LEVEL_ORDER.length - 1, LEVEL_ORDER.indexOf(level) + 1);
  progress.reached = Math.max(progress.reached, next);
}
