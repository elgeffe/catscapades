import { clamp01, Random } from "../core/math";

/**
 * The cat's voice, worked out sample by sample: the meow, the chatter of its
 * teeth and the purr.
 *
 * These used to be built from Web Audio nodes: an oscillator with a fixed
 * wave for the voice box and band-pass filters for the mouth, or low noise
 * switched on and off for the purr. That cannot do what makes a voice sound
 * like an animal's rather than a synthesiser's: each puff of air through
 * the voice box a little unlike the last, the mouth as a tube whose
 * resonances shape one another, and a nose that is open or shut. So the
 * sound is computed here, into plain arrays, the way speech synthesisers
 * have done it since Klatt (1980): a train of glottal pulses with breath on
 * them, through a cascade of resonators that stand for the vocal tract,
 * with a pole and a zero for the nose. `audio.ts` turns the arrays into
 * buffers and plays them. Nothing here knows about the page, so it can be
 * rendered and measured under vitest.
 *
 * What is known about the real things, and used:
 *
 * - A purr is about 25 Hz, made on the breath going in and the breath going
 *   out, with a hush at the turn. Schötz & Eklund (2011), four cats: about
 *   21 to 27 Hz; each phase half a second to most of a second, the breath
 *   in a little the longer; in three cats of four the breath out a little
 *   higher, and in and out about as loud. Herbst et al. (2023) found that a
 *   cat's larynx purrs at 25 to 30 Hz on its own, with pads of tissue in the
 *   folds weighing them down: each beat is one slap of heavy folds, so it is
 *   a sharp knock that rings in the throat and nose, not a hum. That is
 *   what gives a purr its rattle, and why it is heard on a laptop at all:
 *   most of what is heard is the ringing, hundreds of hertz up, not the 25.
 * - A meow is a voice at about 500 to 700 Hz, rising and falling, with the
 *   mouth going from shut ("m", through the nose) to wide open and rounding
 *   off. A cat's tract is less than half the length of a person's, so its
 *   resonances sit about twice as high. Real voices never hold a note
 *   steady: each period differs a little from the last in length and in
 *   strength (jitter and shimmer), and cats' voices often break into a
 *   rougher mode with every other pulse weaker at their loudest.
 * - Chattering has never been measured (Live Science, 2023: there are no
 *   studies). Heard, it is the jaw quivering with the teeth clicking, and a
 *   thin bleat or twitter squeezed out between the clicks, bird-like.
 */

/** A value that moves through a sound: points of (how far through, 0..1; value), eased from one to the next. */
export type Track = readonly (readonly [at: number, value: number])[];

/** The value of a track this far through, 0..1: cosine-eased between its points, held beyond the ends. */
export function follow(track: Track, at: number): number {
  const first = track[0];
  if (!first) return 0;
  if (at <= first[0]) return first[1];
  for (let index = 1; index < track.length; index += 1) {
    const [toAt, to] = track[index] as Track[number];
    if (at <= toAt) {
      const [fromAt, from] = track[index - 1] as Track[number];
      const t = toAt > fromAt ? (at - fromAt) / (toAt - fromAt) : 1;
      return from + (to - from) * (0.5 - 0.5 * Math.cos(Math.PI * t));
    }
  }
  return (track[track.length - 1] as Track[number])[1];
}

/**
 * A resonance of a tube, after Klatt: two poles, unity gain at 0 Hz, so that
 * resonators in a row shape one another as a real tract's do.
 */
class Resonator {
  private a = 1;
  private b = 0;
  private c = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(private readonly rate: number) {}

  /** Where it rings and how broadly, Hz. */
  tune(frequency: number, bandwidth: number): this {
    const r = Math.exp((-Math.PI * bandwidth) / this.rate);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((2 * Math.PI * Math.min(frequency, this.rate * 0.45)) / this.rate);
    this.a = 1 - this.b - this.c;
    return this;
  }

  run(x: number): number {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** The opposite of a resonator: a notch, as the nose puts in a voice when it is open. */
class Antiresonator {
  private a = 1;
  private b = 0;
  private c = 0;
  private x1 = 0;
  private x2 = 0;

  constructor(private readonly rate: number) {}

  tune(frequency: number, bandwidth: number): this {
    const r = Math.exp((-Math.PI * bandwidth) / this.rate);
    const c = -r * r;
    const b = 2 * r * Math.cos((2 * Math.PI * Math.min(frequency, this.rate * 0.45)) / this.rate);
    const a = 1 - b - c;
    this.a = 1 / a;
    this.b = -b / a;
    this.c = -c / a;
    return this;
  }

  run(x: number): number {
    const y = this.a * x + this.b * this.x1 + this.c * this.x2;
    this.x2 = this.x1;
    this.x1 = x;
    return y;
  }
}

/** Rough Gaussian noise: the sum of a few uniform draws. */
function gauss(random: Random): number {
  return (random.next() + random.next() + random.next() + random.next() - 2) * 1.73;
}

/** Scales a sound so that its loudest sample is `peak`. */
function normalise(samples: Float32Array, peak: number): Float32Array {
  let top = 0;
  for (const value of samples) top = Math.max(top, Math.abs(value));
  if (top > 0) for (let index = 0; index < samples.length; index += 1) samples[index] = (samples[index] as number) * (peak / top);
  return samples;
}

/**
 * Everything the voice box and the tract are doing at one moment of a
 * sound. Tracks run over the length of the sound.
 */
interface Saying {
  readonly seconds: number;
  /** The note, Hz. */
  readonly pitch: Track;
  /** How hard it is voiced, 0..1. */
  readonly level: Track;
  /** Resonances of the tract, Hz. */
  readonly f1: Track;
  readonly f2: Track;
  readonly f3: Track;
  /** How open the nose is, 0..1: shut, its pole and zero cancel; open, "m". */
  readonly nose: Track;
  /** How much breath there is in the voice, 0..1 of it. */
  readonly breath: Track;
  /** How far open the folds stand through each period, 0.4 (a pressed, bright voice) to 0.8 (soft and breathy). */
  readonly open: Track;
  /** How rough the voice goes, 0..1: every other pulse weaker, as in a strained cry. */
  readonly rough?: Track;
  /** How unsteady the note is, as a share of it, period to period. */
  readonly jitter: number;
  readonly seed: number;
}

/**
 * Says something: glottal pulses with breath riding on them, through the
 * nose and a cascade of four mouth resonances, radiated from the lips.
 */
function say(rate: number, s: Saying): Float32Array {
  const length = Math.ceil(s.seconds * rate);
  const out = new Float32Array(length + Math.ceil(0.03 * rate));
  const random = new Random(s.seed);
  const nosePole = new Resonator(rate);
  const noseZero = new Antiresonator(rate);
  const r1 = new Resonator(rate);
  const r2 = new Resonator(rate);
  const r3 = new Resonator(rate);
  const r4 = new Resonator(rate).tune(6200, 900);
  // Breath noise is coloured before it goes in: a throat's turbulence has little bottom to it.
  let hushLow = 0;
  let phase = 0;
  let period = 0;
  let periodLevel = 1;
  let wander = 0;
  let lastFlow = 0;
  let radiated = 0;
  for (let n = 0; n < out.length; n += 1) {
    const at = Math.min(1, n / length);
    if (n % 32 === 0) {
      const open = follow(s.nose, at);
      // The nose's own resonance, and the notch it makes in the mouth's sound, which slides up and away
      // from it as the nose opens: shut, the two lie on top of each other and cancel.
      nosePole.tune(620, 110);
      noseZero.tune(620 + open * 1150, 110 + open * 140);
      r1.tune(follow(s.f1, at), 90 + follow(s.f1, at) * 0.08);
      r2.tune(follow(s.f2, at), 140 + follow(s.f2, at) * 0.04);
      r3.tune(follow(s.f3, at), 260);
    }
    const level = n < length ? follow(s.level, at) : 0;
    // A new period: how long and how strong, never quite as the last.
    if (phase >= 1 || n === 0) {
      phase -= Math.floor(phase);
      wander = wander * 0.9 + gauss(random) * 0.1;
      period += 1;
      const rough = s.rough ? follow(s.rough, at) : 0;
      periodLevel = (1 + gauss(random) * 0.06) * (period % 2 === 0 ? 1 - rough * 0.5 : 1);
    }
    const pitch = follow(s.pitch, at) * (1 + wander * s.jitter * 2.5 + gauss(random) * s.jitter * 0.3);
    phase += pitch / rate;
    // Rosenberg's pulse: the folds part slowly and slap shut, then stay shut for the rest of the period.
    const openShare = follow(s.open, at);
    const rise = openShare * 0.62;
    let flow = 0;
    if (phase < rise) flow = 0.5 - 0.5 * Math.cos((Math.PI * phase) / rise);
    else if (phase < openShare) flow = Math.cos((0.5 * Math.PI * (phase - rise)) / (openShare - rise));
    flow *= periodLevel * level;
    // What the ear gets is the change in flow, its sharpest at the slap.
    const pulse = (flow - lastFlow) * 40;
    lastFlow = flow;
    // Breath: turbulence that is loudest while the folds are open.
    const raw = random.signed();
    hushLow = hushLow * 0.6 + raw * 0.4;
    const hush = (raw - hushLow) * level * follow(s.breath, at) * (0.35 + flow * 1.3) * 0.9;
    let y = noseZero.run(pulse + hush);
    y = nosePole.run(y);
    y = r1.run(y);
    y = r2.run(y);
    y = r3.run(y);
    y = r4.run(y);
    // Out through the lips, which lift the top end.
    out[n] = y - radiated * 0.9;
    radiated = y;
  }
  return out;
}

/**
 * A meow, "m-ee-ah-ow". `loudness` 0..1 (under 0.6 it is the muffled one a
 * cat makes round something in its mouth); `seconds` is how long the mouth
 * is seen to take over it. The same `seed` says it the same way.
 */
export function renderMeow(rate: number, loudness: number, seconds: number, seed: number): Float32Array {
  const random = new Random(seed ^ 0x6d656f77);
  const small = loudness < 0.6;
  const base = random.range(520, 640) * (small ? 1.15 : 1);
  const peakAt = random.range(0.25, 0.36);
  const fall = random.range(0.62, 0.74);
  // Some meows go up again at the very end, like a question.
  const asks = !small && random.chance(0.25);
  const pitch: Track = asks
    ? [[0, base * 0.8], [peakAt, base * 1.14], [0.7, base * 0.92], [0.92, base * 1.0], [1, base * 0.9]]
    : [[0, base * 0.78], [0.12, base * 0.92], [peakAt, base * 1.16], [0.62, base], [1, base * fall]];
  if (small) {
    // Mouth all but shut: through the nose, "mrrm", with a little lift.
    return normalise(say(rate, {
      seconds,
      seed,
      pitch,
      level: [[0, 0], [0.08, 0.5], [0.35, 1], [0.75, 0.75], [1, 0]],
      f1: [[0, 520], [0.4, 700], [1, 560]],
      f2: [[0, 1900], [0.4, 2200], [1, 1700]],
      f3: [[0, 3600]],
      nose: [[0, 1], [0.4, 0.7], [1, 1]],
      breath: [[0, 0.25], [1, 0.4]],
      open: [[0, 0.62], [0.4, 0.55], [1, 0.7]],
      jitter: 0.012,
    }), 0.5);
  }
  // A strained cry at the top of a loud one: a few cats' voices break there.
  const strain = random.range(0, 0.55);
  return normalise(say(rate, {
    seconds,
    seed,
    pitch,
    level: [[0, 0], [0.05, 0.25], [0.16, 0.6], [0.4, 1], [0.7, 0.75], [0.9, 0.35], [1, 0]],
    // "m": shut, through the nose. "ee": opening with the tongue high. "ah": wide. "ow": rounding and shutting.
    f1: [[0, 500], [0.1, 560], [0.22, 900], [0.42, 1350], [0.7, 1050], [1, 640]],
    f2: [[0, 2300], [0.12, 3300], [0.28, 2900], [0.45, 2300], [0.75, 1850], [1, 1500]],
    f3: [[0, 4200], [0.45, 4400], [1, 3800]],
    nose: [[0, 1], [0.1, 0.85], [0.24, 0.15], [0.8, 0.1], [1, 0.4]],
    breath: [[0, 0.15], [0.4, 0.08], [0.85, 0.2], [1, 0.5]],
    open: [[0, 0.65], [0.4, 0.48], [0.8, 0.58], [1, 0.75]],
    rough: [[0, 0], [peakAt - 0.08, 0], [peakAt + 0.05, strain], [0.62, 0], [1, 0]],
    jitter: 0.009,
  }), 0.7);
}

/**
 * A burst of chattering, its teeth meeting at `beats` (seconds from the
 * start; see `chatterBeats`). Before each meeting the jaw has dropped a
 * little, and a thin "ek" is squeezed out, cut off as the teeth shut on it:
 * the first of each volley is the clearest, almost a twitter, and they fade
 * to breath and clicks as the volley goes on. Each meeting is a click: a
 * tick of tooth on tooth up top and a small knock of jaw below.
 */
export function renderChatter(rate: number, beats: readonly number[], seed: number): Float32Array {
  const random = new Random(seed ^ 0x63686174);
  const end = (beats[beats.length - 1] ?? 0) + 0.15;
  const out = new Float32Array(Math.ceil(end * rate));
  const pitch = random.range(760, 900);
  let voiced = 1;
  beats.forEach((beat, index) => {
    const fresh = index === 0 || beat - (beats[index - 1] as number) > 0.2;
    voiced = fresh ? random.range(0.8, 1) : voiced * random.range(0.5, 0.75);
    if (voiced > 0.15) {
      const seconds = random.range(0.05, 0.075);
      const note = pitch * random.range(0.94, 1.06);
      // The first of a volley goes up at the end: a twitter, not a bleat.
      const lift = fresh ? random.range(1.15, 1.3) : random.range(1.0, 1.08);
      const ek = say(rate, {
        seconds,
        seed: seed + index * 7919,
        pitch: [[0, note * 0.92], [0.6, note * lift], [1, note * lift * 0.97]],
        // Cut short where the teeth meet: it ends at full voice.
        level: [[0, 0], [0.2, 0.8], [0.9, 1], [1, 0.2]],
        f1: [[0, 600], [0.5, 950], [1, 700]],
        f2: [[0, 2500], [1, 2900]],
        f3: [[0, 4300]],
        nose: [[0, 0.5], [0.5, 0.2], [1, 0.3]],
        breath: fresh ? [[0, 0.4], [1, 0.25]] : [[0, 0.7], [1, 0.5]],
        open: [[0, 0.6], [1, 0.5]],
        jitter: 0.02,
      });
      normalise(ek, 1);
      const from = Math.round((beat - seconds) * rate);
      const loud = voiced * 0.8;
      // The tail the resonators would ring on is cut too: the teeth have shut on it.
      const keep = Math.round(seconds * rate) + Math.round(0.004 * rate);
      for (let n = 0; n < keep && n < ek.length; n += 1) {
        const at = from + n;
        if (at < 0 || at >= out.length) continue;
        const fade = n > keep - 0.004 * rate ? (keep - n) / (0.004 * rate) : 1;
        out[at] = (out[at] as number) + (ek[n] as number) * loud * fade;
      }
    }
    click(out, rate, beat, random, 0.25 + random.next() * 0.15);
    // Now and then the tongue comes off the teeth with a softer, wetter tick as the jaw drops again.
    if (random.chance(0.4)) click(out, rate, beat + random.range(0.025, 0.045), random, 0.08);
  });
  return normalise(out, 0.45);
}

/** Teeth meeting: a bright tick and a small hollow knock, both over in a hundredth of a second. */
function click(out: Float32Array, rate: number, time: number, random: Random, strength: number): void {
  const tooth1 = new Resonator(rate).tune(random.range(3000, 3800), 700);
  const tooth2 = new Resonator(rate).tune(random.range(5200, 6400), 1200);
  const knock = new Resonator(rate).tune(random.range(650, 900), 220);
  const from = Math.round(time * rate);
  const span = Math.round(0.018 * rate);
  let last = 0;
  for (let n = 0; n < span; n += 1) {
    const at = from + n;
    if (at < 0 || at >= out.length) continue;
    // An impulse, and a few milliseconds of grit after it.
    const grit = n < 0.004 * rate ? random.signed() * Math.exp(-n / (0.0012 * rate)) : 0;
    const kick = n === 0 ? 1 : n === 1 ? -0.7 : 0;
    const x = kick * 3 + grit * 0.6;
    const high = tooth1.run(x) * 0.5 + tooth2.run(x) * 0.35;
    const low = knock.run(kick * 2);
    // High-pass the tick so it is a tick, not a thump.
    const bright = high - last;
    last = high;
    out[at] = (out[at] as number) + (bright * 1.2 + low * 0.25) * strength;
  }
}

/** The way the breath is going for a purr. */
export type PurrWay = "out" | "in";

/**
 * A stretch of purring that loops without a seam, made on the breath going
 * one way. Each beat of the voice box is a slap of heavy folds: a knock,
 * then a rattle of breath while they are apart, rung through the throat
 * and nose. No two beats are alike in strength or spacing, and now and then
 * the folds flutter and make a weaker second knock within one beat.
 * Breathing in, the beat is a shade slower and rougher and the voice
 * thinner, as it is in most cats.
 */
export function renderPurr(rate: number, way: PurrWay, seconds: number, seed: number): Float32Array {
  const random = new Random(seed ^ (way === "out" ? 0x70757272 : 0x7075726e));
  const length = Math.round(seconds * rate);
  const beat = way === "out" ? 25.5 : 23.5;
  // Where each knock lands, and how hard: rendered round in a ring, so that the loop has no seam.
  const knocks: { at: number; strength: number; rattle: number }[] = [];
  let time = random.next() * 0.01;
  let wander = 0;
  while (time < seconds) {
    wander = wander * 0.85 + gauss(random) * 0.15;
    const strength = clamp01(0.75 + gauss(random) * 0.13);
    knocks.push({ at: time, strength, rattle: random.range(0.6, 1) });
    if (random.chance(way === "in" ? 0.35 : 0.2)) knocks.push({ at: time + random.range(0.4, 0.55) / beat, strength: strength * random.range(0.2, 0.45), rattle: 0.5 });
    time += (1 / beat) * (1 + wander * 0.06 + gauss(random) * 0.025);
  }
  // A fold slap is near enough an impulse; the rattle is breath let through while they are apart.
  const source = new Float32Array(length);
  for (const knock of knocks) {
    const from = Math.round(knock.at * rate);
    const open = Math.round((0.7 / beat) * rate);
    const slap = Math.round(0.005 * rate);
    for (let n = 0; n < open; n += 1) {
      const index = (from + n) % length;
      // The slap is soft-edged, a few milliseconds: heavy folds, not a click. Air pushed one way and drawn
      // back, so it moves no air overall and leaves no thump of its own.
      const kick = n < slap ? Math.sin((2 * Math.PI * n) / slap) : 0;
      // While they are apart the breath rattles through, dying away as they swing back.
      const envelope = (1 - Math.exp(-n / (0.0015 * rate))) * Math.exp(-n / (0.014 * rate)) * (1 - n / open);
      source[index] = (source[index] as number) + knock.strength * (kick * 0.5 + random.signed() * envelope * knock.rattle * (way === "in" ? 5 : 4));
    }
  }
  // Rung through the body, throat and nose, twice round the ring so that what rings over the seam is there.
  const chest = new Resonator(rate).tune(way === "out" ? 110 : 120, 70);
  const throat = new Resonator(rate).tune(way === "out" ? 330 : 380, 160);
  const nose = new Resonator(rate).tune(way === "out" ? 900 : 1050, 300);
  const nostril = new Resonator(rate).tune(2400, 600);
  const out = new Float32Array(length);
  // Fur, flesh and a closed mouth take the top off it.
  const muffle = Math.exp((-2 * Math.PI * 1800) / rate);
  let soft1 = 0;
  let soft2 = 0;
  for (let lap = 0; lap < 2; lap += 1) {
    for (let n = 0; n < length; n += 1) {
      const x = source[n] as number;
      const low = chest.run(x);
      const mid = throat.run(x);
      const high = nose.run(x);
      const air = nostril.run(x);
      const mixed = low * 0.5 + mid * 1.0 + high * (way === "out" ? 0.5 : 0.4) + air * (way === "out" ? 0.15 : 0.22);
      soft1 = soft1 * muffle + mixed * (1 - muffle);
      soft2 = soft2 * muffle + soft1 * (1 - muffle);
      if (lap === 1) out[n] = soft2 + air * 0.05;
    }
  }
  return normalise(out, 0.6);
}
