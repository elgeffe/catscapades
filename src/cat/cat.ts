import * as THREE from "three";
import { clamp, clamp01, damp, drift, lerp, Random, smoothstep, Spring, wrap01 } from "../core/math";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { SoftTissue } from "../creature/soft-tissue";
import { buildCatAnatomy, LEG_IDS, type CatAnatomy } from "./anatomy";
import type { CatModel } from "./cat-model";
import type { CatEnvironment } from "./environment";
import { CatLocomotion, type Foot } from "./locomotion";
import { CatRig, headingOf } from "./rig";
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
  readonly skeleton: CreatureSkeleton<CatAnatomy>;
  readonly rig: CatRig;
  readonly locomotion: CatLocomotion;
  readonly tail: TailSim;
  readonly flesh: SoftTissue;
  readonly model: CatModel | null;
  readonly mood: CatMood = { alert: 0.5, annoyed: 0, smug: 0, hunting: 0 };
  /** Overrides for the tail shape; null lets the gait and mood decide. */
  tailOverride: { lift: number; curl: number; sway: number; hook: number } | null = null;
  /** True while somebody has it in their hands: its head is against them as often as not, and that is no wall. */
  inHand = false;
  /** 0..1 as its coat stands on end. */
  bristle = 0;
  /** Height of the floor under the tail; null takes it from the paws. Set while airborne. */
  tailFloor: number | null = null;
  /** Eyes: 0 open .. 1 shut, on top of blinking. */
  eyesClosed = 0;
  /** Jaw opening 0..1 (meow, yawn, carrying something). */
  mouthOpen = 0;
  /** 0..1 as the face is pulled taut by a yawn: ears back and out, whiskers fanned forward. */
  taut = 0;
  /** 0..1 as the ears are laid out sideways under a hand going over them. They come back up by themselves. */
  earsFlat = 0;
  /** 0..1 as the cat is being made much of: whiskers forward, and nothing else on its mind. */
  pampered = 0;
  /** How hard the cat has been working, 0 rested .. 1 blown. It breathes faster and deeper for it, and goes on doing so for a while after. */
  exertion = 0;
  /** 0..1 as a long deep breath is drawn and held, as in a yawn. Letting it go lets the breath out. */
  deepBreath = 0;
  /** Fixes how full the lungs are, in place of breathing: for the lab and for tests. */
  breathOverride: number | null = null;
  /** How bright it is where the cat is: 0 the dead of night .. 1 full sun in its face. Its pupils go by it. */
  light = 0.5;
  /** 0 .. 1 as something gives it a fright, or a thrill. It passes off by itself. */
  thrill = 0;
  /** How wide its pupils are: 0 slits .. 1 as round and black as they go. */
  pupils = 0.35;
  /** Seconds of simulated time. */
  time = 0;
  /** Called for every paw that touches down, with a rough impact speed in m/s. */
  onFootfall: ((foot: Foot, impact: number) => void) | null = null;

  private readonly random: Random;
  /** For what must not disturb the order of everything else it does by chance. */
  private readonly notions: Random;
  private readonly headIndex: number;
  private blinkTimer = 2;
  private blink = 0;
  /** Seconds until a notion next takes it for no reason anybody can see, and how much longer the one it has will last. */
  private notionTimer = 14;
  private notion = 0;
  private readonly earFlick = { L: 0, R: 0 };
  private readonly earFlickTimer = { L: 1.5, R: 2.6 };
  private readonly earTipSpring = { L: new Spring(), R: new Spring() };
  private readonly headPrevious = new THREE.Vector3();
  private readonly headVelocity = new THREE.Vector3();
  private tailTwitch = 0;
  /** Where in a breath the cat is: 0 as it starts to breathe in, round to 1 as the next one starts. */
  private breathPhase = 0;
  /**
   * The line down its back: where each point of it is on the cat at rest,
   * the bones that carry the skin there with how much of it each carries,
   * and where that puts the point now.
   */
  private readonly backRest: THREE.Vector3[] = [];
  private readonly backCarriers: { readonly bone: THREE.Bone; readonly inverse: THREE.Matrix4; readonly weight: number }[][] = [];
  private readonly backPoints: THREE.Vector3[] = [];
  private readonly backNormals: THREE.Vector3[] = [];
  private readonly backLengths: number[] = [];
  private backIndex = 1;
  private backMeasured = -1;
  private solves = 0;
  /**
   * A hand on its back: how far along it last lay, how far along the coat is
   * still down behind it, where in the world it was last frame, how firmly
   * it lies (smoothed), and whether it was there last frame at all.
   */
  private strokeAlong = 0;
  private strokeWake = 0;
  private readonly strokeAt = new THREE.Vector3();
  private strokeWeight = 0;
  private stroking = false;

  constructor(readonly environment: CatEnvironment, options: CatOptions = {}) {
    this.model = options.model ?? null;
    this.skeleton = this.model ? this.model.skeleton : new CreatureSkeleton(buildCatAnatomy());
    this.random = new Random(options.seed ?? 20240);
    this.notions = new Random((options.seed ?? 20240) + 77);
    this.notionTimer = this.notions.range(8, 24);
    this.rig = new CatRig(this.skeleton);
    this.locomotion = new CatLocomotion(this.rig, environment);
    this.tail = new TailSim(this.anatomy.landmarks.tailSegments, this.anatomy.landmarks.tailSegmentLength);
    this.flesh = new SoftTissue(this.skeleton, this.model ? this.model.fur.uniforms.furLagTexture.value : null);
    this.headIndex = this.skeleton.index("head");
    this.layBack();
    this.locomotion.onFootfall = (foot, impact) => this.footfall(foot, impact);
    this.settle();
  }

  /** The cat this is, as it is built now. */
  get anatomy(): CatAnatomy {
    return this.skeleton.definition;
  }

  /**
   * The cat's flesh has been grown again on the bones it has (`CatModel`
   * does that, when the cat is made fatter or thinner): everything here that
   * took the measure of the old flesh takes the measure of the new. The pose
   * is left as it is, and the flesh comes to rest on it at once, so that
   * this can be done between one frame and the next, or while nothing is
   * moving at all.
   */
  regrown(): void {
    this.flesh.rebind();
    this.flesh.step(0);
    this.layBack();
  }

  /** Lays the line down the back out again from the anatomy. */
  private layBack(): void {
    const line = this.anatomy.landmarks.backLine;
    const inverses = this.skeleton.skeleton.boneInverses;
    this.backRest.length = 0;
    this.backCarriers.length = 0;
    this.backPoints.length = 0;
    this.backNormals.length = 0;
    this.backLengths.length = 0;
    for (const station of line) {
      this.backRest.push(new THREE.Vector3().fromArray(station.point));
      this.backCarriers.push(
        station.bones.map(({ bone, weight }) => ({ bone: this.skeleton.bone(bone), inverse: inverses[this.skeleton.index(bone)] as THREE.Matrix4, weight })),
      );
      this.backPoints.push(new THREE.Vector3());
      this.backNormals.push(new THREE.Vector3(0, 1, 0));
      this.backLengths.push(0);
    }
    this.backIndex = 1;
    this.backMeasured = -1;
  }

  /** How long the line down its back is as it is posed now, from between the ears to the root of the tail, metres. */
  get backLength(): number {
    this.measureBack();
    return this.backLengths[this.backLengths.length - 1] as number;
  }

  /**
   * A point on the top of the cat as it is posed now: `along` is 0 between
   * the ears and 1 at the root of the tail, and goes evenly by distance in
   * between. `normal`, if given, is set to the way the skin faces there, and
   * `tangent` to the way the line runs, towards the tail.
   */
  backPoint(along: number, out: THREE.Vector3, normal?: THREE.Vector3, tangent?: THREE.Vector3): THREE.Vector3 {
    this.measureBack();
    const at = clamp01(along);
    if (normal || tangent) {
      // Which way the line runs is taken across a finger's width of it, not at the point: where the neck is bent
      // right back the curve through the joints turns a corner in next to no distance, and a hand that took its
      // bearings from that would twitch as it went over.
      this.backCurve(Math.min(1, at + BACK_SPAN), backAhead);
      this.backCurve(Math.max(0, at - BACK_SPAN), backBehind);
      const run = backRun.subVectors(backAhead, backBehind);
      if (run.lengthSq() < 1e-10) run.set(0, 0, -1);
      run.normalize();
      tangent?.copy(run);
      const t = this.backCurve(at, out);
      if (normal) {
        // Square to the line, and as nearly as that allows the way the skin faces at the points on either side:
        // going over from the one to the next by degrees.
        const index = this.backIndex;
        normal.copy(this.backNormals[index - 1] as THREE.Vector3).lerp(this.backNormals[index] as THREE.Vector3, t);
        normal.addScaledVector(run, -normal.dot(run));
        if (normal.lengthSq() < 1e-8) normal.set(0, 1, 0);
        normal.normalize();
      }
      return out;
    }
    this.backCurve(at, out);
    return out;
  }

  /**
   * The line down the back as a smooth curve through the points on the
   * bones: sets `out` to where it is `along` it, 0..1, and `backIndex` to
   * the point it has just passed or is coming to. Returns how far it is from
   * the one before that to that one, 0..1.
   */
  private backCurve(along: number, out: THREE.Vector3): number {
    const points = this.backPoints;
    const lengths = this.backLengths;
    const last = points.length - 1;
    const want = along * (lengths[last] as number);
    let index = 1;
    while (index < last && (lengths[index] as number) < want) index += 1;
    const from = lengths[index - 1] as number;
    const to = lengths[index] as number;
    const t = to > from ? (want - from) / (to - from) : 0;
    const p0 = points[Math.max(0, index - 2)] as THREE.Vector3;
    const p1 = points[index - 1] as THREE.Vector3;
    const p2 = points[index] as THREE.Vector3;
    const p3 = points[Math.min(last, index + 1)] as THREE.Vector3;
    const t2 = t * t;
    const t3 = t2 * t;
    out.set(0, 0, 0)
      .addScaledVector(p0, -0.5 * t3 + t2 - 0.5 * t)
      .addScaledVector(p1, 1.5 * t3 - 2.5 * t2 + 1)
      .addScaledVector(p2, -1.5 * t3 + 2 * t2 + 0.5 * t)
      .addScaledVector(p3, 0.5 * t3 - 0.5 * t2);
    this.backIndex = index;
    return t;
  }

  /**
   * A hand lying on the cat's back, `along` it as for `backPoint` and
   * `weight` firm, 0..1. Call it once a frame, hand or no hand. The loose
   * skin under the hand is carried along with it, and the coat is laid flat
   * under it and stays down for a little way behind.
   */
  stroked(along: number, weight: number, dt: number): void {
    const firm = clamp01(weight);
    if (firm > 0) {
      if (!this.stroking) this.strokeWake = along;
      this.strokeAlong = along;
    }
    // Where the hand lies, or lay last: the coat takes a moment to come up after it has gone.
    const point = this.backPoint(this.strokeAlong, strokePoint, strokeNormal, strokeRun);
    if (firm > 0 && dt > 0) {
      if (this.stroking) {
        strokeVelocity.subVectors(point, this.strokeAt).multiplyScalar(1 / dt);
        // A hand that has only now arrived drags nothing; nor does one that has jumped from one place to another.
        if (strokeVelocity.lengthSq() < 4) this.flesh.rub(point, strokeVelocity, strokeInto.copy(strokeNormal).negate(), RUB_REACH, firm, dt);
      }
      this.strokeAt.copy(point);
    }
    this.stroking = firm > 0;
    this.strokeWeight = damp(this.strokeWeight, firm, firm > this.strokeWeight ? 18 : 5, dt);
    this.strokeWake += (this.strokeAlong - this.strokeWake) * (1 - Math.exp(-dt / WAKE_TIME));
    const model = this.model;
    if (!model) return;
    const uniforms = model.fur.uniforms;
    uniforms.furPress.value.set(point.x, point.y, point.z, PRESS_REACH * this.strokeWeight);
    // Laid over the way the hand goes, which is the way the coat lies anyway, and pressed down.
    uniforms.furPressLag.value.copy(strokeRun).multiplyScalar(1.1).addScaledVector(strokeNormal, -0.9);
    this.backPoint(this.strokeWake, uniforms.furPressWake.value);
  }

  private measureBack(): void {
    if (this.backMeasured === this.solves) return;
    this.backMeasured = this.solves;
    const points = this.backPoints;
    const normals = this.backNormals;
    let length = 0;
    for (let index = 0; index < points.length; index += 1) {
      // Each point goes where a vertex of the skin there would: moved from its place at rest by every bone that
      // has a share of it, in proportion. `top` is what those bones make of straight up, kept for the moment
      // where the answer is to go.
      const rest = this.backRest[index] as THREE.Vector3;
      const point = (points[index] as THREE.Vector3).set(0, 0, 0);
      const top = (normals[index] as THREE.Vector3).set(0, 0, 0);
      for (const carrier of this.backCarriers[index] as (typeof this.backCarriers)[number]) {
        backSkin.multiplyMatrices(carrier.bone.matrixWorld, carrier.inverse);
        point.addScaledVector(backMoved.copy(rest).applyMatrix4(backSkin), carrier.weight);
        top.addScaledVector(backMoved.set(0, 1, 0).transformDirection(backSkin), carrier.weight);
      }
      if (index > 0) length += point.distanceTo(points[index - 1] as THREE.Vector3);
      this.backLengths[index] = length;
    }
    // Which way the skin faces at each point. Along the back that is the way the tops of the bones under it
    // face. Up the back of the neck and over the skull it is not: there the line runs the way the bones' tops
    // point, and they have nothing to say about which side of the line is out. So the answer is carried
    // forward from the tail, turned only as the line turns, and the bones are listened to as far as their top
    // is square to the line there.
    const last = points.length - 1;
    for (let index = last; index >= 0; index -= 1) {
      const run = backRun.subVectors(points[Math.max(0, index - 1)] as THREE.Vector3, points[Math.min(last, index + 1)] as THREE.Vector3).normalize();
      const normal = normals[index] as THREE.Vector3;
      const up = backUp.copy(normal);
      if (up.lengthSq() > 1e-8) up.normalize();
      up.addScaledVector(run, -up.dot(run));
      if (index === last) normal.copy(up);
      else {
        normal.copy(normals[index + 1] as THREE.Vector3);
        normal.addScaledVector(run, -normal.dot(run)).normalize();
        // `up` is as long as the bones' top is square to the line: at its shortest it is not listened to at all.
        normal.addScaledVector(up, up.length());
      }
      if (normal.lengthSq() < 1e-8) normal.set(0, 1, 0);
      normal.normalize();
    }
  }

  /** Middle of the body (half-way between shoulders and hips), wherever the cat is: on the ground or in the air. */
  centre(out: THREE.Vector3): THREE.Vector3 {
    return out.addVectors(this.rig.pose.chestPosition, this.rig.pose.pelvisPosition).multiplyScalar(0.5);
  }

  /** Heading of the body as posed, radians about +Y. */
  get heading(): number {
    const pose = this.rig.pose;
    const dx = pose.chestPosition.x - pose.pelvisPosition.x;
    const dz = pose.chestPosition.z - pose.pelvisPosition.z;
    // Up on end, as it is hanging from somebody's hands, it is not pointing anywhere: it is facing the way its belly is.
    if (dx * dx + dz * dz < (this.locomotion.restLength * 0.35) ** 2) return headingOf(pose.chestRotation);
    return Math.atan2(dx, dz);
  }

  /**
   * Where it is taken hold of to be picked up: the middle of its rib cage,
   * just behind its forelegs, as it is posed. `turn`, if it is given, is set
   * to how its chest is turned: x to its left, y the way its back faces and z
   * the way it faces. Returns half how wide it is there.
   */
  ribs(out: THREE.Vector3, turn?: THREE.Quaternion): number {
    const pose = this.rig.pose;
    const ribs = this.anatomy.landmarks.ribs;
    out.set(ribs.at[0], ribs.at[1], ribs.at[2]).sub(this.skeleton.rest("chest")).applyQuaternion(pose.chestRotation).add(pose.chestPosition);
    turn?.copy(pose.chestRotation);
    return ribs.half;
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
    this.solves += 1;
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
    if (!this.inHand) locomotion.clearHead(dt);

    this.updateFace(dt);
    this.updateBreath(dt);
    this.updateTail(dt);
    this.rig.solve();
    this.solves += 1;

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
      model.fur.uniforms.furLengthScale.value = 1 + this.bristle * 0.55;
      model.whiskers.sway.copy(scratch).multiplyScalar(0.012);
      model.whiskers.setFan(lerp(0.25, 1, clamp01(this.mood.alert * 0.6 + this.mood.hunting * 0.6 + this.taut * 0.7 + clamp01(this.pampered) * 0.5)) - this.mood.annoyed * 0.3);
      // Pleased with itself, its upper lids come part of the way down: the look of a cat that knows what it is doing.
      const closed = clamp01(Math.max(this.blink, this.eyesClosed, this.mood.smug * SMUG_LIDS));
      model.eyes.setLids(closed, clamp01(this.mood.smug * 0.55 + this.mood.annoyed * 0.35 + (1 - this.mood.alert) * 0.25));
      model.eyes.setDilation(this.pupils);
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

    this.updatePupils(dt);

    // Ears: forward when interested, back and flat when cross or running flat out.
    const back = clamp01(mood.annoyed + gallop * 0.55 + clamp01(this.taut) * 0.6);
    const flat = clamp01(this.earsFlat) * (1 - back);
    const forward = clamp01(mood.alert * 0.5 + mood.hunting * 0.6) * (1 - back) * (1 - flat);
    for (const key of ["L", "R"] as const) {
      const side = key === "L" ? 1 : -1;
      this.earFlickTimer[key] -= dt;
      if (this.earFlickTimer[key] <= 0) {
        this.earFlickTimer[key] = this.random.range(1.4, 6);
        this.earFlick[key] = this.random.range(0.5, 1) * (this.random.chance(0.7) ? 1 : -0.6);
      }
      this.earFlick[key] = damp(this.earFlick[key], 0, 9, dt);
      const ear = pose.ears[key];
      // Under a hand they go out sideways more than back: there is no fright in it.
      ear.x = forward * 0.16 - back * 0.85 - flat * 0.42;
      ear.y = side * (back * 0.5 + this.earFlick[key] * 0.55 * (1 - flat) - forward * 0.12 + flat * 0.22);
      ear.z = -side * (back * 0.6 + flat * 0.78);
      // Ear tips are thin cartilage: they trail the head.
      const local = this.headVelocity.y * 0.03 - this.headVelocity.length() * 0.012;
      pose.earTips[key] = clamp(this.earTipSpring[key].step(local, 7, 0.3, dt), -0.35, 0.35);
    }
    pose.jaw = clamp01(this.mouthOpen) * 0.5;
  }

  /**
   * Pupils. Two things set them. One is the light: slits in the sun, an
   * almond indoors, wide after dark. The other is what is going on in the
   * cat, and that wins: hunting, frightened, spoiling for a fight or tearing
   * about the place, they go right out until there is only a thin ring of
   * colour left round them. And now and then they do it for nothing at all,
   * for a few seconds, as anybody who has lived with one can tell you.
   */
  private updatePupils(dt: number): void {
    const mood = this.mood;
    const locomotion = this.locomotion;
    const awake = 1 - clamp01(this.eyesClosed);
    this.thrill = damp(this.thrill, 0, 0.5, dt);
    this.notion = Math.max(0, this.notion - dt);
    // Not one that is dozing off, or being made much of.
    if (awake > 0.8 && mood.alert > 0.3 && this.pampered < 0.2) this.notionTimer -= dt;
    if (this.notionTimer <= 0) {
      this.notionTimer = this.notions.range(16, 42);
      this.notion = this.notions.range(2.5, 6);
    }
    const stirred = clamp01(Math.max(
      smoothstep(0.35, 0.85, mood.hunting),
      mood.annoyed * 0.95,
      locomotion.gallop * 0.75,
      smoothstep(0.05, 0.5, this.thrill),
      this.notion > 0 ? 0.95 : 0,
      mood.alert * 0.16,
    ));
    const rested = lerp(0.8, 0.02, Math.pow(clamp01(this.light), 0.7));
    // Never quite still: they are always hunting for the right size.
    const tremor = drift(this.time * 1.3, 23) * 0.025;
    const want = clamp01(lerp(rested, 1, stirred) + tremor);
    // They shut down against the light faster than they open up again; but a fright opens them in no time.
    this.pupils = damp(this.pupils, want, want < this.pupils ? 3.2 : lerp(1.6, 7, stirred), dt);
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

  /**
   * What there is under the tail, all the way along: it goes up over the rim
   * of a bed and hangs down off the edge of a shelf, and does not lie at the
   * height of the cat's feet on whatever is or is not there.
   */
  private layTail(ground: number): void {
    const { floors, points, segments } = this.tail;
    floors.length = 0;
    if (this.tailFloor !== null) return;
    // Up in the air there is nothing for it to lie on.
    for (let index = 0; index <= segments; index += 1) {
      const point = points[index] as THREE.Vector3;
      const near = index > 2 && point.y < ground + 0.16;
      floors.push(near && this.environment.sampleGround(point.x, point.z, Math.max(point.y, ground) + TAIL_UP, ground - TAIL_DOWN, tailGround) ? tailGround.y : Number.NaN);
    }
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
    this.layTail(ground);
    tail.step(dt, root, tailFrame, ground);
    this.copyTail();
  }
}

/** How far up a tail will be laid onto something, and how far down off something it will hang to lie, metres. */
const TAIL_UP = 0.07;
const TAIL_DOWN = 0.4;
/** The share of a breath spent breathing in. */
const BREATH_IN = 0.36;
/** How far a cat that is thoroughly pleased with itself lets its upper lids down: 1 would be shut. */
const SMUG_LIDS = 0.32;
/** How far from the middle of a hand the loose skin feels it, and how far from it the coat is laid flat, metres. */
const RUB_REACH = 0.11;
const PRESS_REACH = 0.056;
/** How long the coat stays down behind a hand, seconds. */
const WAKE_TIME = 0.28;
const scratch = new THREE.Vector3();
const strokePoint = new THREE.Vector3();
const strokeNormal = new THREE.Vector3();
const strokeRun = new THREE.Vector3();
const strokeVelocity = new THREE.Vector3();
const strokeInto = new THREE.Vector3();
const backRun = new THREE.Vector3();
const backUp = new THREE.Vector3();
const backAhead = new THREE.Vector3();
const backBehind = new THREE.Vector3();
const backMoved = new THREE.Vector3();
const backSkin = new THREE.Matrix4();
/** How far either side of a point on the back the line is looked at to tell which way it runs there, as a share of its length. */
const BACK_SPAN = 0.03;
const tailFrame = new THREE.Quaternion();
const tailGround = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const UP = new THREE.Vector3(0, 1, 0);
