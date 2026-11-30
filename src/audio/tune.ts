/**
 * The tune that plays under the game, as it is written down: which notes,
 * when, and on what. Nothing here makes a sound; `music.ts` has the
 * instruments.
 *
 * It is a tiptoe in a minor key. A plucked bass walks on one and three, two
 * plucked strings answer on two and four, and a marimba creeps about over
 * the top: eight bars that ask and are answered, the same again with a
 * woodblock keeping count, eight in the major where a glockenspiel finishes
 * the marimba's sentences, and the first eight once more. Then it stops for
 * a while, because nobody wants a tune that never does, and comes back in
 * another key.
 *
 * Bars are written out a quaver at a time, eight places to the bar, with `-`
 * where nothing is played and `+` between notes played together. The quavers
 * are swung: the second of each pair comes late.
 */

export type Part = "bass" | "strings" | "marimba" | "bell" | "block";

export interface TuneNote {
  readonly part: Part;
  /** When, in beats from the start of its bar. */
  readonly at: number;
  /** Which note, as a MIDI number: 69 is the A above middle C. For the block, 1 is its higher voice and 0 its lower. */
  readonly pitch: number;
  /** How hard it is played, 0..1. */
  readonly level: number;
}

export type Chord = "Dm" | "Gm7" | "A7" | "Bb7" | "F" | "C7" | "D7";

/** The notes of each chord, as places in the octave: 0 is C. */
export const CHORD_TONES: Record<Chord, readonly number[]> = {
  Dm: [2, 5, 9],
  Gm7: [7, 10, 2, 5],
  A7: [9, 1, 4, 7],
  Bb7: [10, 2, 5, 8],
  F: [5, 9, 0],
  C7: [0, 4, 7, 10],
  D7: [2, 6, 9, 0],
};

export interface Bar {
  /** The chord the bar stands on; two, where it changes half way through. */
  readonly on: readonly Chord[];
  readonly bass: string;
  readonly strings?: string;
  readonly marimba?: string;
  readonly bell?: string;
  readonly block?: string;
}

export const PARTS: readonly Part[] = ["bass", "strings", "marimba", "bell", "block"];
/** Beats to the bar, and places a bar is written out in. */
export const BEATS = 4;
export const PLACES = 8;
/** Beats a minute: an unhurried walk. */
export const TEMPO = 104;
/** How far through its beat the second quaver of a pair comes: half would be dead straight, two thirds a full lilt. */
export const SWING = 0.64;
export const BEAT_SECONDS = 60 / TEMPO;
export const BAR_SECONDS = BEATS * BEAT_SECONDS;

/** Two plucked strings on two and on four. */
const off = (first: string, second = first): string => `- - ${first} - - - ${second} -`;

const INTRO: readonly Bar[] = [
  { on: ["Dm"], bass: "D3 - - - A2 - - -", block: "- - x - - - o -" },
  { on: ["Dm"], bass: "D3 - - - A2 - - C#3", strings: off("F4+A4"), block: "- - x - - - o -" },
];

/** Asked in four bars, ending in the air on the fifth; answered in four, coming down the last three steps home. */
const A: readonly Bar[] = [
  { on: ["Dm"], bass: "D3 - - - A2 - - -", strings: off("F4+A4"), marimba: "D5 - - F5 E5 - D5 -" },
  { on: ["Dm"], bass: "D3 - - - A2 - F3 F#3", strings: off("F4+A4"), marimba: "A4 - - - - C5 C#5 -" },
  { on: ["Gm7"], bass: "G3 - - - D3 - - -", strings: off("G4+Bb4"), marimba: "D5 - - G5 F5 - D5 -" },
  { on: ["A7"], bass: "A2 - - - E3 - C#3 -", strings: off("G4+C#5"), marimba: "E5 - - C#5 E5 - - -" },
  { on: ["Dm"], bass: "D3 - - - A2 - - -", strings: off("F4+A4"), marimba: "D5 - - F5 E5 - D5 -" },
  { on: ["Bb7"], bass: "Bb2 - - - F3 - - -", strings: off("Ab4+D5"), marimba: "Bb4 - - - - D5 F5 -" },
  { on: ["A7"], bass: "A2 - - - E3 - - -", strings: off("G4+C#5"), marimba: "E5 - C#5 - A4 - G4 -" },
  { on: ["Dm"], bass: "D3 - - - A2 - D3 -", strings: off("F4+A4"), marimba: "F4 - E4 - D4 - - -" },
];

/** The marimba starts something low and plain, and the glockenspiel tumbles in to finish it. */
const B: readonly Bar[] = [
  { on: ["F"], bass: "F3 - - - C3 - - -", strings: off("A4+C5"), marimba: "F4 - A4 - C5 - A4 -" },
  { on: ["F"], bass: "F3 - - - C3 - - -", strings: off("A4+C5"), bell: "- - - - C6 A5 F5 -" },
  { on: ["Gm7"], bass: "G3 - - - D3 - - -", strings: off("G4+Bb4"), marimba: "G4 - Bb4 - D5 - Bb4 -" },
  { on: ["C7"], bass: "C3 - - - G2 - - E3", strings: off("Bb4+E5"), bell: "- - - - Bb5 G5 E5 -" },
  { on: ["F"], bass: "F3 - - - C3 - - -", strings: off("A4+C5"), marimba: "A4 - C5 - F5 - C5 -" },
  { on: ["D7"], bass: "D3 - - - F#3 - - -", strings: off("F#4+C5"), bell: "- - - - F#5 A5 C6 -" },
  // Down the stairs a creak at a time, and back to where it started.
  { on: ["Gm7", "A7"], bass: "G3 - - - A2 - - C#3", strings: off("G4+Bb4", "G4+C#5"), marimba: "Bb5 - G5 - E5 - C#5 -" },
  { on: ["Dm"], bass: "D3 - - - A2 - D3 -", strings: off("F4+A4"), marimba: "D5 - - - - - - -", bell: "- - - - - - D6 -" },
];

/** A last look back round the door. */
const TAG: readonly Bar[] = [
  { on: ["Dm"], bass: "D3 - - - A2 - - -", strings: off("F4+A4"), marimba: "- - - - - C5 C#5 -" },
  { on: ["Dm"], bass: "D3 - - - - - - -", strings: "- - F4+A4 - - - - -", marimba: "D5 - - - - - - -", bell: "- - - - D6 - - -" },
];

/** The whole of it, once through. */
export const NUMBER: readonly Bar[] = [
  ...INTRO,
  ...A,
  ...A.map((bar): Bar => ({ ...bar, block: "- - - x - - - x" })),
  ...B,
  ...A.map((bar, index): Bar => (index === 3 ? { ...bar, bell: "- - - - - - A5 -" } : bar)),
  ...TAG,
];

/** Bars of nothing between one time through and the next. */
export const REST = 10;
/** How far up each time through is played from where it is written, in semitones: round these and back to the first. */
export const KEYS: readonly number[] = [0, 3, -2, 5];

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The MIDI number of a note written as a letter, a sharp or flat if it has one, and its octave: `C#5`, `Bb2`. */
export function pitchOf(name: string): number {
  const written = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!written) throw new Error(`"${name}" is not a note.`);
  const [, letter = "C", bent, octave] = written;
  return 12 * (Number(octave) + 1) + (NAMES[letter] as number) + (bent === "#" ? 1 : bent === "b" ? -1 : 0);
}

/** What one part plays in a bar as written: for each place, the notes struck there. */
export function placesOf(written: string | undefined): readonly (readonly string[])[] {
  if (written === undefined) return [];
  const places = written.trim().split(/\s+/);
  if (places.length !== PLACES) throw new Error(`"${written}" is ${places.length} places long, and a bar has ${PLACES}.`);
  return places.map((place) => (place === "-" ? [] : place.split("+")));
}

/** When a place in the bar comes, in beats: the off-beat ones late. */
export function beatOf(place: number): number {
  return Math.floor(place / 2) + (place % 2 === 1 ? SWING : 0);
}

/** Which time through bar number `index` belongs to, and where in it: past the end of the tune it is one of the bars of rest. */
export function whereOf(index: number): { readonly time: number; readonly bar: number } {
  const round = NUMBER.length + REST;
  return { time: Math.floor(index / round), bar: index % round };
}

/** Everything played in bar number `index`, counting from the first bar there ever was. */
export function barOf(index: number): readonly TuneNote[] {
  const { time, bar } = whereOf(index);
  const written = NUMBER[bar];
  if (!written) return [];
  const key = KEYS[time % KEYS.length] as number;
  const notes: TuneNote[] = [];
  for (const part of PARTS) {
    placesOf(written[part]).forEach((struck, place) => {
      for (const name of struck) {
        // On the beat a shade harder than off it, and the first beat of the bar hardest.
        const level = place === 0 ? 1 : place % 2 === 0 ? 0.88 : 0.72;
        const pitch = part === "block" ? (name === "x" ? 1 : 0) : pitchOf(name) + key;
        notes.push({ part, at: beatOf(place), pitch, level });
      }
    });
  }
  return notes;
}

/** Whoever makes the sounds. */
export interface Band {
  /** @param when on the clock the conductor is told the time by, seconds */
  play(note: TuneNote, when: number): void;
}

/**
 * Hands the band its notes a little before they are due. It is told the
 * time and never asks: so it stops when the clock does, and can be tried
 * with no clock at all.
 */
export class Conductor {
  private bar = 0;
  /** When the next bar not yet handed out begins; below zero when nothing is being played. */
  private due = -1;

  /** @param ahead how far ahead of now it hands notes out, seconds */
  constructor(private readonly band: Band, private readonly ahead = 1.5) {}

  get playing(): boolean {
    return this.due >= 0;
  }

  /** From the top, in a moment. */
  start(now: number): void {
    this.bar = 0;
    this.due = now + 0.2;
  }

  stop(): void {
    this.due = -1;
  }

  /** Call this a few times a second, and more often than `ahead`. */
  pump(now: number): void {
    if (this.due < 0) return;
    // Left unattended for too long, as a tab at the back is: carry on from here, and not in a rush to catch up.
    if (this.due < now) this.due = now + 0.05;
    while (this.due < now + this.ahead) {
      for (const note of barOf(this.bar)) this.band.play(note, this.due + note.at * BEAT_SECONDS);
      this.bar += 1;
      this.due += BAR_SECONDS;
    }
  }
}
