import * as THREE from "three";
import { clamp, clamp01, damp, drift, lerp, Random, smoothstep, Spring, wrap01 } from "../core/math";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { SoftTissue } from "../creature/soft-tissue";
import { buildCatAnatomy, LEG_IDS, type CatAnatomy } from "./anatomy";
import type { CatModel } from "./cat-model";
import type { CatEnvironment } from "./environment";
import { CatLocomotion, type Foot } from "./locomotion";
import { CatRig } from "./rig";
import { TailSim } from "./tail";

/** How the cat is feeling; it colours the ears, tail, eyes and whiskers. */
export interface CatMood {
  /** 0 dozy .. 1 wide awake and interested. */
  alert: number;
  /** 0 calm .. 1 cross or frightened (ears flat, tail lashing). */
  annoyed: number;
  /** 0 neutral .. 1 pleased with itself (tail up, slow blinks). */
  smug: number;
  /** 0 .. 1 locked onto prey: pupils blown, head still, tail tip twitching. */
  hunting: number;
}

export interface CatOptions {
  /** The renderable cat. Leave out to run the body headless (tests, AI). */
  readonly model?: CatModel;
  readonly seed?: number;
}

/**
 * A whole cat: skeleton, rig, locomotion, tail, flesh and face, advanced in
 * the right order once a frame. Game code talks to `locomotion` and `mood`
 * (and to the action layer built on top); nothing outside this class needs to
 * know what order the parts are solved in.
 */
export class Cat {
  readonly anatomy: CatAnatomy;
  readonly skeleton: CreatureSkeleton;
  readonly rig: CatRig;
  readonly locomotion: CatLocomotion;
  readonly tail: TailSim;
  readonly flesh: SoftTissue;
  readonly model: CatModel | null;
  readonly mood: CatMood = { alert: 0.5, annoyed: 0, smug: 0, hunting: 0 };
  /** Overrides for the tail shape; null lets the gait and mood decide. */
  tailOverride: { lift: number; curl: number; sway: number; hook: number } | null = null;
  /** Height of the floor under the tail; null takes it from the paws. Set while airborne. */
  tailFloor: number | null = null;
  /** Eyes: 0 open .. 1 shut, on top of blinking. */
  eyesClosed = 0;
  /** Jaw opening 0..1 (meow, yawn, carrying something). */
  mouthOpen = 0;
  /** 0..1 as the face is pulled taut by a yawn: ears back and out, whiskers fanned forward. */
  taut = 0;
  /** How hard the cat has been working, 0 rested .. 1 blown. It breathes faster and deeper for it, and goes on doing so for a while after. */
  exertion = 0;
  /** 0..1 as a long deep breath is drawn and held, as in a yawn. Letting it go lets the breath out. */
  deepBreath = 0;
  /** Fixes how full the lungs are, in place of breathing: for the lab and for tests. */
  breathOverride: number | null = null;
  /** Seconds of simulated time. */
  time = 0;
  /** Called for every paw that touches down, with a rough impact speed in m/s. */
  onFootfall: ((foot: Foot, impact: number) => void) | null = null;

  private readonly random: Random;
  private readonly headIndex: number;
  private blinkTimer = 2;
  private blink = 0;
  private readonly earFlick = { L: 0, R: 0 };
  private readonly earFlickTimer = { L: 1.5, R: 2.6 };
  private readonly earTipSpring = { L: new Spring(), R: new Spring() };
  private readonly headPrevious = new THREE.Vector3();
  private readonly headVelocity = new THREE.Vector3();
  private tailTwitch = 0;
  /** Where in a breath the cat is: 0 as it starts to breathe in, round to 1 as the next one starts. */
  private breathPhase = 0;

  constructor(readonly environment: CatEnvironment, options: CatOptions = {}) {
    this.model = options.model ?? null;
    this.anatomy = this.model ? this.model.anatomy : buildCatAnatomy();
    this.skeleton = this.model ? this.model.skeleton : new CreatureSkeleton(this.anatomy);
    this.random = new Random(options.seed ?? 20240);
    this.rig = new CatRig(this.skeleton, this.anatomy);
    this.locomotion = new CatLocomotion(this.rig, environment);
    this.tail = new TailSim(this.anatomy.landmarks.tailSegments, this.anatomy.landmarks.tailSegmentLength);
    this.flesh = new SoftTissue(this.skeleton, this.model ? this.model.fur.uniforms.furLagTexture.value : null);
    this.headIndex = this.skeleton.index("head");
    this.locomotion.onFootfall = (foot, impact) => this.footfall(foot, impact);
    this.settle();
  }

  /** Middle of the body (half-way between shoulders and hips), wherever the cat is: on the ground or in the air. */
  centre(out: THREE.Vector3): THREE.Vector3 {
    return out.addVectors(this.rig.pose.chestPosition, this.rig.pose.pelvisPosition).multiplyScalar(0.5);
  }

  /** Heading of the body as posed, radians about +Y. */
  get heading(): number {
    const pose = this.rig.pose;
    return Math.atan2(pose.chestPosition.x - pose.pelvisPosition.x, pose.chestPosition.z - pose.pelvisPosition.z);
  }

  /** Puts the cat somewhere, standing, with no momentum anywhere. */
  place(position: THREE.Vector3, yaw: number): void {
    this.locomotion.teleport(position, yaw);
    this.settle();
  }

  private settle(): void {
    const root = this.rig.tailRoot(scratch);
    tailFrame.setFromAxisAngle(UP, this.locomotion.yaw).slerp(this.rig.pose.pelvisRotation, 0.45);
    this.tail.reset(root, tailFrame);
    this.copyTail();
    this.rig.solve();
    this.flesh.reset();
    this.flesh.step(0);
    this.headPrevious.copy(this.rig.positions[this.headIndex] as THREE.Vector3);
  }

  private copyTail(): void {
    const points = this.rig.pose.tail;
    for (let index = 0; index < points.length; index += 1) {
      (points[index] as THREE.Vector3).copy(this.tail.points[index] as THREE.Vector3);
    }
  }

  private footfall(foot: Foot, impact: number): void {
    // A paw landing sends a shiver up the leg into whatever is loose above it.
    scratch.set(0, -impact * (foot.front ? 0.05 : 0.08), 0);
    this.flesh.kick(scratch, 1);
    this.onFootfall?.(foot, impact);
  }

  /**
   * Advances the cat by `dt` seconds. Locomotion (or whoever else is posing
   * the body this frame) must already have had its say via `beforeSolve`.
   */
  update(dt: number, beforeSolve?: () => void): void {
    this.time += dt;
    const locomotion = this.locomotion;
    locomotion.update(dt);
    beforeSolve?.();

    this.updateFace(dt);
    this.updateBreath(dt);
    this.updateTail(dt);
    this.rig.solve();

    // Muscle tone follows what each leg is doing.
    const activation = this.flesh.activation;
    for (const id of LEG_IDS) {
      const foot = locomotion.feet[id];
      activation.set(`${id}.ext`, foot.planted ? foot.load : 0.12);
      activation.set(`${id}.flex`, foot.planted ? 0.08 : Math.sin(Math.PI * foot.swing));
    }
    this.flesh.step(dt);

    // Head motion feeds the ear tips and whiskers.
    const head = this.rig.positions[this.headIndex] as THREE.Vector3;
    if (dt > 0) {
      scratch.subVectors(head, this.headPrevious).multiplyScalar(1 / dt);
      this.headVelocity.lerp(scratch, 1 - Math.exp(-20 * dt));
    }
    this.headPrevious.copy(head);

    const model = this.model;
    if (model) {
      this.flesh.furLag(this.headIndex, scratch);
      model.whiskers.sway.copy(scratch).multiplyScalar(0.012);
      model.whiskers.setFan(lerp(0.25, 1, clamp01(this.mood.alert * 0.6 + this.mood.hunting * 0.6 + this.taut * 0.7)) - this.mood.annoyed * 0.3);
      // Pleased with itself, its upper lids come part of the way down: the look of a cat that knows what it is doing.
      const closed = clamp01(Math.max(this.blink, this.eyesClosed, this.mood.smug * SMUG_LIDS));
      model.eyes.setLids(closed, clamp01(this.mood.smug * 0.55 + this.mood.annoyed * 0.35 + (1 - this.mood.alert) * 0.25));
      model.eyes.setDilation(clamp01(0.32 + this.mood.hunting * 0.6 + this.mood.alert * 0.18 + locomotion.gallop * 0.2));
      const lookYaw = clamp(drift(this.time * 0.6, 3) * 0.12, -0.2, 0.2);
      model.eyes.setGaze(lookYaw, drift(this.time * 0.5, 7) * 0.05);
    }
  }

  private updateFace(dt: number): void {
    const mood = this.mood;
    const pose = this.rig.pose;
    const gallop = this.locomotion.gallop;

    // Blinks: occasional, and slow ones when content.
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = this.random.range(2.2, 6.5) * (1 - 0.4 * mood.hunting);
      this.blink = 1;
    }
    this.blink = Math.max(0, this.blink - dt * lerp(9, 2.2, mood.smug));

    // Ears: forward when interested, back and flat when cross or running flat out.
    const back = clamp01(mood.annoyed + gallop * 0.55 + clamp01(this.taut) * 0.6);
    const forward = clamp01(mood.alert * 0.5 + mood.hunting * 0.6) * (1 - back);
    for (const key of ["L", "R"] as const) {
      const side = key === "L" ? 1 : -1;
      this.earFlickTimer[key] -= dt;
      if (this.earFlickTimer[key] <= 0) {
        this.earFlickTimer[key] = this.random.range(1.4, 6);
        this.earFlick[key] = this.random.range(0.5, 1) * (this.random.chance(0.7) ? 1 : -0.6);
      }
      this.earFlick[key] = damp(this.earFlick[key], 0, 9, dt);
      const ear = pose.ears[key];
      ear.x = forward * 0.16 - back * 0.85;
      ear.y = side * (back * 0.5 + this.earFlick[key] * 0.55 - forward * 0.12);
      ear.z = -side * back * 0.6;
      // Ear tips are thin cartilage: they trail the head.
      const local = this.headVelocity.y * 0.03 - this.headVelocity.length() * 0.012;
      pose.earTips[key] = clamp(this.earTipSpring[key].step(local, 7, 0.3, dt), -0.35, 0.35);
    }
    pose.jaw = clamp01(this.mouthOpen) * 0.5;
  }

  /**
   * Breathing. A cat at rest takes a breath every couple of seconds; asleep
   * they come slower and deeper; after a run its sides go like bellows, and
   * keep going for a while after it has stopped.
   */
  private updateBreath(dt: number): void {
    const locomotion = this.locomotion;
    const pose = this.rig.pose;
    const effort = smoothstep(1.2, 3.4, locomotion.strideSpeed);
    this.exertion = damp(this.exertion, effort, effort > this.exertion ? 0.45 : 0.1, dt);
    const asleep = clamp01(this.eyesClosed) * clamp01(locomotion.lie);
    const rate = lerp(lerp(0.42, 0.27, asleep), 1.8, this.exertion);
    const depth = lerp(lerp(0.5, 0.82, asleep), 1, this.exertion);
    this.breathPhase = wrap01(this.breathPhase + rate * dt);
    // In, out more slowly, then a pause before the next one. Out of breath, there is no pause.
    const out = BREATH_IN + lerp(0.44, 1 - BREATH_IN, this.exertion);
    const phase = this.breathPhase;
    const filled = phase < BREATH_IN ? smoothstep(0, BREATH_IN, phase) : 1 - smoothstep(BREATH_IN, out, phase);
    let breath = depth * (filled - 0.35);
    const deep = clamp01(this.deepBreath);
    breath = lerp(breath, 1.25, deep);
    // Whatever breath comes next starts from full lungs. Only while there is a
    // deep breath to speak of, though: one that is fading out never quite gets
    // to nothing, and would hold the cat's breath for good.
    if (deep > 0.1) this.breathPhase = BREATH_IN;
    pose.breath = this.breathOverride ?? breath;
    // Lying on its chest, the cat is lifted by the breath it takes.
    const lifted = Math.max(0, pose.breath) * clamp01(locomotion.lie) * 0.0028;
    pose.chestPosition.y += lifted;
    pose.pelvisPosition.y += lifted * 0.6;
  }

  private updateTail(dt: number): void {
    const tail = this.tail;
    const mood = this.mood;
    const locomotion = this.locomotion;
    const pace = clamp01(locomotion.strideSpeed / 2);
    let lift: number;
    let curl: number;
    let hook: number;
    let sway: number;
    if (this.tailOverride) {
      ({ lift, curl, hook, sway } = this.tailOverride);
    } else {
      const crouch = clamp01(locomotion.crouch);
      // Trotting about pleased with itself: tail up like a flag with a hooked tip.
      lift = lerp(0.2, 0.75, pace) * (1 - locomotion.gallop) + mood.smug * 0.6 - crouch * 0.5 - locomotion.gallop * 0.05;
      curl = lerp(0.55, 0.35, pace) * (1 - locomotion.gallop) + mood.smug * 0.5 - crouch * 0.25;
      hook = 0.35 + mood.smug * 0.9 + crouch * 0.4;
      // Counter-swing through turns, and a lazy sway when walking.
      sway = clamp(-locomotion.turnRate * 0.22, -0.9, 0.9)
        + Math.sin(locomotion.phase * Math.PI * 2) * 0.22 * (1 - pace) * (locomotion.strideSpeed > 0.05 ? 1 : 0)
        + drift(this.time * 0.35, 11) * 0.25 * (1 - pace);
    }
    // Lashing when cross; a twitching tip when stalking.
    sway += Math.sin(this.time * 9) * 0.9 * mood.annoyed;
    this.tailTwitch = damp(this.tailTwitch, mood.hunting, 4, dt);
    hook += Math.sin(this.time * 13) * 0.9 * this.tailTwitch;
    const rate = 1 - Math.exp(-6 * dt);
    tail.lift += (lift - tail.lift) * rate;
    tail.curl += (curl - tail.curl) * rate;
    tail.hook += (hook - tail.hook) * rate;
    tail.sway += (sway - tail.sway) * rate;
    tail.puff = damp(tail.puff, mood.annoyed, 6, dt);

    // The tail is carried by the pelvis, but not slavishly: at a gallop the
    // pelvis pitches through fifty degrees a stride and the tail must not flail.
    const root = this.rig.tailRoot(scratch);
    const ground = this.tailFloor ?? Math.min(locomotion.rearPoint.y, locomotion.frontPoint.y);
    tailFrame.setFromAxisAngle(UP, locomotion.yaw).slerp(this.rig.pose.pelvisRotation, 0.45);
    tail.step(dt, root, tailFrame, ground);
    this.copyTail();
  }
}

/** The share of a breath spent breathing in. */
const BREATH_IN = 0.36;
/** How far a cat that is thoroughly pleased with itself lets its upper lids down: 1 would be shut. */
const SMUG_LIDS = 0.32;
const scratch = new THREE.Vector3();
const tailFrame = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
