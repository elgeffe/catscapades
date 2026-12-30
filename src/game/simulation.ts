import * as THREE from "three";
import type { LegId } from "../cat/anatomy";
import { Cat } from "../cat/cat";
import type { CatModel } from "../cat/cat-model";
import { CatController, createCommand, PAW_SIZE, SWIPE_REACH, type CatCommand, type NudgeTarget, type Posture } from "../cat/controller";
import type { GroundSample } from "../cat/environment";
import type { Foot } from "../cat/locomotion";
import { clamp } from "../core/math";
import { Human, type HumanMoment, type HumanMood, type HumanWorld } from "../human/human";
import type { HumanModel } from "../human/human-model";
import { Physics } from "../physics/physics";
import type { Home, Level } from "../world/level";
import { PLACES, type LevelId } from "../world/levels";
import type { PropKind } from "../world/prop-catalogue";
import { Props, type Prop } from "../world/props";
import { CatBody } from "./cat-body";
import { Dot, type DotCat } from "./dot";
import { Bird } from "./bird";
import { Cast } from "../cast/cast";
import type { CastModels, CastWorld, PlayerCat } from "../cast/world";
import { emptyRecord, type Choices, type StoryRecord } from "./record";
import { SCENES } from "./scenes";
import type { Scene } from "./scenes/scene";
import { Fly, type FlyThreat } from "./fly";

/**
 * The game without the picture: the flat, everything loose in it, the cat
 * and the rules that tie them together. It needs no renderer and no browser,
 * so tests can play it.
 *
 * Whoever is watching (the sound, the to-do list, the heads-up display) adds
 * a listener and is told what happens.
 */

export interface SimulationEvents {
  /** Something landed or was hit. `speed` is the change of velocity, m/s. */
  impact?(prop: Prop, speed: number): void;
  shatter?(prop: Prop): void;
  spill?(prop: Prop, where: THREE.Vector3): void;
  /** Something has come to rest lower than it started. */
  fall?(prop: Prop, drop: number): void;
  /** A paw has connected. */
  bat?(prop: Prop, paw: LegId): void;
  /** A paw that was lying against something has begun to push it along. */
  nudge?(prop: Prop, paw: LegId): void;
  swipe?(paw: LegId): void;
  pickUp?(prop: Prop): void;
  putDown?(prop: Prop): void;
  /** The cat has started a meow: how loud, 0..1, and how long it will take over it, seconds. */
  meow?(loudness: number, seconds: number): void;
  takeoff?(): void;
  landing?(impact: number): void;
  footfall?(foot: Foot, impact: number): void;
  scratch?(point: THREE.Vector3): void;
  posture?(posture: Posture): void;
  /** Anything a person in the flat could hear. Loudness 0..1. */
  noise?(position: THREE.Vector3, loudness: number, cause: NoiseCause): void;
  /** The cat has had a fright and is bolting. */
  startle?(): void;
  /** Left alone, the cat has started on something of its own. */
  leisure?(act: "yawn" | "wash" | "stretch"): void;
  /** The cat has sprung and come down with its forepaws at `paws`. */
  pounce?(paws: THREE.Vector3): void;
  /** The cat has caught the fly: under its paws, or out of the air with one. */
  catch?(how: "pounce" | "swat"): void;
  /** The cat's teeth have started chattering at something it cannot get at: they will meet at these moments, seconds from now. */
  chatter?(beats: readonly number[]): void;
  /** The cat has bitten the hand that was stroking it. */
  nip?(): void;
  /** The cat has come down on the red dot, and the dot was not there. */
  dot?(): void;
  /** The cat has its head in a full bowl. */
  eat?(): void;
  /** Somebody said something: the person who lives here, or, if `where` is given, somebody else, there. */
  says?(text: string, mood: HumanMood, where?: THREE.Vector3): void;
  /** Something has happened that the story of the place may care about: "flock:up:pigeons", "warden:netted". */
  story?(beat: string, where?: THREE.Vector3): void;
  /** A line that could go more than one way has gone one of them. */
  choice?(line: keyof Choices, way: string): void;
  /** The cat has been put back where it last was safe: it fell, or it was caught. */
  rescue?(why: string): void;
  /** Something happened to the person: they tripped, they came running, they filled the bowl... */
  moment?(moment: HumanMoment): void;
}

export type NoiseCause = "crash" | "thud" | "meow" | "scratch" | "landing";

export interface SimulationOptions {
  /** Build the meshes as well as the colliders. */
  readonly visual?: boolean;
  /** The cat to show; leave out to run without one. */
  readonly model?: CatModel;
  /** The person to show; leave out to run them unseen. */
  readonly humanModel?: HumanModel;
  /** False leaves the flat to the cat alone. */
  readonly human?: boolean;
  /** False leaves it without a fly. */
  readonly fly?: boolean;
  /** Which place this is. Left out, it is the flat. */
  readonly level?: LevelId;
  /** False leaves the place without its scene: nobody in it but the cat, and nothing going on. */
  readonly scene?: boolean;
  /** What the story remembers of how it has gone so far. Nothing, if left out. */
  readonly record?: StoryRecord;
  /** Where the pictures of whoever else is here come from. Left out, they are not seen. */
  readonly models?: CastModels;
}

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const qa = new THREE.Quaternion();
const forward = new THREE.Vector3();
const strikeFrom = new THREE.Vector3();
const strikeTo = new THREE.Vector3();
const groundSample: GroundSample = { y: 0, normal: new THREE.Vector3(0, 1, 0) };
const DOWN = new THREE.Vector3(0, -1, 0);
/** How far beyond a thing's own edge to look for a drop, metres; nearest first. */
const EDGE_REACH = [0.1, 0.2, 0.32] as const;
/** Ways to tip something heavy, as turns from straight away; the first with room wins. */
const TIP_OFFSETS = [0, 0.9, -0.9, 1.8, -1.8, Math.PI] as const;
/**
 * The slow push. The heaviest thing a paw laid against it will shift, kg;
 * how far from its chest the cat will go on trying, metres; and how high up
 * the thing the paw is laid, least and most, above what it stands on.
 */
const NUDGE_MASS = 1.5;
const NUDGE_RANGE = 0.6;
const NUDGE_HEIGHT = [0.022, 0.09] as const;
/**
 * A cat pushing something along has the edge in mind. Ways it will bend the
 * push to get it there, as turns from straight away from itself; and how far
 * ahead it looks for the edge, metres, and in what steps.
 */
const NUDGE_BENDS = [0, 0.22, -0.22, 0.44, -0.44] as const;
const NUDGE_FORESIGHT = 0.5;
const NUDGE_STEP = 0.05;
/** How far off the cat will catch somebody's eye while it is about it, metres. */
const AUDIENCE_RANGE = 9;
/** How far up towards the sun to look for whatever is throwing a shadow, out of doors, metres. */
const SKY = 30;
/** How thick through somebody standing with the cat in their hands is, metres from the middle of them. */
const HOLDER_GIRTH = 0.2;
/** How near a lap the cat has to be before it is worth asking whether it could jump up on it, metres; and how near the middle of it a jump has to land to count. */
const LAP_NEAR = 1.3;
const LAP_ON = 0.3;
/** How far below the top of a lap the cat has to be standing for getting onto it to be a jump: a little more than the planner takes for a step. */
const LAP_UP = 0.14;
/** The cat's own things: small, light, and worth springing on. */
const PLAYTHINGS: ReadonlySet<PropKind> = new Set<PropKind>(["toyMouse", "yarn", "paperBall"]);
/** How near the fly the forepaws have to come down to have it, metres. */
const CATCH_REACH = 0.13;
/** How near it a striking paw has to pass to knock it out of the air. */
const SWAT_REACH = 0.075;
/** How long a paw takes to get to where it is sent, seconds: a fly has to be led by that much. */
const SWAT_LEAD = 0.14;
/** How far in front of its chest a fly has the cat's paw twitching, metres. Rather further than the paw goes. */
const SWAT_NEAR = 0.45;

/** How often where the cat stands is taken note of as somewhere to put it back, seconds. */
const SAFE_EVERY = 0.4;
/**
 * Going over the edge of a place that has one (`Level.pit`). A cat that is
 * walking or creeping stops at an edge, as it does at the edge of a table.
 * One that runs flat out at it for this long, seconds, goes over; so does
 * one that jumps at it with nowhere to land.
 */
const OVER_AFTER = 0.3;
/** How far ahead there has to be nothing, metres, and how far down, for that to be the edge of the place and not of a step. */
const BRINK = 0.45;
const BOTTOMLESS = 3.4;
/** How it goes off: forwards and a little up, m/s. */
const FALL_OUT = 2.3;
const FALL_UP = 1.4;
const idle = createCommand();

export class Simulation implements HumanWorld, CastWorld {
  static async create(options: SimulationOptions = {}): Promise<Simulation> {
    const physics = await Physics.create();
    return new Simulation(physics, options);
  }

  readonly levelId: LevelId;
  readonly level: Level;
  readonly props: Props;
  readonly cat: Cat;
  readonly controller: CatController;
  readonly body: CatBody;
  /** What the cat has in its mouth. */
  carried: Prop | null = null;
  /** What a paw would go for if asked now. */
  focus: Prop | null = null;
  /** What the mouth would go for: the nearest thing in front that can be carried. */
  pickable: Prop | null = null;
  /** The person who lives here, unless the flat was built without one. */
  readonly human: Human | null;
  /** The fly, unless the flat was built without one. */
  readonly fly: Fly | null;
  /** True while the fly is in the air close enough in front of the cat to be worth a paw. */
  flyNear = false;
  /** The spot of light the person plays with the cat with. Off until somebody shines it. */
  readonly dot: Dot;
  /** How much is left in the food bowl, 0..1. */
  kibble = 0;
  time = 0;
  /** Everybody else: strangers, other cats, birds, dogs. Empty where there is nobody. */
  readonly cast = new Cast();
  /** The player's cat as everybody else sees it. */
  readonly player: PlayerCat = {
    chest: new THREE.Vector3(),
    centre: new THREE.Vector3(),
    head: new THREE.Vector3(),
    yaw: 0,
    speed: 0,
    ground: 0,
    posture: "stand",
    sneaking: false,
    puffed: 0,
    blinking: 0,
    airborne: false,
    carrying: null,
    meowed: false,
  };
  readonly record: StoryRecord;
  readonly models: CastModels | null;
  /** What goes on here, if anything does. */
  readonly scene: Scene | null;
  /** When it is next time to see how bright it is where the cat is, on the clock of `time`. */
  private lightAt = 0;
  /** The lamps of the place (by their tags) that are out tonight: the scene says, as it is set out. */
  readonly unlit = new Set<string>();
  /** Something the camera should follow instead of the cat, while it is set: the chain going off, in the finale. */
  watching: THREE.Vector3 | null = null;
  /**
   * Dotted lines the scene wants drawn, from one thing to what it would hit
   * if it went: `lit` when the far end is ready too, so the line joins up.
   * The scene keeps the list; whoever draws the game draws it.
   */
  readonly guides: { readonly from: THREE.Vector3; readonly to: THREE.Vector3; lit: boolean }[] = [];
  /** Where the cat last stood that it could be put back: somewhere solid, with nothing after it. */
  readonly safe = { position: new THREE.Vector3(), yaw: 0 };
  /** Seconds for which wherever the cat is is no place to put it back to: something is after it. */
  hunted = 0;
  private safeClock = 0;
  /** A fall off the place, while one is under way: where the cat has got to, and how fast. */
  private fall: { readonly position: THREE.Vector3; readonly velocity: THREE.Vector3; yaw: number } | null = null;
  private brink = 0;
  private jumpWasDown = false;
  private meowing = false;
  private readonly listeners: SimulationEvents[] = [];
  private readonly pawPrevious = new THREE.Vector3();
  private readonly batted = new Set<Prop>();
  private wasStriking = false;
  /** Props the cat has just dropped, and how long until it can touch them again. */
  private readonly loose = new Map<Prop, number>();
  private readonly interestPoint = new THREE.Vector3();
  private readonly toyPoint = new THREE.Vector3();
  private readonly lapTop = new THREE.Vector3();
  private toyProp: Prop | null = null;
  private readonly swatPoint = new THREE.Vector3();
  private readonly threat = { position: new THREE.Vector3(), yaw: 0, speed: 0, sprung: false as boolean } satisfies FlyThreat;
  private readonly dotCat = { position: new THREE.Vector3(), floor: 0, yaw: 0, committed: false as boolean, sprung: false as boolean } satisfies DotCat;
  /** Which of the things it could be after the cat has its eye on. */
  private preyKind: "fly" | "dot" | null = null;
  private readonly pawBones: Record<"FL" | "FR", THREE.Bone>;
  /** What the paw that last went up was going for, if that was a thing. */
  private aimedAt: Prop | null = null;
  /** What the cat has a paw laid on, for as long as it has; and which way it has settled on pushing it. */
  private meddled: Prop | null = null;
  private readonly nudgeWay = new THREE.Vector3();
  private readonly audiencePoint = new THREE.Vector3();
  /** Where a hand is on the cat, and how firmly: as the human last said, and good for one step. */
  private touchAlong = 0;
  private touchWeight = 0;
  private touchNear = 0;

  private constructor(readonly physics: Physics, options: SimulationOptions) {
    this.levelId = options.level ?? "flat";
    const place = PLACES[this.levelId];
    this.level = place.build(physics, options.visual ?? false);
    this.props = new Props(physics);
    this.props.spawnAll(this.level.props);
    this.cat = new Cat(physics.environment, { model: options.model });
    this.cat.place(this.level.catStart.position, this.level.catStart.yaw);
    this.pawBones = { FL: this.cat.skeleton.bone("toesF.L"), FR: this.cat.skeleton.bone("toesF.R") };
    this.controller = new CatController(this.cat, {
      swipeTarget: (_from, _forward, out) => {
        // A fly in reach of a paw comes before anything that will still be there afterwards.
        this.aimedAt = this.flyNear ? null : this.focus;
        if (this.flyNear) {
          out.copy(this.swatPoint);
          return true;
        }
        if (!this.focus) return false;
        out.copy(this.focus.position);
        return true;
      },
      bite: (mouth) => this.bite(mouth),
      release: (velocity) => this.release(velocity),
      onMeow: (loudness, seconds) => {
        this.meowing = true;
        this.emit("meow", loudness, seconds);
        this.noise(this.cat.locomotion.chest, 0.55 * loudness, "meow");
      },
      onSwipe: (paw) => {
        this.emit("swipe", paw);
        // A paw going up is plain to anything sitting in front of it.
        const fly = this.fly;
        if (fly && fly.state === "perched" && fly.position.distanceToSquared(this.cat.locomotion.chest) < 0.6 * 0.6) fly.scare(this.cat.locomotion.chest);
      },
      nudgeTarget: (out) => this.nudgeTarget(out),
      onNudge: (paw) => {
        if (this.meddled) this.emit("nudge", this.meddled, paw);
      },
      onTakeoff: () => this.emit("takeoff"),
      onLanding: (impact) => {
        this.emit("landing", impact);
        if (impact > 2.2) this.noise(this.cat.locomotion.chest, clamp((impact - 1.5) * 0.08, 0, 0.3), "landing");
      },
      onFootfall: (foot, impact) => this.emit("footfall", foot, impact),
      onScratch: (point) => {
        this.emit("scratch", point);
        this.noise(point, 0.22, "scratch");
      },
      onPosture: (posture) => this.emit("posture", posture),
      onStartle: () => this.emit("startle"),
      onLeisure: (act) => this.emit("leisure", act),
      onPounce: (paws) => this.pounced(paws),
      onChatter: (beats) => this.emit("chatter", beats),
      onNip: () => {
        // Teeth on nothing make no sound, and nobody minds them.
        if (!this.human?.nipped()) return false;
        this.emit("nip");
        return true;
      },
    });
    this.body = new CatBody(physics, this.cat);
    this.props.listener = {
      onImpact: (prop, speed) => {
        this.emit("impact", prop, speed);
        const loudness = clamp(prop.spec.loudness * (speed / 3), 0, 1);
        if (loudness > 0.05) this.noise(prop.position, loudness, loudness > 0.45 ? "crash" : "thud");
      },
      onShatter: (prop) => {
        this.emit("shatter", prop);
        this.human?.sawShatter(prop);
        this.noise(prop.position, 1, "crash");
      },
      onSpill: (prop, where) => this.emit("spill", prop, where),
      onFall: (prop, drop) => this.emit("fall", prop, drop),
    };
    // Nobody is in who does not live here, or who is out for the morning.
    this.human = options.human === false || !place.human || !this.level.home ? null : new Human(this, options.humanModel ?? null);
    this.fly = options.fly === false || !place.fly ? null
      : place.fly === "bird" ? new Bird(physics, this.level.flyHaunt, this.level.perches ?? [])
      : new Fly(physics, this.level.flyHaunt);
    this.dot = new Dot(physics);
    this.record = options.record ?? emptyRecord();
    this.models = options.models ?? null;
    this.safe.position.copy(this.level.catStart.position);
    this.safe.yaw = this.level.catStart.yaw;
    this.updatePlayer();
    this.scene = options.scene === false ? null : (SCENES[this.levelId]?.(this) ?? null);
  }

  /** Adds someone to tell about what happens. */
  listen(listener: SimulationEvents): void {
    this.listeners.push(listener);
  }

  private emit<K extends keyof SimulationEvents>(name: K, ...args: Parameters<NonNullable<SimulationEvents[K]>>): void {
    for (const listener of this.listeners) {
      const handler = listener[name] as ((...values: Parameters<NonNullable<SimulationEvents[K]>>) => void) | undefined;
      handler?.apply(listener, args);
    }
  }

  /** Reports a sound made at `position`. */
  noise(position: THREE.Vector3, loudness: number, cause: NoiseCause): void {
    this.emit("noise", position, loudness, cause);
    this.human?.hear(position, loudness, cause);
    this.cast.hear(position, loudness);
    if (this.fly && loudness > 0.3 && this.fly.position.distanceToSquared(position) < 2.5 * 2.5) this.fly.scare(position);
  }

  // ---- what the person can see of the world, and do to it ----------------------------------

  /** What makes this place somewhere a person lives. Only they ask, and they are only here if it is. */
  get home(): Home {
    const home = this.level.home;
    if (!home) throw new Error(`Nobody lives in "${this.levelId}".`);
    return home;
  }

  /** True when the cat has its nose over a full bowl. */
  get canEat(): boolean {
    const bowl = this.level.bowl;
    if (!bowl || !this.bowlFull || this.carried) return false;
    const mouth = this.controller.mouth(vc);
    return Math.hypot(mouth.x - bowl.x, mouth.z - bowl.z) < 0.3 && Math.abs(mouth.y - bowl.y) < 0.45;
  }

  get bowlFull(): boolean {
    return this.kibble > 0.02;
  }

  set bowlFull(full: boolean) {
    this.kibble = full ? 1 : 0;
  }

  catCentre(out: THREE.Vector3): THREE.Vector3 {
    const locomotion = this.cat.locomotion;
    return out.copy(locomotion.chest).add(locomotion.pelvis).multiplyScalar(0.5);
  }

  get catGround(): number {
    return this.cat.locomotion.frontPoint.y;
  }

  get catAirborne(): boolean {
    // Let go of with nothing under it, it is in the air from that moment, and not at the feet of whoever let go: not only once it has begun to fall.
    return this.controller.jump.airborne || this.controller.hang.falling;
  }

  get catPosture(): Posture {
    return this.controller.posture;
  }

  get catMeddling(): Prop | null {
    return this.controller.nudging ? this.meddled : null;
  }

  /** True if a tap of the jump button now would put the cat on somebody's lap. */
  get lapAhead(): boolean {
    // The cheap question first: there has to be one close by, and up from where the cat is.
    const lap = this.controller.welcome;
    if (!lap) return false;
    const landing = this.controller.wouldLeapTo();
    return landing !== null && Math.abs(landing.y - lap.y) < 0.04 && Math.hypot(landing.x - lap.x, landing.z - lap.z) < LAP_ON;
  }

  /**
   * The top of a lap the cat could jump up onto from where it is: somebody
   * is sitting with one, it is close by, and the cat is below it, on the
   * floor or on the coffee table in front of them, and not already up on the
   * sofa beside them, from where it is a step and not a jump.
   */
  private lapInReach(): THREE.Vector3 | null {
    const human = this.human;
    const lap = this.lapTop;
    if (!human || !human.lapPoint(lap)) return null;
    const centre = this.cat.centre(va);
    return Math.hypot(lap.x - centre.x, lap.z - centre.z) <= LAP_NEAR && this.catGround <= lap.y - LAP_UP ? lap : null;
  }

  /** What a paw would be laid on and pushed along if the swat button were held down now: the thing in front of the cat, if a paw could shift it. */
  get pushable(): Prop | null {
    const focus = this.focus;
    return focus && !this.flyNear && this.canNudge(focus) ? focus : null;
  }

  get catNudges(): number {
    return this.controller.nudges;
  }

  startleCat(fromX: number, fromZ: number): void {
    this.controller.startle(fromX, fromZ);
  }

  shiftCat(yaw: number): void {
    this.controller.shift(yaw);
  }

  catBack(along: number, out: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 {
    return this.cat.backPoint(along, out, normal);
  }

  get catBackLength(): number {
    return this.cat.backLength;
  }

  touchCat(along: number, weight: number, near: number): void {
    this.touchAlong = along;
    this.touchWeight = weight;
    this.touchNear = near;
  }

  catRibs(out: THREE.Vector3, turn: THREE.Quaternion): number {
    return this.cat.ribs(out, turn);
  }

  takeCat(at: THREE.Vector3, turn: THREE.Quaternion): boolean {
    if (!this.controller.pickUp(at, turn)) return false;
    this.holdCat();
    return true;
  }

  carryCat(at: THREE.Vector3, turn: THREE.Quaternion): void {
    this.holdCat();
    this.controller.holdAt(at, turn);
  }

  dropCat(): void {
    this.controller.putDown();
  }

  get catHeld(): boolean {
    return this.controller.held;
  }

  get catStanding(): boolean {
    return this.controller.hang.standing;
  }

  get catStruggle(): number {
    return this.controller.hang.struggle;
  }

  /** Tells the cat who has it: where they stand, for its hindquarters to keep out of. */
  private holdCat(): void {
    const human = this.human;
    if (!human) return;
    const holder = this.controller.hang.holder;
    holder.x = human.position.x;
    holder.z = human.position.z;
    holder.radius = HOLDER_GIRTH;
  }

  nudgeCat(x: number, z: number): void {
    this.controller.push.set(x, 0, z);
  }

  humanSays(text: string, mood: HumanMood): void {
    this.emit("says", text, mood);
  }

  // ---- what everybody else can do to the world ------------------------------------------------

  say(text: string, mood: HumanMood, where: THREE.Vector3): void {
    this.emit("says", text, mood, where);
  }

  tell(beat: string, where?: THREE.Vector3): void {
    // How it goes between this cat and others is its name among cats: word gets round.
    const [what, how, who] = beat.split(":");
    if (what === "standoff" && who) {
      const record = this.record;
      if (how === "friends" && !record.friends.includes(who)) {
        record.friends.push(who);
        record.name = Math.min(5, record.name + 1);
      } else if (how === "faced") record.name = Math.max(-5, record.name - 1);
    }
    this.emit("story", beat, where);
  }

  /** A line that could go more than one way has gone one: it is remembered, and whoever keeps the record is told. */
  choose<K extends keyof Choices>(line: K, way: NonNullable<Choices[K]>): void {
    if (this.record.choices[line] !== undefined) return;
    this.record.choices[line] = way;
    this.emit("choice", line, way);
  }

  snatch(): Prop | null {
    const prop = this.carried;
    if (!prop) return null;
    this.carried = null;
    this.controller.drop();
    this.props.release(prop, va.set(0, 0, 0));
    return prop;
  }

  /**
   * Puts the cat back where it last was safe, or at `to`, with nothing in
   * its mouth. It is the worst that happens to it anywhere: nothing that has
   * been ticked is lost.
   */
  rescue(why: string, to?: { readonly position: THREE.Vector3; readonly yaw: number }): void {
    const dropped = this.snatch();
    if (dropped) this.props.place(dropped, dropped.home, dropped.homeYaw);
    const spot = to ?? this.safe;
    this.fall = null;
    this.brink = 0;
    this.teleport(spot.position, spot.yaw);
    this.hunted = 0;
    this.emit("rescue", why);
  }

  /** Brings what everybody else sees of the cat up to date. */
  private updatePlayer(): void {
    const player = this.player;
    const locomotion = this.cat.locomotion;
    const controller = this.controller;
    player.chest.copy(locomotion.chest);
    this.catCentre(player.centre);
    player.head.copy(this.cat.rig.pose.headPosition);
    player.yaw = locomotion.yaw;
    player.speed = Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
    player.ground = locomotion.frontPoint.y;
    player.posture = controller.posture;
    player.sneaking = locomotion.crouch > 0.5 && player.speed < 0.7;
    player.puffed = controller.puffed;
    player.blinking = controller.blinking;
    player.airborne = this.catAirborne;
    player.carrying = this.carried;
    // How bright it is for its eyes does not change from one frame to the next, and asking what the sun gets to is work.
    if (this.time >= this.lightAt) {
      this.lightAt = this.time + 0.2;
      const { night, dawn, openAir } = this.level;
      this.cat.light = night ? 0.06 : this.sunlit(player.head) ? (dawn ? 0.75 : 1) : dawn ? 0.35 : openAir ? 0.6 : 0.42;
    }
    player.meowed = this.meowing;
    this.meowing = false;
  }

  /** Moves everybody else on, and sees that the cat has not fallen off the world. */
  private updateCast(dt: number): void {
    this.updatePlayer();
    this.cast.update(dt);
    this.scene?.update(dt);
    const player = this.player;
    this.hunted = Math.max(0, this.hunted - dt);
    const pit = this.level.pit;
    if (pit !== undefined && player.centre.y < pit) {
      this.rescue("fell");
      return;
    }
    if (this.fall) return;
    this.safeClock += dt;
    if (this.safeClock < SAFE_EVERY) return;
    this.safeClock = 0;
    if (this.hunted > 0 || player.airborne || this.controller.jump.active || this.controller.held || this.controller.spooked > 0 || player.speed > 2.4) return;
    // Solid ground, with some of it all round: not the very edge of a roof.
    const at = player.centre;
    for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]] as const) {
      if (!this.physics.groundBelow(at.x + dx, at.z + dz, player.ground + 0.25, player.ground - 0.25, groundSample)) return;
    }
    this.safe.position.set(at.x, player.ground, at.z);
    this.safe.yaw = player.yaw;
  }

  /**
   * Sees whether the cat has gone over the edge of the place: run at it
   * flat out, or jumped at it with nothing to jump to. From then on it
   * falls, and when it is far enough down it is fetched back (`rescue`).
   */
  private updateBrink(dt: number, command: CatCommand): void {
    const letGo = this.jumpWasDown && !command.jump;
    this.jumpWasDown = command.jump;
    const controller = this.controller;
    const locomotion = this.cat.locomotion;
    if (this.level.pit === undefined || controller.jump.active || controller.held || controller.posture !== "stand") {
      this.brink = 0;
      return;
    }
    const pushing = Math.hypot(command.moveX, command.moveZ) > 0.5;
    const running = command.sprint && pushing && locomotion.atLedge;
    this.brink = running ? this.brink + dt : 0;
    if (!letGo && this.brink < OVER_AFTER) return;
    // Which way: the way it is being steered at a run, the way it faces for a jump.
    const yaw = running ? Math.atan2(command.moveX, command.moveZ) : locomotion.yaw;
    const from = this.catCentre(va);
    const front = locomotion.frontPoint;
    const ground = front.y;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Nothing just past its front paws, nor where it would come down, nor a stride beyond that: the edge of the place.
    for (const ahead of [BRINK * 0.5, BRINK, BRINK * 2]) {
      if (this.physics.groundBelow(front.x + sin * ahead, front.z + cos * ahead, ground + 0.4, ground - BOTTOMLESS, groundSample)) return;
    }
    this.brink = 0;
    const dropped = this.snatch();
    if (dropped) this.props.place(dropped, dropped.home, dropped.homeYaw);
    this.fall = { position: new THREE.Vector3(from.x, ground, from.z), velocity: new THREE.Vector3(sin * FALL_OUT, FALL_UP, cos * FALL_OUT), yaw };
    this.emit("story", "fell", from);
  }

  humanMoment(moment: HumanMoment): void {
    this.emit("moment", moment);
  }

  shineDot(from: THREE.Vector3 | null, facing = 0): void {
    if (from) this.dot.shine(from, facing);
    else this.dot.switchOff();
  }

  get dotPoint(): THREE.Vector3 | null {
    return this.dot.on ? this.dot.position : null;
  }

  get dotPounces(): number {
    return this.dot.pounced;
  }

  /** Puts the cat somewhere else, at rest. */
  teleport(position: THREE.Vector3, yaw: number): void {
    this.cat.place(position, yaw);
    this.body.reset();
  }

  /** Moves the cat along with something it is standing on that has moved. */
  carry(dx: number, dz: number): void {
    if (!this.controller.jump.active) this.cat.locomotion.carry(dx, dz);
  }

  /** Advances everything by `dt` seconds with the cat doing what `command` asks. */
  step(dt: number, command: CatCommand): void {
    this.time += dt;
    const controller = this.controller;
    this.updateFocus();
    controller.interest = this.pickInterest();
    controller.reachFor = this.canEat ? this.level.bowl : this.pickable ? this.pickable.position : null;
    // A light being waved about under its nose comes before a fly somewhere in the room.
    const dot = this.dot;
    const fly = this.fly;
    this.preyKind = dot.on ? "dot" : fly?.about ? "fly" : null;
    controller.prey = dot.on ? dot.position : fly?.about ? fly.position : null;
    controller.preySitting = dot.on ? dot.still : fly?.state === "perched";
    // A fly is watched when there is nothing better to do. The dot is another matter.
    controller.enthralled = dot.on;
    this.flyNear = this.reachFly();
    controller.toy = this.pickToy();
    controller.welcome = this.lapInReach();
    // While somebody has the cat in their hands it goes where they go: so they move first, and it is posed where that leaves their hands.
    const inHands = controller.held;
    if (inHands) this.updateHuman(dt);
    // In somebody's hands there is no question who is looking at it.
    controller.audience = inHands ? (this.human?.body.eyes(this.audiencePoint) ?? null) : controller.nudging || controller.gloating ? this.findAudience() : null;
    controller.touch.along = this.touchAlong;
    controller.touch.weight = this.touchWeight;
    controller.touch.near = this.touchNear;
    // Their head is over the rest of them whether they are standing or sat back in a sofa. Their feet are not.
    controller.touch.side = this.human ? this.sideOf(this.human.body.eyes(va)) : 0;
    const fall = this.fall;
    if (fall) {
      // Nothing to be done about it now but come down.
      fall.velocity.y -= 9.81 * dt;
      fall.position.addScaledVector(fall.velocity, dt);
      this.teleport(fall.position, fall.yaw);
      controller.update(dt, idle);
    } else {
      controller.update(dt, command);
      this.updateBrink(dt, command);
    }
    if (!controller.nudging) this.meddled = null;
    this.updateStrike(dt);
    // A paw that is lying against something is as solid as the rest of the cat: that is what pushes the thing along.
    const laid = controller.nudgePaw;
    // Hanging from a pair of hands it shoves nothing, any more than it does in the air: it is being lifted over things, not walked into them.
    this.body.update(laid === "FL" || laid === "FR" ? laid : null, controller.jump.airborne || controller.hang.active);
    this.updateCarry();
    if (controller.eating > 0 && !this.snacking) this.kibble = Math.max(0, this.kibble - dt / 3.4);
    if (!inHands) this.updateHuman(dt);
    this.updateCast(dt);
    this.updateFly(dt);
    this.updateDot(dt);
    this.physics.step(dt);
    this.props.update(dt);
    for (const [prop, left] of this.loose) {
      if (left > dt) {
        this.loose.set(prop, left - dt);
        continue;
      }
      this.loose.delete(prop);
      if (!prop.broken && !prop.held) this.physics.setLayer(prop.body, "prop");
    }
  }

  private updateHuman(dt: number): void {
    // A hand is on the cat for as long as somebody goes on saying so.
    this.touchWeight = 0;
    this.touchNear = 0;
    this.human?.update(dt);
  }

  /** True if the sun reaches `point` through a window. */
  sunlit(point: THREE.Vector3): boolean {
    const sun = this.level.sun;
    if (this.level.openAir) {
      // Out of doors it is in the sun unless something stands between: a fence, a shed, a tree.
      va.copy(sun).multiplyScalar(-1);
      vb.copy(point).addScaledVector(va, 0.2);
      return this.physics.raycast(vb, va, SKY, "solid") >= SKY;
    }
    for (const opening of this.level.sunWindows) {
      const travel = opening.along === "x" ? sun.z : sun.x;
      if (Math.abs(travel) < 1e-4) continue;
      // Walk back up the ray to the plane of the wall.
      const distance = ((opening.along === "x" ? point.z : point.x) - opening.fixed) / travel;
      if (distance <= 0.05) continue;
      const across = (opening.along === "x" ? point.x - sun.x * distance : point.z - sun.z * distance);
      const height = point.y - sun.y * distance;
      if (across < opening.from || across > opening.to || height < opening.bottom || height > opening.top) continue;
      va.copy(sun).multiplyScalar(-1);
      const reach = Math.max(0, distance - 0.2);
      if (this.physics.raycast(point, va, reach, "solid") >= reach) return true;
    }
    return false;
  }

  // ---- what the cat is paying attention to -------------------------------------------------

  private updateFocus(): void {
    const locomotion = this.cat.locomotion;
    const chest = locomotion.chest;
    forward.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
    const floor = locomotion.frontPoint.y;
    let best: Prop | null = null;
    let bestScore = Infinity;
    let pick: Prop | null = null;
    let pickScore = Infinity;
    for (const prop of this.props.all) {
      if (prop.broken || prop.held) continue;
      const dx = prop.position.x - chest.x;
      const dz = prop.position.z - chest.z;
      const along = dx * forward.x + dz * forward.z;
      const flat = Math.hypot(dx, dz);
      const reach = 0.44 + prop.spec.radius * 0.6;
      if (along < -0.03 || flat > reach) continue;
      const dy = prop.position.y - floor;
      if (dy < -0.12 || dy > 0.34 + prop.spec.radius) continue;
      const score = flat - along * 0.35;
      if (score - (prop === this.focus ? 0.03 : 0) < bestScore) {
        bestScore = score - (prop === this.focus ? 0.03 : 0);
        best = prop;
      }
      if (prop.spec.carry !== undefined && score - (prop === this.pickable ? 0.03 : 0) < pickScore) {
        pickScore = score - (prop === this.pickable ? 0.03 : 0);
        pick = prop;
      }
    }
    this.focus = best;
    this.pickable = this.carried ? null : pick;
  }

  private pickInterest(): THREE.Vector3 | null {
    // Anything on the move nearby is the most interesting thing in the world.
    const chest = this.cat.locomotion.chest;
    let best: Prop | null = null;
    let bestSpeed = 0.35;
    for (const prop of this.props.all) {
      if (prop.broken || prop.held) continue;
      const speed = prop.velocity.length();
      if (speed <= bestSpeed) continue;
      if (prop.position.distanceToSquared(chest) > 2.6 * 2.6) continue;
      bestSpeed = speed;
      best = prop;
    }
    const chosen = best ?? this.focus;
    return chosen ? this.interestPoint.copy(chosen.position) : null;
  }

  /** The nearest of its toys lying on the floor in front of the cat, near enough to spring on. */
  private pickToy(): THREE.Vector3 | null {
    const locomotion = this.cat.locomotion;
    const chest = locomotion.chest;
    const floor = locomotion.frontPoint.y;
    const fx = Math.sin(locomotion.yaw);
    const fz = Math.cos(locomotion.yaw);
    let best: Prop | null = null;
    let bestScore = Infinity;
    for (const prop of this.props.all) {
      if (prop.broken || prop.held || !PLAYTHINGS.has(prop.kind)) continue;
      const dx = prop.position.x - chest.x;
      const dz = prop.position.z - chest.z;
      const flat = Math.hypot(dx, dz);
      if (flat < 0.2 || flat > 1.7 || Math.abs(prop.position.y - floor) > 0.12) continue;
      const along = (dx * fx + dz * fz) / flat;
      if (along < 0.5) continue;
      const score = flat * (2 - along);
      if (score < bestScore) {
        bestScore = score;
        best = prop;
      }
    }
    this.toyProp = best;
    return best ? this.toyPoint.copy(best.position) : null;
  }

  /** What the cat would spring on if the jump button were held now: the fly, the red dot, one of its toys, or nothing. */
  pounceTarget(): Prop | "fly" | "dot" | null {
    const kind = this.controller.wouldPounce();
    return kind === "prey" ? this.preyKind : kind === "toy" ? this.toyProp : null;
  }

  // ---- the fly ---------------------------------------------------------------------------------

  /** True while the cat is eating something it caught, not its dinner. */
  private snacking = false;

  /**
   * Works out where a paw sent now would meet the fly, and whether it is
   * worth sending one. Only in the air: one that is sitting sees a paw coming.
   */
  private reachFly(): boolean {
    const fly = this.fly;
    // A bird on the wing is not to be had with a paw.
    if (!fly || fly.kind !== "fly" || fly.state !== "flying") return false;
    const locomotion = this.cat.locomotion;
    const chest = locomotion.chest;
    const point = this.swatPoint.copy(fly.position).addScaledVector(fly.velocity, SWAT_LEAD);
    const dx = point.x - chest.x;
    const dz = point.z - chest.z;
    const flat = Math.hypot(dx, dz);
    const rise = point.y - locomotion.frontPoint.y;
    if (flat > SWAT_NEAR || dx * Math.sin(locomotion.yaw) + dz * Math.cos(locomotion.yaw) < 0.05 || rise < -0.02 || rise > 0.45) return false;
    // No stepping up to it first: the paw goes as far that way as it can from where the cat stands.
    if (flat > SWIPE_REACH) {
      point.x = chest.x + (dx / flat) * SWIPE_REACH;
      point.z = chest.z + (dz / flat) * SWIPE_REACH;
    }
    return true;
  }

  private updateFly(dt: number): void {
    const fly = this.fly;
    if (!fly) return;
    const controller = this.controller;
    const locomotion = this.cat.locomotion;
    if (controller.eating <= 0) this.snacking = false;
    const threat = this.threat;
    threat.position.copy(locomotion.chest);
    threat.yaw = locomotion.yaw;
    threat.speed = Math.hypot(locomotion.velocity.x, locomotion.velocity.z);
    threat.sprung = controller.jump.active;
    fly.update(dt, threat);
    // Somebody walking past is as bad as a cat.
    const human = this.human;
    if (human && fly.state === "perched" && fly.position.y < 1.9) {
      const person = human.position;
      if (Math.hypot(person.x - fly.position.x, person.z - fly.position.z) < 0.55) fly.scare(person);
    }
  }

  private updateDot(dt: number): void {
    const dot = this.dot;
    if (!dot.on) return;
    const controller = this.controller;
    const locomotion = this.cat.locomotion;
    const cat = this.dotCat;
    cat.position.copy(locomotion.chest);
    cat.floor = locomotion.frontPoint.y;
    cat.yaw = locomotion.yaw;
    cat.committed = controller.aiming && controller.quarry !== null && controller.quarry === controller.prey;
    cat.sprung = controller.jump.active;
    dot.update(dt, cat);
  }

  /** The cat has come down with both forepaws at `paws`. Returns true if the fly was under them. */
  private pounced(paws: THREE.Vector3): boolean {
    this.emit("pounce", paws);
    const locomotion = this.cat.locomotion;
    // The red dot is never there by the time the paws are.
    const dot = this.dot;
    if (dot.on && Math.hypot(dot.position.x - paws.x, dot.position.z - paws.z) < CATCH_REACH && Math.abs(dot.position.y - paws.y) < 0.2) {
      dot.flee(paws, this.dotCat);
      this.emit("dot");
    }
    // Anything small and loose there shoots out from under them.
    for (const prop of this.props.all) {
      if (prop.broken || prop.held || !PLAYTHINGS.has(prop.kind)) continue;
      const dx = prop.position.x - paws.x;
      const dz = prop.position.z - paws.z;
      const flat = Math.hypot(dx, dz);
      if (flat > prop.spec.radius + 0.07 || Math.abs(prop.position.y - paws.y) > 0.16) continue;
      // Onwards, and out to whichever side of the paws it was already on.
      const direction = vc.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
      if (flat > 0.006) {
        direction.x += (dx / flat) * 0.9;
        direction.z += (dz / flat) * 0.9;
      }
      direction.normalize().multiplyScalar(prop.spec.mass * 2.1);
      direction.y = prop.spec.mass * 1.1;
      this.props.strike(prop, direction, vb.copy(prop.position));
      this.emit("bat", prop, "FL");
    }
    const fly = this.fly;
    if (!fly?.about) return false;
    const rise = fly.position.y - paws.y;
    if (Math.hypot(fly.position.x - paws.x, fly.position.z - paws.z) > CATCH_REACH || rise < -0.05 || rise > 0.2) return false;
    fly.catch();
    this.emit("catch", "pounce");
    // A fly is eaten where it lies. A bird is held for as long as it will be, which is not long.
    if (fly.kind !== "fly") return false;
    this.snacking = true;
    return true;
  }

  // ---- paws and teeth ------------------------------------------------------------------------

  /**
   * What a paw needs to know to push the thing in front of the cat along:
   * where it is, where its near side is, and which way it is to go. False if
   * there is nothing there a paw could shift. Once a paw is on something it
   * is that thing and no other until the paw comes off.
   */
  private nudgeTarget(out: NudgeTarget): boolean {
    const begun = this.controller.nudging;
    // Whatever the paw went up for, and nothing that has come along since. (A fly wants a blow, not a push: that was nothing.)
    const prop = begun ? this.meddled : this.aimedAt;
    if (!prop || !this.canNudge(prop)) return false;
    const physics = this.physics;
    const chest = this.cat.locomotion.chest;
    const position = prop.position;
    const dx = position.x - chest.x;
    const dz = position.z - chest.z;
    const flat = Math.hypot(dx, dz);
    const floor = groundSample.y;
    const stands = position.y - floor;
    if (!begun) {
      // Away from the cat, or near enough: and having chosen a way it keeps to it, or it would chase the thing round in circles.
      this.meddled = prop;
      this.nudgeWay.set(dx / flat, 0, dz / flat);
      this.steerNudge(position, floor, this.nudgeWay);
    }
    out.centre.copy(position);
    out.floor = floor;
    out.height = floor + clamp(stands * 0.7, NUDGE_HEIGHT[0], NUDGE_HEIGHT[1]);
    out.direction.copy(this.nudgeWay);
    // Its near side, at the height the paw comes at it: found by trying, with something the size of the paw, since things are all shapes.
    const from = va.set(position.x - out.direction.x * 0.5, out.height, position.z - out.direction.z * 0.5);
    const hit = physics.ballToBody(prop.body, from, out.direction, PAW_SIZE, 0.5);
    out.radius = hit < 0.5 ? 0.5 - hit - PAW_SIZE : prop.spec.radius * 0.5;
    // And its top, the same way.
    from.set(position.x, position.y + 0.6, position.z);
    out.top = position.y + 0.6 - physics.raycastBody(prop.body, from, DOWN, 0.6);
    return true;
  }

  /**
   * Whether a paw could be laid against `prop` from where the cat stands: it
   * is light enough, near enough, and standing on what the cat is standing
   * on. (Once it has gone over the edge there is nothing left to push.)
   * Leaves the height of what it stands on in `groundSample`.
   */
  private canNudge(prop: Prop): boolean {
    if (prop.broken || prop.held || prop.spec.mass > NUDGE_MASS) return false;
    const locomotion = this.cat.locomotion;
    const position = prop.position;
    const flat = Math.hypot(position.x - locomotion.chest.x, position.z - locomotion.chest.z);
    if (flat > NUDGE_RANGE || flat < 0.02) return false;
    if (!this.physics.groundBelow(position.x, position.z, position.y + 0.02, position.y - 0.4, groundSample)) return false;
    return Math.abs(groundSample.y - locomotion.frontPoint.y) <= 0.1 && position.y - groundSample.y <= 0.3;
  }

  /**
   * Turns the way something is being pushed (`direction`: level, unit length)
   * a little towards the nearest place it could go over an edge, if there is
   * one more or less that way.
   */
  private steerNudge(position: THREE.Vector3, floor: number, direction: THREE.Vector3): void {
    const physics = this.physics;
    const heading = Math.atan2(direction.x, direction.z);
    let best = Infinity;
    let bend = 0;
    for (const offset of NUDGE_BENDS) {
      const sin = Math.sin(heading + offset);
      const cos = Math.cos(heading + offset);
      // How far that way what it stands on goes on for.
      let edge = Infinity;
      for (let reach = NUDGE_STEP; reach <= NUDGE_FORESIGHT + 1e-6; reach += NUDGE_STEP) {
        const there = physics.groundBelow(position.x + sin * reach, position.z + cos * reach, floor + 0.08, floor - 0.25, groundSample);
        if (there && groundSample.y > floor + 0.03) break;
        if (!there) {
          edge = reach;
          break;
        }
      }
      if (edge === Infinity) continue;
      // Straight on unless the edge is distinctly nearer round to one side.
      const score = edge + Math.abs(offset) * 0.2;
      if (score < best) {
        best = score;
        bend = offset;
      }
    }
    if (bend !== 0) direction.set(Math.sin(heading + bend), 0, Math.cos(heading + bend));
  }

  /** Which side of the cat a place is on: 1 its left, -1 its right, 0 if it is dead ahead or dead astern. */
  private sideOf(place: THREE.Vector3): number {
    const locomotion = this.cat.locomotion;
    const centre = this.cat.centre(vb);
    // Left of the heading is (cos yaw, -sin yaw).
    const aside = (place.x - centre.x) * Math.cos(locomotion.yaw) - (place.z - centre.z) * Math.sin(locomotion.yaw);
    return Math.abs(aside) < 0.03 ? 0 : aside > 0 ? 1 : -1;
  }

  /** Where the face of somebody the cat could look in the eye is, or null if there is nobody watching: the back of a head is no audience. */
  private findAudience(): THREE.Vector3 | null {
    const human = this.human;
    if (!human || !human.seesCat) return null;
    const eyes = human.body.eyes(this.audiencePoint);
    const head = this.cat.rig.pose.headPosition;
    const to = vb.subVectors(eyes, head);
    const distance = to.length();
    if (distance > AUDIENCE_RANGE || distance < 0.3) return null;
    to.multiplyScalar(1 / distance);
    return this.physics.raycast(head, to, distance, "solid") >= distance - 0.15 ? eyes : null;
  }

  private updateStrike(dt: number): void {
    const controller = this.controller;
    const paw = controller.swipePaw;
    if (!controller.striking || !paw || (paw !== "FL" && paw !== "FR")) {
      this.wasStriking = false;
      this.batted.clear();
      return;
    }
    const position = va.setFromMatrixPosition(this.pawBones[paw].matrixWorld);
    if (!this.wasStriking) {
      this.wasStriking = true;
      this.pawPrevious.copy(position);
      return;
    }
    const velocity = vb.subVectors(position, this.pawPrevious).multiplyScalar(1 / Math.max(dt, 1e-4));
    this.pawPrevious.copy(position);
    const locomotion = this.cat.locomotion;
    const fly = this.fly;
    if (fly?.about && fly.kind === "fly" && fly.position.distanceToSquared(position) < SWAT_REACH * SWAT_REACH) {
      // Knocked down, and that is the end of it.
      fly.catch();
      fly.velocity.set(velocity.x * 0.25, 0, velocity.z * 0.25);
      this.emit("catch", "swat");
    }
    for (const prop of this.props.all) {
      if (prop.broken || prop.held || this.batted.has(prop)) continue;
      const radius = prop.spec.radius;
      const dx = prop.position.x - position.x;
      const dz = prop.position.z - position.z;
      if (Math.hypot(dx, dz) > radius * 0.75 + 0.045) continue;
      if (Math.abs(prop.position.y - position.y) > radius + 0.07) continue;
      this.batted.add(prop);
      // Away from the cat, along the way the paw is going.
      const direction = vc.set(velocity.x, 0, velocity.z);
      if (direction.lengthSq() < 0.04) direction.set(Math.sin(locomotion.yaw), 0, Math.cos(locomotion.yaw));
      direction.normalize();
      const away = Math.hypot(prop.position.x - locomotion.chest.x, prop.position.z - locomotion.chest.z);
      if (away > 1e-3) {
        direction.x = direction.x * 0.6 + ((prop.position.x - locomotion.chest.x) / away) * 0.4;
        direction.z = direction.z * 0.6 + ((prop.position.z - locomotion.chest.z) / away) * 0.4;
        direction.normalize();
      }
      // A paw has about half a kilo behind it: light things fly, heavy ones rock.
      const heavy = prop.spec.mass > 0.6;
      this.steerStrike(prop, direction, heavy);
      const mass = Math.min(prop.spec.mass, heavy ? 0.8 : 0.5);
      const speed = clamp(velocity.length(), 1.2, 2.0);
      direction.multiplyScalar(mass * speed);
      direction.y = mass * 0.25;
      // Just above its middle: not enough to cartwheel a mug. Something heavy gets a shove near the top, which is how to tip it.
      const point = vb.copy(prop.position);
      point.y += radius * (heavy ? 0.85 : 0.12);
      this.props.strike(prop, direction, point);
      this.emit("bat", prop, paw);
    }
  }

  /**
   * Cats push things off edges, and tip tall things the way they can fall.
   * Turns `direction` (level, unit length) towards a drop beside the thing
   * if there is one roughly that way; failing that, something heavy goes
   * whichever way there is room for it to go over.
   */
  private steerStrike(prop: Prop, direction: THREE.Vector3, heavy: boolean): void {
    const physics = this.physics;
    const position = prop.position;
    const radius = prop.spec.radius;
    let bestScore = 0;
    let bestX = 0;
    let bestZ = 0;
    for (let index = 0; index < 12; index += 1) {
      const angle = (index / 12) * Math.PI * 2;
      const dx = Math.sin(angle);
      const dz = Math.cos(angle);
      const along = dx * direction.x + dz * direction.z;
      // Sideways is fair, and so is hooking it off an edge beside the cat; straight back at the cat is not.
      if (along < -0.7) continue;
      for (const reach of EDGE_REACH) {
        const distance = radius + reach;
        strikeTo.set(position.x + dx * distance, position.y, position.z + dz * distance);
        const floor = physics.groundBelow(strikeTo.x, strikeTo.z, position.y + 0.06, position.y - 0.8, groundSample) ? groundSample.y : -Infinity;
        if (floor > position.y - 0.3) continue;
        // A drop, but only if the way to it is open (the far side of a wall is a drop too).
        if (physics.sweepBall(position, strikeTo, 0.03, "solid") < 1) break;
        // The nearest edge wins; which way the paw was going only settles it between near ones.
        const score = 0.3 + along * 0.25 + (0.32 - reach) * 1.5;
        if (score > bestScore) {
          bestScore = score;
          bestX = dx;
          bestZ = dz;
        }
        break;
      }
    }
    if (bestScore > 0) {
      direction.set(direction.x * 0.2 + bestX * 0.8, 0, direction.z * 0.2 + bestZ * 0.8).normalize();
      return;
    }
    if (!heavy) return;
    const heading = Math.atan2(direction.x, direction.z);
    strikeFrom.set(position.x, position.y + radius, position.z);
    for (const offset of TIP_OFFSETS) {
      const dx = Math.sin(heading + offset);
      const dz = Math.cos(heading + offset);
      strikeTo.set(strikeFrom.x + dx * radius * 3.4, strikeFrom.y, strikeFrom.z + dz * radius * 3.4);
      if (physics.sweepBall(strikeFrom, strikeTo, 0.05, "solid") < 1) continue;
      direction.set(dx, 0, dz);
      return;
    }
  }

  private bite(mouth: THREE.Vector3): boolean {
    if (this.carried) return false;
    const bowl = this.level.bowl;
    if (bowl && this.bowlFull && Math.hypot(mouth.x - bowl.x, mouth.z - bowl.z) < 0.22 && Math.abs(mouth.y - bowl.y) < 0.25) {
      // Dinner comes before theft.
      this.controller.eat(bowl, this.kibble * 3.4);
      this.emit("eat");
      return false;
    }
    const carriable = (prop: Prop): boolean => prop.spec.carry !== undefined;
    const wanted = this.pickable;
    let prop = wanted && !wanted.held && !wanted.broken && wanted.position.distanceTo(mouth) < 0.24 + wanted.spec.radius ? wanted : null;
    prop ??= this.props.nearest(mouth, 0.17, carriable);
    if (!prop) return false;
    this.props.hold(prop);
    this.carried = prop;
    if (this.focus === prop) this.focus = null;
    this.pickable = null;
    this.emit("pickUp", prop);
    return true;
  }

  /** Puts something in the cat's mouth, as if it had always been there: for carrying on from a checkpoint. */
  giveToCat(prop: Prop): void {
    if (this.carried || prop.broken) return;
    this.props.hold(prop);
    this.carried = prop;
    this.controller.carrying = true;
    this.updateCarry();
  }

  private release(velocity: THREE.Vector3): void {
    const prop = this.carried;
    if (!prop) return;
    this.carried = null;
    this.props.release(prop, velocity);
    this.physics.setLayer(prop.body, "loose");
    this.loose.set(prop, 0.45);
    this.emit("putDown", prop);
  }

  private updateCarry(): void {
    const prop = this.carried;
    if (!prop) return;
    if (prop.broken) {
      this.carried = null;
      this.controller.carrying = false;
      return;
    }
    const controller = this.controller;
    const rotation = controller.headRotation(qa);
    const carry = prop.spec.carry ?? [0, 0, 0];
    // Held crosswise in the teeth, hanging from its carrying point.
    const offset = vb.set(carry[0], carry[1], carry[2]).applyQuaternion(rotation);
    const position = controller.mouth(va).sub(offset);
    position.y -= 0.004;
    this.props.carry(prop, position, rotation);
  }
}
