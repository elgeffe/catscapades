import type { LevelId } from "../world/levels";

/**
 * What the story remembers of how it went: which way each line that could
 * go more than one way did go, what was written on the back of each page,
 * and what name the cat has among other cats. It is carried from each place
 * to the next, and a place reads it when it is set out.
 *
 * It lives in the basket with the cat it happened to (`saves.ts`), which
 * reads it back with `readRecord`.
 */

/** The lines that could go more than one way, and the ways each can go. */
export interface Choices {
  /** The garden: whether a sausage was taken while they were looking the other way, or handed down. */
  sausage?: "stolen" | "given";
  /** The garden: how it went with next door's cat on the fence. */
  neighbour?: "faced" | "friends";
  /** The market: whether the fish was taken or given. */
  fish?: "stolen" | "given";
  /** The rooftops: whether the tom was out-stared or brought his lunch. */
  tom?: "beaten" | "fed";
  /** The night shift: which of the warden's things went for a ride. It decides which way through the pound is open. */
  warden?: "keys" | "torch" | "net";
  /** The pound: who the back door was held for. They are at the campsite in the morning. */
  pound?: "dog" | "parrot" | "rabbits";
  /** The campsite: whether the fox was shut in the bin store, or left a share. A fed fox is on the mountain. */
  fox?: "shut" | "fed";
  /** The high country: what the cat had in its mouth when it sat down on the ranger's desk. It goes home too. */
  keepsake?: "cone" | "feather" | "glove" | "ribbon" | "nothing";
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

export function emptyRecord(): StoryRecord {
  return { choices: {}, finds: {}, name: 0, friends: [] };
}

const WAYS: { readonly [K in keyof Choices]-?: readonly NonNullable<Choices[K]>[] } = {
  sausage: ["stolen", "given"],
  neighbour: ["faced", "friends"],
  fish: ["stolen", "given"],
  tom: ["beaten", "fed"],
  warden: ["keys", "torch", "net"],
  pound: ["dog", "parrot", "rabbits"],
  fox: ["shut", "fed"],
  keepsake: ["cone", "feather", "glove", "ribbon", "nothing"],
};

/** What can go more than one way in each place. */
const CHOICES_OF: Partial<Record<LevelId, readonly (keyof Choices)[]>> = {
  garden: ["sausage", "neighbour"],
  market: ["fish"],
  rooftops: ["tom"],
  night: ["warden"],
  pound: ["pound"],
  campsite: ["fox"],
  high: ["keepsake"],
};

/**
 * A place is being started from the top: whichever way its line went last
 * time is forgotten, and so is the back of its page. What was settled in
 * the places before it stands.
 */
export function beginPlace(record: StoryRecord, level: LevelId): void {
  for (const line of CHOICES_OF[level] ?? []) delete record.choices[line];
  delete record.finds[level];
}

/**
 * Settles lines by hand, from something like "warden:torch,pound:dog": for
 * a link that wants to show a later place as if the earlier ones had gone a
 * particular way. Anything that is not a line and one of its ways is left
 * out.
 */
export function settleChoices(record: StoryRecord, text: string): void {
  for (const part of text.split(",")) {
    const [line, way] = part.split(":");
    const ways = line && (WAYS as Record<string, readonly string[] | undefined>)[line];
    if (ways && way && ways.includes(way)) (record.choices as Record<string, string>)[line as string] = way;
  }
}

/** Makes a record of whatever was kept, leaving out anything that makes no sense. */
export function readRecord(stored: unknown): StoryRecord {
  const record = emptyRecord();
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
  return record;
}
