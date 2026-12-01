import { describe, expect, it } from "vitest";
import { chatterBeats } from "../cat/chatter";
import { renderChatter, renderMeow, renderPurr } from "./voice";

/**
 * The cat's voice cannot be listened to here, but what is known about the
 * real thing can be measured: how fast a purr beats and where its sound
 * sits, what note a meow is on, and whether the teeth click when the jaw is
 * seen to shut.
 */

const RATE = 24000;

function rms(samples: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let n = from; n < to; n += 1) sum += (samples[n] as number) ** 2;
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** The strongest repetition rate between `low` and `high` Hz, by autocorrelation of `samples`. */
function strongestRate(samples: Float32Array, rate: number, low: number, high: number): number {
  let best = 0;
  let bestLag = 0;
  for (let lag = Math.floor(rate / high); lag <= Math.ceil(rate / low); lag += 1) {
    let sum = 0;
    for (let n = 0; n + lag < samples.length; n += 1) sum += (samples[n] as number) * (samples[n + lag] as number);
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return rate / bestLag;
}

/** The share of a sound's energy above `cutoff` Hz, by a crude one-pole split. */
function shareAbove(samples: Float32Array, rate: number, cutoff: number): number {
  const k = Math.exp((-2 * Math.PI * cutoff) / rate);
  let low = 0;
  let lowEnergy = 0;
  let all = 0;
  for (const x of samples) {
    low = low * k + x * (1 - k);
    lowEnergy += low * low;
    all += x * x;
  }
  return 1 - lowEnergy / all;
}

describe("the purr", () => {
  it("beats at about 25 Hz, a shade slower breathing in, never on the dot", () => {
    for (const way of ["out", "in"] as const) {
      const purr = renderPurr(RATE, way, 2, 5);
      // The beat is in how loud it is, not in any one note: rectify and smooth to find it.
      const envelope = new Float32Array(purr.length / 8);
      let smooth = 0;
      for (let n = 0; n < purr.length; n += 1) {
        smooth = smooth * 0.97 + Math.abs(purr[n] as number) * 0.03;
        if (n % 8 === 0) envelope[n / 8] = smooth;
      }
      let mean = 0;
      for (const value of envelope) mean += value / envelope.length;
      for (let n = 0; n < envelope.length; n += 1) envelope[n] = (envelope[n] as number) - mean;
      const beat = strongestRate(envelope, RATE / 8, 15, 40);
      expect(beat, way).toBeGreaterThan(way === "out" ? 23.5 : 21.5);
      expect(beat, way).toBeLessThan(way === "out" ? 28 : 26);
    }
  });

  it("is heard mostly in the throat and nose, not as a rumble too low for a laptop to play", () => {
    const purr = renderPurr(RATE, "out", 2, 5);
    // The old purr was noise through a 190 Hz low-pass: little above that.
    expect(shareAbove(purr, RATE, 200)).toBeGreaterThan(0.4);
    // But it is not a hiss either: a closed mouth and fur take the top off.
    expect(shareAbove(purr, RATE, 3000)).toBeLessThan(0.15);
  });

  it("loops without a seam", () => {
    const purr = renderPurr(RATE, "in", 1.3, 9);
    const end = rms(purr, purr.length - 200, purr.length);
    const start = rms(purr, 0, 200);
    expect(Math.abs((purr[0] as number) - (purr[purr.length - 1] as number))).toBeLessThan(0.15);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(0);
  });
});

describe("the meow", () => {
  it("is on a cat's note, rises and falls, and is said a little differently each time", () => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const meow = renderMeow(RATE, 1, 0.8, seed);
      expect(meow).toEqual(renderMeow(RATE, 1, 0.8, seed));
      expect(meow).not.toEqual(renderMeow(RATE, 1, 0.8, seed + 1));
      const at = (share: number): number => {
        const middle = Math.round(meow.length * share);
        return strongestRate(meow.subarray(middle - 1200, middle + 1200), RATE, 300, 1100);
      };
      const top = at(0.32);
      expect(top).toBeGreaterThan(450);
      expect(top).toBeLessThan(850);
      expect(at(0.85)).toBeLessThan(top);
      // Starts and ends in silence, is loudest in the middle.
      const quarter = Math.round(meow.length / 10);
      expect(rms(meow, 0, quarter / 4)).toBeLessThan(rms(meow, quarter * 3, quarter * 5) * 0.4);
      expect(rms(meow, meow.length - quarter / 2, meow.length)).toBeLessThan(rms(meow, quarter * 3, quarter * 5) * 0.2);
    }
  });
});

describe("the chatter", () => {
  it("clicks on the very moments the jaw is seen to shut", () => {
    for (let turn = 1; turn <= 6; turn += 1) {
      const beats = chatterBeats(turn);
      const sound = renderChatter(RATE, beats, turn);
      // Each click is the sharpest change in the sound within a quiver either side of its beat.
      for (const beat of beats) {
        const around = Math.round(0.06 * RATE);
        const at = Math.round(beat * RATE);
        let sharpest = 0;
        let sharpestAt = 0;
        for (let n = at - around; n < at + around; n += 1) {
          const change = Math.abs((sound[n + 1] as number) - (sound[n] as number));
          if (change > sharpest) {
            sharpest = change;
            sharpestAt = n;
          }
        }
        expect(Math.abs(sharpestAt - at) / RATE, `turn ${turn}, beat ${beat}`).toBeLessThan(0.004);
      }
      // And nothing before the jaw starts to move.
      expect(rms(sound, 0, Math.round((beats[0] as number) * RATE * 0.3))).toBe(0);
    }
  });
});
