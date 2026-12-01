import type { LevelId } from "../../world/levels";
import { market } from "./market";
import type { Stage } from "./scene";

/**
 * The scene of each place that has one. The places of the first chapter
 * have none: there is nobody in them but the cat and its own person.
 */
export const SCENES: Readonly<Partial<Record<LevelId, Stage>>> = { market };
