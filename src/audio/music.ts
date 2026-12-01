import { Conductor, type Band, type Part, type TuneNote } from "./tune";

/**
 * The band that plays the tune in `tune.ts`: five instruments, each no more
 * than a few sine and triangle waves that are struck and die away, in a
 * small room. Nothing is held on and nothing is bright, which is what keeps
 * it underneath the game's own noises.
 */

/** How loud the whole band is. Set by measurement: see `npm run listen -- music 30`. */
const LEVEL = 0.07;
/** How loud each player is among the others, and where it sits from left (-1) to right (1). */
const MIX: Record<Part, { readonly level: number; readonly pan: number }> = {
  bass: { level: 0.6, pan: 0 },
  strings: { level: 0.26, pan: -0.35 },
  marimba: { level: 0.5, pan: 0.15 },
  bell: { level: 0.24, pan: 0.4 },
  block: { level: 0.3, pan: -0.15 },
};
/** How much of the band is heard off the walls of its room. */
const ROOM = 0.2;

/** Everything set going since the music was last switched on: so that switching it off stops all of that, and none of what comes after. */
interface Stage {
  readonly out: GainNode;
  readonly parts: Record<Part, AudioNode>;
}

export class Music implements Band {
  private readonly bus: GainNode;
  private readonly room: ConvolverNode;
  private readonly conductor = new Conductor(this);
  private stage: Stage | null = null;
  private left: Stage | null = null;

  /** @param noise white noise to cut the knock of a mallet from */
  constructor(private readonly context: BaseAudioContext, destination: AudioNode, private readonly noise: AudioBuffer) {
    this.bus = context.createGain();
    this.bus.gain.value = LEVEL;
    this.bus.connect(destination);
    this.room = context.createConvolver();
    this.room.buffer = echo(context);
    this.room.connect(this.bus);
  }

  get on(): boolean {
    return this.stage !== null;
  }

  /** Strikes up from the top, or stops. */
  setOn(on: boolean): void {
    if (on === this.on) return;
    const now = this.context.currentTime;
    if (on) {
      // Whatever was still dying away from last time is not wanted back.
      this.left?.out.disconnect();
      this.left = null;
      this.stage = this.open();
      this.conductor.start(now);
      return;
    }
    this.conductor.stop();
    // Notes already handed out are still to come: they are played to nobody.
    this.stage?.out.gain.setTargetAtTime(0, now, 0.05);
    this.left = this.stage;
    this.stage = null;
  }

  /** Call this a few times a second. While the clock is stopped, as it is behind a menu, nothing is handed out. */
  pump(): void {
    if (this.context.state === "running") this.conductor.pump(this.context.currentTime);
  }

  play(note: TuneNote, when: number): void {
    const stage = this.stage;
    // A note whose moment has gone, the page having been held up, is left out: played late it would land on top of the next.
    if (!stage || when < this.context.currentTime) return;
    const input = stage.parts[note.part];
    // Nobody plays like a clock, or strikes every note alike.
    const at = when + Math.random() * 0.012;
    const level = note.level * (0.9 + Math.random() * 0.2);
    const hertz = 440 * 2 ** ((note.pitch - 69) / 12);
    switch (note.part) {
      case "bass":
        // A fat string pulled and let go. Most of it is the note itself, which small speakers cannot make:
        // what they give of a bass is the octave and the twelfth above, so there is a fair helping of both.
        this.strike(input, at, hertz, "triangle", level, 0.45);
        this.strike(input, at, hertz * 2, "sine", level * 0.45, 0.28);
        this.strike(input, at, hertz * 3, "sine", level * 0.18, 0.12);
        break;
      case "strings":
        // Thinner ones, that are over almost as soon as they have begun.
        this.strike(input, at, hertz, "triangle", level, 0.17);
        this.strike(input, at, hertz * 2, "sine", level * 0.25, 0.09);
        break;
      case "marimba": {
        // A bar of wood rings on its note and, for an instant, two octaves above; low bars ring longer than high ones.
        const ring = Math.min(0.5, Math.max(0.16, 0.36 * Math.sqrt(523 / hertz)));
        this.strike(input, at, hertz, "sine", level, ring);
        this.strike(input, at, hertz * 4, "sine", level * 0.2, 0.06);
        this.knock(input, at, 2200, level * 0.1);
        break;
      }
      case "bell":
        // A bar of metal rings long, and on notes that are not quite in tune with the one it is named for.
        this.strike(input, at, hertz, "sine", level, 0.7);
        this.strike(input, at, hertz * 2.76, "sine", level * 0.16, 0.3);
        this.strike(input, at, hertz * 5.4, "sine", level * 0.05, 0.12);
        break;
      case "block": {
        // A hollow block of wood: all knock and no note to speak of.
        const voice = note.pitch > 0 ? 1250 : 880;
        this.strike(input, at, voice, "sine", level, 0.035, 0.001);
        this.strike(input, at, voice * 1.5, "sine", level * 0.35, 0.02, 0.001);
        break;
      }
    }
  }

  /** Somewhere for each player to sit, all of them heard through one door that can be shut on them. */
  private open(): Stage {
    const context = this.context;
    const out = context.createGain();
    out.connect(this.bus);
    const walls = context.createGain();
    walls.gain.value = ROOM;
    out.connect(walls).connect(this.room);
    const seat = (part: Part): AudioNode => {
      const { level, pan } = MIX[part];
      const gain = context.createGain();
      gain.gain.value = level;
      // Older browsers have nowhere to sit anybody but the middle.
      if (typeof context.createStereoPanner === "function") {
        const place = context.createStereoPanner();
        place.pan.value = pan;
        gain.connect(place).connect(out);
      } else {
        gain.connect(out);
      }
      if (part !== "bass") return gain;
      // The bass is felt more than heard: what there is of its top is taken off.
      const round = context.createBiquadFilter();
      round.type = "lowpass";
      round.frequency.value = 1100;
      round.connect(gain);
      return round;
    };
    return { out, parts: { bass: seat("bass"), strings: seat("strings"), marimba: seat("marimba"), bell: seat("bell"), block: seat("block") } };
  }

  /** One wave, struck: up in an instant and dying away over `ring` seconds. */
  private strike(destination: AudioNode, when: number, hertz: number, type: OscillatorType, level: number, ring: number, attack = 0.003): void {
    const context = this.context;
    const wave = context.createOscillator();
    wave.type = type;
    wave.frequency.value = hertz;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(level, when + attack);
    gain.gain.exponentialRampToValueAtTime(level * 0.001, when + attack + ring);
    wave.connect(gain).connect(destination);
    wave.start(when);
    wave.stop(when + attack + ring + 0.02);
  }

  /** The mallet landing: a tick of noise. */
  private knock(destination: AudioNode, when: number, hertz: number, level: number): void {
    const context = this.context;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const band = context.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = hertz;
    band.Q.value = 1.2;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, when);
    gain.gain.exponentialRampToValueAtTime(level * 0.01, when + 0.012);
    source.connect(band).connect(gain).connect(destination);
    source.start(when, Math.random());
    source.stop(when + 0.02);
  }
}

/** What a clap sounds like in a small furnished room: a second of hiss dying away, duller as it goes. */
function echo(context: BaseAudioContext): AudioBuffer {
  const length = Math.round(context.sampleRate * 1.1);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  let seed = 4242;
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    let dull = 0;
    for (let index = 0; index < length; index += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const time = index / context.sampleRate;
      // Soft furnishings take the top off every bounce.
      dull += (seed / 2147483648 - 1 - dull) * Math.max(0.08, 0.5 - time * 0.6);
      data[index] = dull * Math.exp(-time / 0.17);
    }
  }
  return buffer;
}
