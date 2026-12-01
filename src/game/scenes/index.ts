import type { LevelId } from "../../world/levels";
import { garden } from "./garden";
import { market } from "./market";
import { campsite } from "./campsite";
import { high } from "./high";
import { home } from "./home";
import { night } from "./night";
import { pound } from "./pound";
import { rooftops } from "./rooftops";
import { street } from "./street";
import type { Stage } from "./scene";

/**
 * The scene of each place that has one. The house has none: there is
 * nobody in it but the cat and its own person, who has a day of their own.
 */
export const SCENES: Readonly<Partial<Record<LevelId, Stage>>> = { garden, street, market, rooftops, night, pound, campsite, high, home };
