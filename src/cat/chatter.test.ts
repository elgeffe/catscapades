import { describe, expect, it } from "vitest";
import { chatterBeats, chatterJaw, chatterLength } from "./chatter";

/**
 * Chattering as it was first made went like a sewing machine: eleven times
 * a second, steadily, with the mouth opening a good way each time. These
 * hold it to what a cat does.
 */

describe("a cat chattering its teeth", () => {
  it("clicks in short volleys at about seven a second, with a catch of breath between them", () => {
    for (let turn = 1; turn <= 40; turn += 1) {
      const beats = chatterBeats(turn);
      expect(beats).toEqual(chatterBeats(turn));
      const volleys: number[][] = [[]];
      beats.forEach((beat, index) => {
        const gap = index === 0 ? 0 : beat - (beats[index - 1] as number);
        expect(gap, `turn ${turn}`).toBeGreaterThanOrEqual(0);
        if (gap > 0.2) volleys.push([]);
        else if (index > 0) {
          // Between six and eight a second, and never a steady beat.
          expect(gap).toBeGreaterThan(1 / 8);
          expect(gap).toBeLessThan(1 / 6);
        }
        (volleys[volleys.length - 1] as number[]).push(beat);
      });
      expect(volleys.length).toBeGreaterThanOrEqual(2);
      expect(volleys.length).toBeLessThanOrEqual(3);
      for (const volley of volleys) {
        expect(volley.length).toBeGreaterThanOrEqual(3);
        expect(volley.length).toBeLessThanOrEqual(5);
      }
      expect(chatterLength(beats)).toBeGreaterThan(beats[beats.length - 1] as number);
      expect(chatterLength(beats)).toBeLessThan(2.8);
    }
    // No two bursts running go the same way.
    for (let turn = 1; turn < 40; turn += 1) expect(chatterBeats(turn)).not.toEqual(chatterBeats(turn + 1));
  });

  it("barely opens its mouth, has its teeth together at each click, and nothing about it is sudden", () => {
    for (let turn = 1; turn <= 12; turn += 1) {
      const beats = chatterBeats(turn);
      const length = chatterLength(beats);
      expect(chatterJaw(beats, 0)).toBe(0);
      let widest = 0;
      let fastest = 0;
      let last = 0;
      const STEP = 1 / 600;
      for (let time = 0; time <= length; time += STEP) {
        const open = chatterJaw(beats, time);
        widest = Math.max(widest, open);
        fastest = Math.max(fastest, Math.abs(open - last) / STEP);
        last = open;
      }
      // A yawn is 1 and a meow 0.85. The first way of doing this reached 0.44, at up to 23 a second.
      expect(widest).toBeGreaterThan(0.15);
      expect(widest).toBeLessThan(0.22);
      expect(fastest).toBeLessThan(8);
      beats.forEach((beat, index) => {
        expect(chatterJaw(beats, beat), `click ${index}`).toBeLessThan(0.06);
        // And it has dropped between one click and the next, where the next comes straight after.
        const next = beats[index + 1];
        if (next !== undefined && next - beat < 0.2) {
          let dropped = 0;
          for (let time = beat; time < next; time += 0.005) dropped = Math.max(dropped, chatterJaw(beats, time));
          expect(dropped).toBeGreaterThan(0.17);
        }
      });
    }
  });
});
