import { describe, expect, it } from "vitest";
import {
  BAR_SECONDS,
  BEATS,
  BEAT_SECONDS,
  CHORD_TONES,
  Conductor,
  KEYS,
  NUMBER,
  PARTS,
  PLACES,
  REST,
  SWING,
  barOf,
  beatOf,
  pitchOf,
  placesOf,
  type Band,
  type Part,
  type TuneNote,
} from "./tune";

/**
 * Nobody here can hear the tune. What can be checked is that it is written
 * the way tunes that sound all right are written: every part in time, every
 * note either belonging to the chord under it or on its way by step to one
 * that does, nothing out of an instrument's reach; and that the conductor
 * hands it out once, in order and in good time.
 */

const pitched: readonly Part[] = ["bass", "strings", "marimba", "bell"];
const melodic: readonly Part[] = ["marimba", "bell"];
const place = (note: TuneNote): number => Math.floor(note.at) * 2 + (note.at % 1 > 0.25 ? 1 : 0);

describe("the tune as written", () => {
  it("reads note names", () => {
    expect(pitchOf("A4")).toBe(69);
    expect(pitchOf("C4")).toBe(60);
    expect(pitchOf("C#5")).toBe(73);
    expect(pitchOf("Bb2")).toBe(46);
    expect(() => pitchOf("H2")).toThrow(/not a note/);
    expect(() => placesOf("D3 - - -")).toThrow(/8/);
  });

  it("is written eight places to the bar in every part, in notes that can be read", () => {
    expect(NUMBER.length).toBe(36);
    for (const bar of NUMBER) {
      expect(bar.on.length === 1 || bar.on.length === 2).toBe(true);
      for (const part of PARTS) {
        const places = placesOf(bar[part]);
        if (bar[part] !== undefined) expect(places.length).toBe(PLACES);
        for (const struck of places) {
          for (const name of struck) {
            if (part === "block") expect(["x", "o"]).toContain(name);
            else expect(Number.isInteger(pitchOf(name))).toBe(true);
          }
        }
      }
    }
  });

  it("swings: what is off the beat comes late, but before the next beat", () => {
    expect(SWING).toBeGreaterThan(0.55);
    expect(SWING).toBeLessThan(0.7);
    for (let at = 0; at < PLACES; at += 1) {
      const beat = beatOf(at);
      expect(beat).toBeGreaterThanOrEqual(0);
      expect(beat).toBeLessThan(BEATS);
      expect(beat % 1).toBeCloseTo(at % 2 === 1 ? SWING : 0, 9);
    }
  });

  it("has every bar standing on its chord: the bass starts on it and the strings play nothing else", () => {
    NUMBER.forEach((bar, index) => {
      const chord = (at: number): readonly number[] => CHORD_TONES[bar.on[at >= PLACES / 2 && bar.on.length > 1 ? 1 : 0] as keyof typeof CHORD_TONES];
      const bass = placesOf(bar.bass);
      expect(bass[0]?.length, `bar ${index} has a bass note on one`).toBe(1);
      expect(chord(0), `bar ${index}: the bass on one`).toContain(pitchOf(bass[0]?.[0] as string) % 12);
      placesOf(bar.strings).forEach((struck, at) => {
        for (const name of struck) expect(chord(at), `bar ${index}: ${name} in the strings`).toContain(pitchOf(name) % 12);
      });
    });
  });

  it("has no note in the tune left hanging: each belongs to its chord, or steps to the next note", () => {
    // The marimba and the glockenspiel between them are one line, handed back and forth.
    const line: { bar: number; at: number; pitch: number; chord: readonly number[] }[] = [];
    NUMBER.forEach((bar, index) => {
      for (let at = 0; at < PLACES; at += 1) {
        for (const part of melodic) {
          for (const name of placesOf(bar[part])[at] ?? []) {
            const chord = CHORD_TONES[bar.on[at >= PLACES / 2 && bar.on.length > 1 ? 1 : 0] as keyof typeof CHORD_TONES];
            line.push({ bar: index, at, pitch: pitchOf(name), chord });
          }
        }
      }
    });
    expect(line.length).toBeGreaterThan(80);
    line.forEach((note, index) => {
      const next = line[index + 1];
      const belongs = note.chord.includes(note.pitch % 12);
      const steps = next !== undefined && Math.abs(next.pitch - note.pitch) <= 2 && next.pitch !== note.pitch;
      expect(belongs || steps, `bar ${note.bar}, place ${note.at}`).toBe(true);
      // The first beat of the bar is not the place to be passing through.
      if (note.at === 0) expect(belongs, `bar ${note.bar} on one`).toBe(true);
    });
  });

  it("keeps every instrument within its reach, in every key it is played in", () => {
    const reach: Record<string, readonly [number, number]> = {
      bass: [pitchOf("F2"), pitchOf("C4")],
      strings: [pitchOf("D4"), pitchOf("A5")],
      marimba: [pitchOf("C4"), pitchOf("F6")],
      bell: [pitchOf("C5"), pitchOf("G6")],
    };
    const round = NUMBER.length + REST;
    for (let time = 0; time < KEYS.length; time += 1) {
      for (let bar = 0; bar < NUMBER.length; bar += 1) {
        for (const note of barOf(time * round + bar)) {
          if (note.part === "block") continue;
          const [low, high] = reach[note.part] as readonly [number, number];
          expect(note.pitch, `${note.part} in bar ${bar}, time ${time}`).toBeGreaterThanOrEqual(low);
          expect(note.pitch, `${note.part} in bar ${bar}, time ${time}`).toBeLessThanOrEqual(high);
        }
      }
    }
  });

  it("never leaps further than an octave within the marimba's own line", () => {
    let last = -1;
    for (const bar of NUMBER) {
      for (const struck of placesOf(bar.marimba)) {
        for (const name of struck) {
          const pitch = pitchOf(name);
          if (last >= 0) expect(Math.abs(pitch - last), name).toBeLessThanOrEqual(12);
          last = pitch;
        }
      }
    }
  });

  it("is played through, stops for a rest, and comes back in another key", () => {
    const round = NUMBER.length + REST;
    for (let bar = 0; bar < NUMBER.length; bar += 1) expect(barOf(bar).length, `bar ${bar}`).toBeGreaterThan(0);
    for (let bar = NUMBER.length; bar < round; bar += 1) expect(barOf(bar)).toEqual([]);
    expect(REST * BAR_SECONDS).toBeGreaterThan(15);
    expect(new Set(KEYS).size).toBe(KEYS.length);
    for (let time = 1; time <= KEYS.length; time += 1) {
      const shift = (KEYS[time % KEYS.length] as number) - (KEYS[0] as number);
      for (const bar of [0, 5, 20, 35]) {
        const first = barOf(bar);
        const again = barOf(time * round + bar);
        expect(again.length).toBe(first.length);
        again.forEach((note, index) => {
          const was = first[index] as TuneNote;
          expect(note.at).toBe(was.at);
          expect(note.part).toBe(was.part);
          expect(note.pitch).toBe(was.part === "block" ? was.pitch : was.pitch + shift);
        });
      }
    }
  });

  it("is sparse: a bar is a dozen notes or so, and no instrument but the strings plays two at once", () => {
    for (let bar = 0; bar < NUMBER.length; bar += 1) {
      const notes = barOf(bar);
      expect(notes.length).toBeLessThanOrEqual(16);
      for (const part of pitched) {
        if (part === "strings") continue;
        const places = notes.filter((note) => note.part === part).map(place);
        expect(new Set(places).size, `${part} in bar ${bar}`).toBe(places.length);
      }
      for (const note of notes) {
        expect(note.level).toBeGreaterThan(0.5);
        expect(note.level).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("the conductor", () => {
  class Listening implements Band {
    readonly heard: { note: TuneNote; when: number; handed: number }[] = [];
    now = 0;
    play(note: TuneNote, when: number): void {
      this.heard.push({ note, when, handed: this.now });
    }
  }

  /** Pumps `conductor` every `every` seconds from `from` until `until`. */
  function run(band: Listening, conductor: Conductor, from: number, until: number, every = 0.2): void {
    for (let now = from; now < until; now += every) {
      band.now = now;
      conductor.pump(now);
    }
  }

  it("hands out nothing until it is started, and then every note once, in good time and in order", () => {
    const band = new Listening();
    const conductor = new Conductor(band);
    run(band, conductor, 0, 1);
    expect(band.heard).toEqual([]);
    expect(conductor.playing).toBe(false);

    conductor.start(1);
    expect(conductor.playing).toBe(true);
    run(band, conductor, 1, 1 + BAR_SECONDS * 12);
    // Twelve bars' worth, give or take what is handed out ahead.
    const bars = Array.from({ length: 12 }, (_, bar) => barOf(bar));
    const expected = bars.flat().length;
    expect(band.heard.length).toBeGreaterThanOrEqual(expected);
    band.heard.slice(0, expected).forEach((heard, index) => {
      let bar = 0;
      let within = index;
      while (within >= (bars[bar] as readonly TuneNote[]).length) {
        within -= (bars[bar] as readonly TuneNote[]).length;
        bar += 1;
      }
      const note = (bars[bar] as readonly TuneNote[])[within] as TuneNote;
      expect(heard.note).toEqual(note);
      expect(heard.when).toBeCloseTo(1.2 + bar * BAR_SECONDS + note.at * BEAT_SECONDS, 9);
      // Never asked for at a time already gone by, and never so far ahead that switching it off would be slow to tell.
      expect(heard.when).toBeGreaterThan(heard.handed);
      expect(heard.when - heard.handed).toBeLessThan(1.5 + BAR_SECONDS + 1e-9);
    });
  });

  it("stops when it is told to, and starts again from the top", () => {
    const band = new Listening();
    const conductor = new Conductor(band);
    conductor.start(0);
    run(band, conductor, 0, 6);
    const before = band.heard.length;
    expect(before).toBeGreaterThan(0);
    conductor.stop();
    run(band, conductor, 6, 12);
    expect(band.heard.length).toBe(before);

    conductor.start(12);
    run(band, conductor, 12, 13);
    const first = band.heard[before] as { note: TuneNote; when: number };
    expect(first.note).toEqual(barOf(0)[0]);
    expect(first.when).toBeCloseTo(12.2, 9);
  });

  it("stops with the clock, and carries on with it", () => {
    const band = new Listening();
    const conductor = new Conductor(band);
    conductor.start(0);
    run(band, conductor, 0, 4);
    const before = band.heard.length;
    // A menu is up: it is asked again and again, and the time is always the same.
    for (let asked = 0; asked < 50; asked += 1) conductor.pump(3.8);
    expect(band.heard.length).toBe(before);
    run(band, conductor, 4, 8);
    expect(band.heard.length).toBeGreaterThan(before);
    const whens = band.heard.map((heard) => heard.when);
    const bars = new Set(whens.map((when) => Math.round((when - 0.2) / BAR_SECONDS - 0.5)));
    expect(bars.size).toBeGreaterThanOrEqual(3);
  });

  it("left unattended, picks up where it is and does not rush to catch up", () => {
    const band = new Listening();
    const conductor = new Conductor(band);
    conductor.start(0);
    run(band, conductor, 0, 3);
    const before = band.heard.length;
    // Half a minute in which nobody asked.
    band.now = 33;
    conductor.pump(33);
    const late = band.heard.slice(before);
    expect(late.length).toBeGreaterThan(0);
    for (const heard of late) expect(heard.when).toBeGreaterThan(33);
    // One bar and whatever of the next falls within reach: not thirteen of them at once.
    expect(late.length).toBeLessThanOrEqual(barOf(2).length + barOf(3).length + barOf(4).length);
  });
});
