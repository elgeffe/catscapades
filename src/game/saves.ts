import { isLevelId, LEVEL_ORDER, type LevelId } from "../world/levels";
import type { Progress } from "./progress";
import { emptyRecord, readRecord, type StoryRecord } from "./record";
import { DEFAULT_SETTINGS, tidyName } from "./settings";
import type { Kept, ListState } from "./tasks";

/**
 * Three baskets, each with a cat in it: its name, its coat, how far through
 * the story it has got, and, for each place, how things stood at the last
 * tick on the list.
 *
 * Nothing here knows what is in any place. A checkpoint is the list as it
 * stood, where the cat was last on its feet somewhere safe, and what it had
 * in its mouth; the room itself is tidied up in between (the person, or the
 * morning, has been round). A new place gets all of this for nothing.
 *
 * As with the settings, storage may be missing or full. Then nothing is
 * kept, the game says so once, and plays on.
 */

export const BASKETS = 3;

/** What the cat in a basket looks like and is called. */
export interface CatLook {
  name: string;
  coat: string;
  chonk: number;
}

export interface Checkpoint {
  readonly list: ListState;
  /** The ground under the middle of the cat, the last time it was standing somewhere safe. */
  readonly at: readonly [number, number, number];
  readonly yaw: number;
  /** Which of the place's things it had in its mouth, by where it comes in the place's list of them. */
  readonly carrying: number | null;
  /** Seconds of play so far, and the cost of it: for the card at the end. */
  readonly seconds: number;
  readonly stats: { readonly knocked: number; readonly broken: number; readonly shooed: number; readonly meows: number };
}

export interface Basket extends Progress {
  cat: CatLook;
  /** The last tick in each place, until that place is finished or started again. */
  checkpoints: Partial<Record<LevelId, Checkpoint>>;
  /** What the story remembers of how it went for this cat: which way things went, and what it found. */
  record: StoryRecord;
}

export interface Saves {
  /** Which basket is being played. */
  current: number;
  baskets: (Basket | null)[];
}

const KEY = "catscapades.baskets.v1";
/** What there was before there were baskets: it all goes in the first one. */
const OLD_PROGRESS = "catscapades.progress.v1";
const OLD_SETTINGS = "catscapades.settings.v2";
/** The flat is open from the start, as it always was. */
const OPEN = LEVEL_ORDER.indexOf("flat");

export function newBasket(cat: Partial<CatLook> = {}): Basket {
  return {
    level: "tutorial",
    reached: OPEN,
    cat: { name: cat.name ?? DEFAULT_SETTINGS.name, coat: cat.coat ?? DEFAULT_SETTINGS.coat, chonk: cat.chonk ?? DEFAULT_SETTINGS.chonk },
    checkpoints: {},
    record: emptyRecord(),
  };
}

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === "object" && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function readCat(value: unknown, into: CatLook): CatLook {
  if (!isObject(value)) return into;
  if (typeof value.name === "string") into.name = tidyName(value.name);
  if (typeof value.coat === "string") into.coat = value.coat;
  if (finite(value.chonk)) into.chonk = Math.min(1, Math.max(0, value.chonk));
  return into;
}

function readProgress(value: Loose, into: Progress): void {
  if (finite(value.reached)) into.reached = Math.min(LEVEL_ORDER.length - 1, Math.max(OPEN, Math.floor(value.reached)));
  if (typeof value.level === "string" && isLevelId(value.level) && LEVEL_ORDER.indexOf(value.level) <= into.reached) into.level = value.level;
}

function readCheckpoint(value: unknown): Checkpoint | null {
  if (!isObject(value) || !isObject(value.list) || !Array.isArray(value.list.tasks)) return null;
  const at = value.at;
  if (!Array.isArray(at) || at.length !== 3 || !at.every(finite) || !finite(value.yaw)) return null;
  const tasks = value.list.tasks.filter(isObject).flatMap((task) =>
    typeof task.id === "string" && finite(task.count)
      ? [{ id: task.id, count: task.count, done: task.done === true, hidden: task.hidden === true }]
      : [],
  );
  const stats = isObject(value.stats) ? value.stats : {};
  const count = (name: string): number => (finite(stats[name]) ? Math.max(0, Math.floor(stats[name] as number)) : 0);
  return {
    list: { tasks, kept: Array.isArray(value.list.kept) ? (value.list.kept as Kept[]) : [] },
    at: [at[0], at[1], at[2]],
    yaw: value.yaw,
    carrying: finite(value.carrying) && value.carrying >= 0 ? Math.floor(value.carrying) : null,
    seconds: finite(value.seconds) ? Math.max(0, value.seconds) : 0,
    stats: { knocked: count("knocked"), broken: count("broken"), shooed: count("shooed"), meows: count("meows") },
  };
}

function readBasket(value: unknown): Basket | null {
  if (!isObject(value)) return null;
  const basket = newBasket();
  readProgress(value, basket);
  readCat(value.cat, basket.cat);
  basket.record = readRecord(value.record);
  if (isObject(value.checkpoints)) {
    for (const [level, stored] of Object.entries(value.checkpoints)) {
      const checkpoint = readCheckpoint(stored);
      if (isLevelId(level) && checkpoint) basket.checkpoints[level] = checkpoint;
    }
  }
  return basket;
}

function read(key: string): unknown {
  const raw = window.localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as unknown) : null;
}

export function loadSaves(): Saves {
  const saves: Saves = { current: 0, baskets: Array.from({ length: BASKETS }, () => null) };
  try {
    const stored = read(KEY);
    if (isObject(stored)) {
      if (Array.isArray(stored.baskets)) stored.baskets.slice(0, BASKETS).forEach((basket, index) => (saves.baskets[index] = readBasket(basket)));
      if (finite(stored.current)) saves.current = Math.min(BASKETS - 1, Math.max(0, Math.floor(stored.current)));
    } else {
      // From before there were baskets: the cat and how far it had got go in the first one.
      const progress = read(OLD_PROGRESS);
      const settings = read(OLD_SETTINGS);
      if (isObject(progress) || isObject(settings)) {
        const basket = newBasket();
        if (isObject(progress)) readProgress(progress, basket);
        readCat(settings, basket.cat);
        saves.baskets[0] = basket;
      }
    }
  } catch {
    // No storage, or nonsense in it: three empty baskets, then.
  }
  return saves;
}

/** Writes the baskets down. Returns false if there is nowhere to keep them. */
export function storeSaves(saves: Saves): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(saves));
    return true;
  } catch {
    return false;
  }
}

/** The basket being played, with a new cat put in it if it was empty. */
export function currentBasket(saves: Saves): Basket {
  const basket = saves.baskets[saves.current] ?? newBasket();
  saves.baskets[saves.current] = basket;
  return basket;
}

/** How many lines were ticked at a checkpoint, and out of how many showing. */
export function ticked(checkpoint: Checkpoint): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const task of checkpoint.list.tasks) {
    if (task.hidden) continue;
    total += 1;
    if (task.done) done += 1;
  }
  return { done, total };
}
