import { clamp01, Random } from "../core/math";

/**
 * The rhythm of a cat chattering its teeth at something it cannot reach.
 *
 * It is not a steady rattle. The jaw quivers in short volleys, a few clicks
 * each at about seven a second, with a catch of breath between one volley
 * and the next, and no two bursts go quite alike. The movement is small and
 * tight: the mouth barely opens, and snaps to.
 *
 * What is seen (the jaw) and what is heard (a click as the teeth meet) are
 * both worked out from the same list of moments, so that they keep time.
 */

/** How far the mouth is open between clicks, and how much further it drops before each, as `Cat.mouthOpen` has it. */
const REST = 0.05;
const DROP = 0.15;
/** The longest the jaw takes over one stroke, seconds: after a pause it does not hang open waiting for the next. */
const STROKE = 0.15;
/** How long before its first click a burst begins, and how long after its last it is over, seconds. */
const LEAD = 0.18;
const TAIL = 0.12;
/** How long the mouth takes to part at the start of a burst, seconds. */
const PART = 0.06;

/**
 * The moments the teeth meet in one burst, seconds from its start. `turn`
 * says which burst this is: each has its own rhythm, and the same one every
 * time it is asked for.
 */
export function chatterBeats(turn: number): number[] {
  const random = new Random(0x51ed270b ^ Math.imul(turn + 1, 0x9e3779b1));
  const beats: number[] = [];
  const volleys = random.chance(0.4) ? 3 : 2;
  let time = LEAD;
  for (let volley = 0; volley < volleys; volley += 1) {
    const clicks = 3 + Math.floor(random.next() * 3);
    for (let click = 0; click < clicks; click += 1) {
      beats.push(time);
      time += random.range(0.125, 0.158);
    }
    time += random.range(0.1, 0.24);
  }
  return beats;
}

/** How long a burst with these beats lasts, seconds. */
export function chatterLength(beats: readonly number[]): number {
  return (beats[beats.length - 1] ?? 0) + TAIL;
}

/**
 * How far the mouth is open `time` seconds into a burst whose clicks come at
 * `beats`: all but shut at each click, dropping a little way after it, and
 * snapping to for the next quicker than it dropped.
 */
export function chatterJaw(beats: readonly number[], time: number): number {
  const rest = REST * clamp01(time / PART);
  let before = -Infinity;
  for (const beat of beats) {
    if (beat < time) {
      before = beat;
      continue;
    }
    const from = Math.max(before, beat - STROKE);
    if (time <= from) return rest;
    const through = clamp01((time - from) / (beat - from));
    return rest + DROP * Math.sin(Math.PI * Math.pow(through, 1.5));
  }
  return rest;
}
