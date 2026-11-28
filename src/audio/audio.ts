import * as THREE from "three";
import type { SimulationEvents } from "../game/simulation";
import type { HumanMood } from "../human/human";
import type { PropSound } from "../world/prop-catalogue";

/**
 * Sound, all of it made on the spot: there is not a recording in the game.
 *
 * Every noise is a small recipe of oscillators and filtered noise. Things
 * that happen somewhere are placed there with a panner, so a crash in the
 * kitchen is heard from the kitchen. The engine is given the simulation's
 * events and decides for itself what they sound like.
 */

interface Voice {
  /** Where the sound goes in; ends at the destination. */
  readonly input: AudioNode;
}

interface Tone {
  /** Resonant frequencies, Hz, and how long each rings, seconds. */
  readonly partials: readonly (readonly [frequency: number, decay: number, level: number])[];
  /** How much of the hit is a noise burst, 0..1, and where it sits. */
  readonly noise: number;
  readonly noiseBand: number;
}

const TONES: Record<PropSound, Tone> = {
  ceramic: { partials: [[1850, 0.09, 1], [3120, 0.06, 0.6], [4760, 0.04, 0.35]], noise: 0.35, noiseBand: 3200 },
  glass: { partials: [[2380, 0.22, 1], [3950, 0.16, 0.7], [6100, 0.1, 0.45]], noise: 0.2, noiseBand: 5200 },
  wood: { partials: [[240, 0.07, 1], [530, 0.05, 0.6], [910, 0.03, 0.3]], noise: 0.5, noiseBand: 900 },
  soft: { partials: [[95, 0.07, 1]], noise: 0.5, noiseBand: 260 },
  metal: { partials: [[410, 0.42, 1], [1130, 0.32, 0.7], [2270, 0.24, 0.5], [3640, 0.16, 0.3]], noise: 0.3, noiseBand: 2400 },
  plastic: { partials: [[620, 0.04, 1], [1480, 0.03, 0.5]], noise: 0.6, noiseBand: 1700 },
  paper: { partials: [[300, 0.02, 0.3]], noise: 1, noiseBand: 3800 },
};

/** Roughly how each mood pitches the human's voice. */
const VOICE: Record<HumanMood, { pitch: number; rise: number; pace: number }> = {
  calm: { pitch: 205, rise: -0.04, pace: 0.085 },
  curious: { pitch: 225, rise: 0.16, pace: 0.08 },
  cross: { pitch: 250, rise: -0.12, pace: 0.066 },
  alarmed: { pitch: 310, rise: 0.22, pace: 0.058 },
  fond: { pitch: 235, rise: 0.06, pace: 0.09 },
};

const forward = new THREE.Vector3();
const up = new THREE.Vector3();

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private purrGain: GainNode | null = null;
  private purrSwell: GainNode | null = null;
  private purrChopper: OscillatorNode | null = null;
  private purrLevel = 0;
  /** How full the cat's lungs were when last heard of, and when that was. */
  private purrBreath = 0;
  private purrHeard = 0;
  private volume = 0.8;
  private lastStep = 0;
  private lastImpact = 0;

  /** Starts the sound. Browsers only allow this from a click or a key press. */
  start(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    const context = new Context();
    this.context = context;
    const master = context.createGain();
    master.gain.value = this.volume;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    master.connect(limiter).connect(context.destination);
    this.master = master;

    // Two seconds of white noise, to be cut up and filtered into everything that is not a tone.
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 22222;
    for (let index = 0; index < data.length; index += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[index] = (seed / 2147483648 - 1) * 0.9;
    }
    this.noiseBuffer = buffer;
    this.startRoom();
    this.startPurr();
  }

  /** Where everything the game plays ends up, once the sound has started: somewhere to hang a meter. */
  get output(): AudioNode | null {
    return this.master;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.master && this.context) this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.05);
  }

  /** Quiet while a menu is up. */
  suspend(): void {
    void this.context?.suspend();
  }

  resume(): void {
    void this.context?.resume();
  }

  /** Moves the ears: call once a frame with the camera. */
  listen(camera: THREE.Camera): void {
    const context = this.context;
    if (!context) return;
    const listener = context.listener;
    camera.getWorldDirection(forward);
    up.copy(camera.up).applyQuaternion(camera.quaternion);
    const position = camera.position;
    if (listener.positionX) {
      const now = context.currentTime;
      listener.positionX.setTargetAtTime(position.x, now, 0.03);
      listener.positionY.setTargetAtTime(position.y, now, 0.03);
      listener.positionZ.setTargetAtTime(position.z, now, 0.03);
      listener.forwardX.setTargetAtTime(forward.x, now, 0.03);
      listener.forwardY.setTargetAtTime(forward.y, now, 0.03);
      listener.forwardZ.setTargetAtTime(forward.z, now, 0.03);
      listener.upX.setTargetAtTime(up.x, now, 0.03);
      listener.upY.setTargetAtTime(up.y, now, 0.03);
      listener.upZ.setTargetAtTime(up.z, now, 0.03);
    } else {
      listener.setPosition(position.x, position.y, position.z);
      listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  /**
   * How contented the cat is, 0..1: it purrs accordingly, and in time with
   * the breath that can be seen in its sides. `breath` is how full its lungs
   * are, as the rig has it.
   */
  setPurr(level: number, breath = 0): void {
    this.purrLevel = level;
    const context = this.context;
    if (!context || !this.purrGain) return;
    const now = context.currentTime;
    this.purrGain.gain.setTargetAtTime(level * 0.5, now, 0.4);
    const elapsed = now - this.purrHeard;
    if (elapsed < 0.004) return;
    // A purr is air moving either way past the voice box: a little stronger
    // and higher going in, and with a lull as the breath turns round.
    const flow = elapsed < 0.5 ? (breath - this.purrBreath) / elapsed : 0;
    const moving = Math.min(1, Math.abs(flow) / 0.5);
    this.purrSwell?.gain.setTargetAtTime(0.4 + moving * (flow > 0 ? 0.6 : 0.42), now, 0.07);
    this.purrChopper?.frequency.setTargetAtTime(flow > 0 ? 25.5 : 23, now, 0.12);
    this.purrBreath = breath;
    this.purrHeard = now;
  }

  /** The simulation events this engine wants to hear about. */
  listener(where: { cat(): THREE.Vector3; human(): THREE.Vector3 | null }): SimulationEvents {
    return {
      impact: (prop, speed) => this.impact(prop.spec.sound, prop.position, Math.min(1, speed / 5) * (0.35 + prop.spec.loudness)),
      shatter: (prop) => this.shatter(prop.position, prop.spec.sound === "glass"),
      spill: (_prop, at) => this.splash(at),
      bat: (prop) => this.impact(prop.spec.sound, prop.position, 0.25 + prop.spec.loudness * 0.25),
      swipe: () => this.whoosh(where.cat()),
      pickUp: () => this.tap(where.cat(), 520, 0.05),
      putDown: () => this.tap(where.cat(), 300, 0.06),
      meow: (loudness) => this.meow(where.cat(), loudness),
      takeoff: () => this.whoosh(where.cat(), 0.5),
      landing: (impact) => this.thump(where.cat(), Math.min(1, impact / 6)),
      footfall: (_foot, impact) => this.step(where.cat(), impact),
      scratch: (point) => this.scratch(point),
      startle: () => this.hiss(where.cat()),
      leisure: (act) => {
        if (act === "yawn") this.yawn(where.cat());
        else if (act === "stretch") this.trill(where.cat());
      },
      eat: () => this.crunch(where.cat()),
      says: (text, mood) => {
        const at = where.human();
        if (at) this.speak(at, text, mood);
      },
      moment: (moment) => {
        const at = where.human();
        if (at && moment === "trip") this.thump(at, 0.9);
      },
    };
  }

  // ---- plumbing --------------------------------------------------------------------------------

  /** A place in the room to play something from. */
  private at(position: THREE.Vector3 | null, level = 1): Voice | null {
    const context = this.context;
    const master = this.master;
    if (!context || !master || context.state !== "running") return null;
    const gain = context.createGain();
    gain.gain.value = level;
    if (!position) {
      gain.connect(master);
      return { input: gain };
    }
    const panner = context.createPanner();
    panner.panningModel = "equalpower";
    panner.distanceModel = "inverse";
    panner.refDistance = 1.2;
    panner.rolloffFactor = 1.1;
    panner.maxDistance = 30;
    if (panner.positionX) {
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
    } else {
      panner.setPosition(position.x, position.y, position.z);
    }
    gain.connect(panner).connect(master);
    return { input: gain };
  }

  private noise(destination: AudioNode, start: number, length: number, type: BiquadFilterType, frequency: number, q: number, level: number, attack = 0.002): BiquadFilterNode | null {
    const context = this.context;
    if (!context || !this.noiseBuffer) return null;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(destination);
    source.start(start, Math.random() * 1.5);
    source.stop(start + length + 0.02);
    return filter;
  }

  private ping(destination: AudioNode, start: number, frequency: number, decay: number, level: number, type: OscillatorType = "sine"): OscillatorNode | null {
    const context = this.context;
    if (!context) return null;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    oscillator.connect(gain).connect(destination);
    oscillator.start(start);
    oscillator.stop(start + decay + 0.02);
    return oscillator;
  }

  // ---- things -----------------------------------------------------------------------------------

  private impact(sound: PropSound, position: THREE.Vector3, strength: number): void {
    const context = this.context;
    if (!context || strength < 0.03) return;
    // A tumble is a few knocks, not a machine gun.
    if (context.currentTime - this.lastImpact < 0.035) return;
    this.lastImpact = context.currentTime;
    const voice = this.at(position, Math.min(1, strength) * 0.9);
    if (!voice) return;
    const tone = TONES[sound];
    const now = context.currentTime;
    const detune = 0.92 + Math.random() * 0.16;
    for (const [frequency, decay, level] of tone.partials) this.ping(voice.input, now, frequency * detune, decay * (0.7 + strength * 0.6), level * 0.5);
    this.noise(voice.input, now, 0.05 + strength * 0.05, "bandpass", tone.noiseBand, 0.8, tone.noise * 0.9);
  }

  private shatter(position: THREE.Vector3, glass: boolean): void {
    const context = this.context;
    const voice = this.at(position, 1);
    if (!context || !voice) return;
    const now = context.currentTime;
    this.noise(voice.input, now, 0.5, "highpass", glass ? 3400 : 2100, 0.6, 0.9);
    this.noise(voice.input, now, 0.12, "bandpass", 900, 0.7, 0.8);
    // The pieces, each with a ring of its own, landing over the next half second.
    for (let index = 0; index < 11; index += 1) {
      const when = now + Math.pow(Math.random(), 1.6) * 0.55;
      const frequency = (glass ? 3200 : 1900) * (0.6 + Math.random() * 1.5);
      this.ping(voice.input, when, frequency, 0.05 + Math.random() * 0.12, 0.25 + Math.random() * 0.25);
    }
  }

  private splash(position: THREE.Vector3): void {
    const context = this.context;
    const voice = this.at(position, 0.6);
    if (!context || !voice) return;
    const now = context.currentTime;
    const filter = this.noise(voice.input, now, 0.35, "bandpass", 1500, 1.4, 0.7, 0.02);
    filter?.frequency.exponentialRampToValueAtTime(500, now + 0.3);
  }

  private tap(position: THREE.Vector3, frequency: number, length: number): void {
    const context = this.context;
    const voice = this.at(position, 0.25);
    if (!context || !voice) return;
    this.noise(voice.input, context.currentTime, length, "bandpass", frequency, 1.2, 0.8);
  }

  private thump(position: THREE.Vector3, strength: number): void {
    const context = this.context;
    const voice = this.at(position, 0.35 + strength * 0.6);
    if (!context || !voice) return;
    const now = context.currentTime;
    const oscillator = this.ping(voice.input, now, 110, 0.14, 0.9);
    oscillator?.frequency.exponentialRampToValueAtTime(48, now + 0.12);
    this.noise(voice.input, now, 0.07, "lowpass", 420, 0.5, 0.6);
  }

  // ---- the cat ----------------------------------------------------------------------------------

  private step(position: THREE.Vector3, impact: number): void {
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    if (now - this.lastStep < 0.045) return;
    this.lastStep = now;
    const level = Math.min(0.5, 0.05 + impact * 0.12);
    const voice = this.at(position, level);
    if (!voice) return;
    this.noise(voice.input, now, 0.045, "lowpass", 300 + Math.random() * 160, 0.6, 0.9, 0.004);
  }

  private whoosh(position: THREE.Vector3, level = 0.3): void {
    const context = this.context;
    const voice = this.at(position, level);
    if (!context || !voice) return;
    const now = context.currentTime;
    const filter = this.noise(voice.input, now, 0.16, "bandpass", 700, 1.1, 0.7, 0.04);
    filter?.frequency.exponentialRampToValueAtTime(2300, now + 0.12);
  }

  private scratch(position: THREE.Vector3): void {
    const context = this.context;
    const voice = this.at(position, 0.55);
    if (!context || !voice) return;
    const now = context.currentTime;
    const filter = this.noise(voice.input, now, 0.2, "bandpass", 2600, 2.2, 0.9, 0.015);
    filter?.frequency.exponentialRampToValueAtTime(1300, now + 0.18);
    this.noise(voice.input, now, 0.2, "highpass", 5200, 0.5, 0.25, 0.015);
  }

  private crunch(position: THREE.Vector3): void {
    const context = this.context;
    const voice = this.at(position, 0.5);
    if (!context || !voice) return;
    const now = context.currentTime;
    for (let index = 0; index < 16; index += 1) {
      const when = now + 0.25 + index * 0.19 + Math.random() * 0.05;
      this.noise(voice.input, when, 0.05, "bandpass", 1700 + Math.random() * 1300, 1.6, 0.7);
    }
  }

  private hiss(position: THREE.Vector3): void {
    const context = this.context;
    const voice = this.at(position, 0.6);
    if (!context || !voice) return;
    const now = context.currentTime;
    this.noise(voice.input, now, 0.5, "highpass", 3800, 0.4, 0.8, 0.03);
    this.noise(voice.input, now, 0.42, "bandpass", 2300, 1.5, 0.5, 0.03);
  }

  /**
   * A meow: a buzzy source swept up and over in pitch, through two formants
   * that open from "m" through "ee" to "ow" as the mouth does.
   */
  private meow(position: THREE.Vector3, loudness: number): void {
    const context = this.context;
    const voice = this.at(position, 0.2 + loudness * 0.5);
    if (!context || !voice) return;
    const now = context.currentTime;
    const length = 0.34 + loudness * 0.3 + Math.random() * 0.08;
    const base = (520 + Math.random() * 90) * (loudness < 0.6 ? 1.18 : 1);
    const source = context.createOscillator();
    source.type = "sawtooth";
    source.frequency.setValueAtTime(base * 0.78, now);
    source.frequency.linearRampToValueAtTime(base * 1.16, now + length * 0.28);
    source.frequency.linearRampToValueAtTime(base, now + length * 0.6);
    source.frequency.linearRampToValueAtTime(base * 0.66, now + length);
    // A little wobble, which is most of what makes it a voice.
    const vibrato = context.createOscillator();
    vibrato.frequency.value = 26;
    const depth = context.createGain();
    depth.gain.value = base * 0.012;
    vibrato.connect(depth).connect(source.frequency);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(0.5, now + 0.05);
    envelope.gain.linearRampToValueAtTime(0.42, now + length * 0.65);
    envelope.gain.linearRampToValueAtTime(0, now + length);
    const first = context.createBiquadFilter();
    first.type = "bandpass";
    first.Q.value = 4.5;
    first.frequency.setValueAtTime(600, now);
    first.frequency.linearRampToValueAtTime(1500, now + length * 0.3);
    first.frequency.linearRampToValueAtTime(950, now + length);
    const second = context.createBiquadFilter();
    second.type = "bandpass";
    second.Q.value = 6;
    second.frequency.setValueAtTime(2100, now);
    second.frequency.linearRampToValueAtTime(3300, now + length * 0.3);
    second.frequency.linearRampToValueAtTime(2300, now + length);
    const upper = context.createGain();
    upper.gain.value = 0.55;
    source.connect(envelope);
    envelope.connect(first).connect(voice.input);
    envelope.connect(second).connect(upper).connect(voice.input);
    source.start(now);
    vibrato.start(now);
    source.stop(now + length + 0.03);
    vibrato.stop(now + length + 0.03);
  }

  private startPurr(): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master || !this.noiseBuffer) return;
    // Low filtered noise, switched on and off about 24 times a second.
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 190;
    const pulse = context.createGain();
    pulse.gain.value = 0.5;
    const chopper = context.createOscillator();
    chopper.type = "sawtooth";
    chopper.frequency.value = 24;
    const chop = context.createGain();
    chop.gain.value = 0.5;
    chopper.connect(chop).connect(pulse.gain);
    // In and out with the breath: `setPurr` is told how the cat is breathing and works this gain.
    const breath = context.createGain();
    breath.gain.value = 0.7;
    const level = context.createGain();
    level.gain.value = this.purrLevel * 0.5;
    source.connect(filter).connect(pulse).connect(breath).connect(level).connect(master);
    source.start();
    chopper.start();
    this.purrGain = level;
    this.purrSwell = breath;
    this.purrChopper = chopper;
  }

  /** A breath through the mouth: a hiss that swells and dies away slowly, changing colour as the mouth changes shape. */
  private breath(destination: AudioNode, start: number, length: number, from: number, to: number, level: number, fullAt: number): void {
    const context = this.context;
    if (!context || !this.noiseBuffer) return;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 1;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.linearRampToValueAtTime(to, start + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + length * fullAt);
    gain.gain.linearRampToValueAtTime(0, start + length);
    source.connect(filter).connect(gain).connect(destination);
    source.start(start, Math.random() * 1.5);
    source.stop(start + length + 0.02);
  }

  /**
   * A yawn: a long breath drawn in as the mouth opens, a small creak at the
   * top of it, and the breath let go. Timed to the yawn the cat is seen to do.
   */
  private yawn(position: THREE.Vector3): void {
    const context = this.context;
    const voice = this.at(position, 0.26);
    if (!context || !voice) return;
    const now = context.currentTime;
    this.breath(voice.input, now + 0.1, 1.15, 700, 1700, 0.45, 0.75);
    // The creak: a thin voice that slides up and falls away.
    const creak = context.createOscillator();
    creak.type = "triangle";
    creak.frequency.setValueAtTime(760, now + 1.12);
    creak.frequency.linearRampToValueAtTime(1180, now + 1.3);
    creak.frequency.linearRampToValueAtTime(640, now + 1.62);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now + 1.12);
    envelope.gain.linearRampToValueAtTime(0.11, now + 1.22);
    envelope.gain.linearRampToValueAtTime(0, now + 1.62);
    creak.connect(envelope).connect(voice.input);
    creak.start(now + 1.12);
    creak.stop(now + 1.65);
    this.breath(voice.input, now + 1.45, 1.15, 1500, 600, 0.75, 0.25);
  }

  /** The small rising "mrrp" of a cat getting up to stretch: a voice with a roll in it. */
  private trill(position: THREE.Vector3): void {
    const context = this.context;
    const voice = this.at(position, 0.4);
    if (!context || !voice) return;
    const now = context.currentTime + 0.25;
    const length = 0.3 + Math.random() * 0.06;
    const base = 430 + Math.random() * 50;
    const source = context.createOscillator();
    source.type = "sawtooth";
    source.frequency.setValueAtTime(base, now);
    source.frequency.linearRampToValueAtTime(base * 1.5, now + length);
    // The roll: the voice is let through about thirty times a second.
    const roll = context.createOscillator();
    roll.frequency.value = 29;
    const depth = context.createGain();
    depth.gain.value = 0.4;
    const rolled = context.createGain();
    rolled.gain.value = 0.6;
    roll.connect(depth).connect(rolled.gain);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(0.5, now + 0.05);
    envelope.gain.linearRampToValueAtTime(0.38, now + length * 0.7);
    envelope.gain.linearRampToValueAtTime(0, now + length);
    const mouth = context.createBiquadFilter();
    mouth.type = "bandpass";
    mouth.Q.value = 3;
    mouth.frequency.setValueAtTime(900, now);
    mouth.frequency.linearRampToValueAtTime(1700, now + length);
    source.connect(rolled).connect(envelope).connect(mouth).connect(voice.input);
    source.start(now);
    roll.start(now);
    source.stop(now + length + 0.03);
    roll.stop(now + length + 0.03);
  }

  /** The room itself: a very quiet hush, so that silence is not digital silence. */
  private startRoom(): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master || !this.noiseBuffer) return;
    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 320;
    const level = context.createGain();
    level.gain.value = 0.018;
    source.connect(filter).connect(level).connect(master);
    source.start();
  }

  // ---- the human ----------------------------------------------------------------------------------

  /** Speech as a run of pitched syllables: the tune of a sentence without the words. */
  private speak(position: THREE.Vector3, text: string, mood: HumanMood): void {
    const context = this.context;
    const voice = this.at(position, mood === "alarmed" || mood === "cross" ? 0.75 : 0.5);
    if (!context || !voice) return;
    if (text.startsWith("z")) {
      // Asleep: one long breath out.
      const filter = this.noise(voice.input, context.currentTime, 1.3, "bandpass", 420, 1.2, 0.5, 0.5);
      filter?.frequency.linearRampToValueAtTime(260, context.currentTime + 1.2);
      return;
    }
    const tune = VOICE[mood];
    const syllables = Math.max(1, Math.min(9, Math.round(text.replace(/[^a-zA-Z]/g, "").length / 2.6)));
    const question = text.trim().endsWith("?");
    let when = context.currentTime + 0.02;
    for (let index = 0; index < syllables; index += 1) {
      const progress = syllables === 1 ? 1 : index / (syllables - 1);
      const letter = text.charCodeAt((index * 3) % text.length) % 7;
      const lilt = 1 + (letter - 3) * 0.035 + tune.rise * (question ? progress * progress * 1.6 : progress - 0.3);
      const pitch = tune.pitch * lilt;
      const length = tune.pace * (0.85 + (letter % 3) * 0.16);
      const source = context.createOscillator();
      source.type = "triangle";
      source.frequency.setValueAtTime(pitch * 1.04, when);
      source.frequency.linearRampToValueAtTime(pitch * 0.96, when + length);
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0, when);
      envelope.gain.linearRampToValueAtTime(0.5, when + 0.012);
      envelope.gain.linearRampToValueAtTime(0, when + length);
      const formant = context.createBiquadFilter();
      formant.type = "bandpass";
      formant.frequency.value = 700 + letter * 190;
      formant.Q.value = 2.2;
      source.connect(envelope).connect(formant).connect(voice.input);
      source.start(when);
      source.stop(when + length + 0.02);
      when += length * 1.12;
    }
  }

  // ---- the game ------------------------------------------------------------------------------------

  /** Pencil on paper, then two notes: something has been ticked off. */
  tick(): void {
    const context = this.context;
    const voice = this.at(null, 0.5);
    if (!context || !voice) return;
    const now = context.currentTime;
    const filter = this.noise(voice.input, now, 0.22, "bandpass", 3200, 1.6, 0.35, 0.02);
    filter?.frequency.linearRampToValueAtTime(4600, now + 0.2);
    this.ping(voice.input, now + 0.2, 880, 0.22, 0.25, "triangle");
    this.ping(voice.input, now + 0.31, 1318.5, 0.34, 0.25, "triangle");
  }

  /** A short rising tune for the end of the day. */
  fanfare(): void {
    const context = this.context;
    const voice = this.at(null, 0.5);
    if (!context || !voice) return;
    const now = context.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    notes.forEach((frequency, index) => {
      this.ping(voice.input, now + index * 0.13, frequency, index === notes.length - 1 ? 0.9 : 0.3, 0.26, "triangle");
    });
  }
}
