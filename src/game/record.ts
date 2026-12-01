import type { LevelId } from "../world/levels";

/**
 * What the story remembers of how it went: which way each line that could
 * go more than one way did go, what was written on the back of each page,
 * and what name the cat has among other cats. It is carried from each place
 * to the next, and a place reads it when it is set out.
 *
 * It is kept apart from how far the player has got (`progress.ts`), and like
 * that it must survive there being nowhere to keep it.
 */

/** The lines that could go more than one way, and the ways each can go. */
export interface Choices {
  /** The market: whether the fish was taken or given. */
  fish?: "stolen" | "given";
  /** The rooftops: whether the tom was out-stared or brought his lunch. */
  tom?: "beaten" | "fed";
  /** The night shift: which of the warden's things went for a ride. It decides which way through the pound is open. */
  warden?: "keys" | "torch" | "net";
}

export interface StoryRecord {
  choices: Choices;
  /** What has been found off the page, by place. */
  finds: Partial<Record<LevelId, string[]>>;
  /**
   * The cat's name among cats: below nothing for one that faces others down,
   * above it for one that makes friends. Word gets round.
   */
  name: number;
  /** The cats it has made friends of, by what the game calls them. */
  friends: string[];
}

const KEY = "catscapades.record.v1";

export function emptyRecord(): StoryRecord {
  return { choices: {}, finds: {}, name: 0, friends: [] };
}

const WAYS: { readonly [K in keyof Choices]-?: readonly NonNullable<Choices[K]>[] } = {
  fish: ["stolen", "given"],
  tom: ["beaten", "fed"],
  warden: ["keys", "torch", "net"],
};

export function loadRecord(): StoryRecord {
  const record = emptyRecord();
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    if (typeof stored !== "object" || stored === null) return record;
    const values = stored as Record<string, unknown>;
    const choices = (typeof values.choices === "object" && values.choices !== null ? values.choices : {}) as Record<string, unknown>;
    for (const [line, ways] of Object.entries(WAYS)) {
      const way = choices[line];
      if (typeof way === "string" && (ways as readonly string[]).includes(way)) (record.choices as Record<string, string>)[line] = way;
    }
    const finds = (typeof values.finds === "object" && values.finds !== null ? values.finds : {}) as Record<string, unknown>;
    for (const [level, found] of Object.entries(finds)) {
      if (Array.isArray(found)) record.finds[level as LevelId] = found.filter((entry): entry is string => typeof entry === "string");
    }
    if (typeof values.name === "number" && Number.isFinite(values.name)) record.name = Math.max(-5, Math.min(5, Math.round(values.name)));
    if (Array.isArray(values.friends)) record.friends = values.friends.filter((entry): entry is string => typeof entry === "string");
  } catch {
    // No storage, or nonsense in it: nothing is remembered, then.
  }
  return record;
}

export function saveRecord(record: StoryRecord): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    // Nowhere to keep it.
  }
}
