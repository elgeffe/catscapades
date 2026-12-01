import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { Posture } from "../cat/controller";
import { angleDelta, clamp, clamp01, lerp, moveToward, Random, smoothstep } from "../core/math";
import type { Physics } from "../physics/physics";
import { inZone, type Home, type Level, type Station, type StationName } from "../world/level";
import type { Prop, Props } from "../world/props";
import { Fuss, type Strokable } from "./fuss";
import { HumanBody, ONE_HAND, ROOM_HEIGHTS, TAKE_TIME, type Gesture, type Handhold, type Seat } from "./human-body";
import type { Expression, HumanModel } from "./human-model";
import { Lift, type Liftable } from "./lift";
import { Nav } from "./nav";

/**
 * The person who lives here.
 *
 * They have a day of their own: work at the desk, coffee, a sit down with a
 * book, a look out of the window. They hear things, come to look, tidy up
 * what they find out of place, and take a dim view of cats on worktops. Sat
 * on the sofa with the cat about, they will get the red dot out for it. A paw
 * laid on something of theirs gets a warning, then another, and then they
 * come and take the thing away.
 * A cat that is somewhere it should not be and runs for it is flapped at. One
 * that sits tight is picked up, told what they think of it, carried off and
 * put down on the floor: unless it fights its way out of their hands first,
 * or bites one of them.
 * What they tidy they take hold of where it lies and put back where it
 * goes. They find somewhere to stand for each, and tell their body how much
 * room there is in front of it there. A thing that cannot be taken straight
 * to its place, because a shelf or the edge of one is in the way, is taken
 * up in front of that and in over the edge as far as an arm will go, and
 * goes the rest of the way by itself.
 * Everything they know about the world comes through `HumanWorld`, and
 * everything they do to it goes back the same way, so they can be run and
 * tested without a renderer.
 */

export type HumanMood = "calm" | "curious" | "cross" | "alarmed" | "fond";
/** Things that happen to them which the rest of the game may care about. */
export type HumanMoment =
  | "alarm" | "trip" | "shoo" | "scold" | "feed" | "tidy" | "dismay" | "doze" | "wake" | "play" | "warn" | "rescue" | "defy"
  /** They have patted their knee at the cat; begun to make a fuss of it; a hand has gone the whole way down its back; and it has bitten the hand. */
  | "beckon" | "fuss" | "stroke" | "nip"
  /** They have picked the cat up; put it down where they meant to; lost it, because it fought its way out of their hands; and let go of it, because it bit one of them. */
  | "lift" | "putdown" | "slip" | "bite";
export type Offence = "counter" | "table" | "desk" | "laptop" | "thief" | "sofa" | "defiance";

export interface HumanWorld extends Strokable, Liftable {
  readonly physics: Physics;
  readonly level: Level;
  /** What makes the place somewhere they live. A world with nobody in it has none, and nobody asks. */
  readonly home: Home;
  readonly props: Props;
  /** What the cat has in its mouth. */
  readonly carried: Prop | null;
  bowlFull: boolean;
  catCentre(out: THREE.Vector3): THREE.Vector3;
  /** Height of whatever the cat is standing on. */
  readonly catGround: number;
  readonly catAirborne: boolean;
  readonly catPosture: Posture;
  startleCat(fromX: number, fromZ: number): void;
  /** Asks the cat to get down from where it is, without frightening it: it goes off the way given if it can. */
  shiftCat(yaw: number): void;
  /** Shoulders the cat aside at this velocity for a moment. */
  nudgeCat(x: number, z: number): void;
  humanSays(text: string, mood: HumanMood): void;
  humanMoment(moment: HumanMoment): void;
  /** Shines the red dot from where their hand is, facing the way they are; or puts it away with null. */
  shineDot(from: THREE.Vector3 | null, facing?: number): void;
  /** Where the dot's light falls, or null while it is put away. */
  readonly dotPoint: THREE.Vector3 | null;
  /** How many times the cat has come down on it. */
  readonly dotPounces: number;
  /** What the cat has a paw laid on, if it has one laid on anything. */
  readonly catMeddling: Prop | null;
  /** How many pushes it has given things that way, ever. */
  readonly catNudges: number;
}

type Activity =
  | { kind: "station"; name: StationName; stage: "go" | "settle" | "use" | "doze" | "play" | "fuss"; timer: number }
  | { kind: "investigate"; point: THREE.Vector3; hurry: boolean; stage: "go" | "look"; timer: number }
  | { kind: "shoo"; reason: Offence; stage: "chase" | "shoo" | "glare"; timer: number; replan: number; lost: number; done: boolean }
  | { kind: "tidy"; prop: Prop; stage: "go" | "pick" | "carry" | "place"; timer: number; again?: boolean; tries?: number }
  | { kind: "feed"; stage: "go" | "pour"; timer: number }
  | {
      kind: "lift";
      reason: Offence;
      /** Over to it; hands on it; holding it up to tell it; off with it; down with it; and stood there afterwards. */
      stage: "go" | "take" | "scold" | "carry" | "put" | "after";
      timer: number;
      /** How many times their hands have closed on nothing. */
      tries: number;
      /** How long it has fought them, all told, seconds; and whether they have said anything about that. */
      fought: number;
      told: boolean;
      /** Where its ribs were when they set out for it, and where it is being taken. */
      readonly from: THREE.Vector3;
      readonly to: THREE.Vector3;
      /** How long they stand there afterwards, seconds. */
      rest: number;
    }
  | { kind: "rescue"; prop: Prop; stage: "go" | "flap"; timer: number; replan: number; done: boolean };

const PRIORITY: Record<Activity["kind"], number> = { station: 1, tidy: 2, feed: 3, investigate: 3, rescue: 4, shoo: 5, lift: 5 };

/** Something they have told the cat to leave alone, while it is still an open question whether it will. */
interface Warning {
  readonly prop: Prop;
  /** How many times they have said so. */
  told: number;
  /** When the cat can be taken to have heard: a push begun after this is made in the teeth of it. */
  heard: number;
  /** How many pushes the cat had given things when they last took stock. */
  pushes: number;
  /** Seconds the paw has been off the thing, and seconds the cat has been out of sight. */
  quiet: number;
  lost: number;
  /** How high the thing was standing, and whether it had already been tipped out. */
  readonly stood: number;
  readonly spilt: boolean;
  /** Which way they were turning to face before they stopped to say it. */
  readonly face: number | null;
}
const WALK = 1.15;
/**
 * How near they stand to something they mean to pick up or put down,
 * metres, if there is room to: near enough to get a hand to the floor. And
 * the furthest off that is still worth standing, when furniture keeps them
 * from that: to pick a thing up, which the hand has to get all the way to,
 * and that is not as far for something down on the floor, which is
 * anything lower than `LOW`; and to put one back, which can be let go of a
 * little short of its place.
 */
const STAND_OFF = 0.42;
const TAKE_FROM = 0.86;
const TAKE_LOW = 0.65;
const LOW = 0.3;
const PUT_FROM = 1.08;
/** How nearly they have to be facing a thing before they bend to it, radians. */
const SQUARE_ON = 0.2;
/** How long putting something down takes, seconds; and how long a thing takes to settle into a hand that has taken it, or out of one that is letting go. */
const PLACE_TIME = 0.8;
const SETTLE_TIME = 0.28;
/**
 * What cannot be put where it goes is tossed there. How far short of its
 * place the hand has to be for it to count as a toss, metres, and how far
 * short for it to be nothing but; how much longer it is in the air for each
 * metre it has to go, seconds; and how high it goes on the way, for each
 * metre.
 */
const TOSS_FROM = 0.1;
const TOSS_AT = 0.4;
const TOSS_TIME = 0.35;
const TOSS_HEIGHT = 0.22;
/**
 * When what a thing's place is on is in the way of taking it straight
 * there, it goes up in front of that, level with its place, and in over the
 * edge: onto a shelf, as anybody puts a thing on one. How far above its
 * place it comes in, metres; how near to somewhere a hand has to be able to
 * get for it to count as getting there, which is what an arm has left when
 * it has reached as far as is comfortable and a little more that nobody
 * would notice; how far off what is in the way
 * the thing is kept on its way up; and how far apart the places on the way
 * up are that the hand is tried against, when it cannot get to the top of
 * it. Then how long the hand has to get it up there, seconds, how long to
 * take it in, and how long after that it lets go.
 */
const PUT_OVER = 0.03;
const PUT_WITHIN = 0.05;
const PUT_CLEAR = 0.03;
const PUT_STEP = 0.04;
const PUT_UP = 0.45;
const PUT_IN = 0.3;
const PUT_LET_GO = 0.12;
/**
 * How much room there is in front of them is found by pushing a post along
 * at each of the heights their body asks about: how far ahead, metres; and
 * how thick the post is, as half of that, with how far the middle of each
 * of its rounded ends is from the middle of it.
 */
const ROOM_AHEAD = 0.9;
const ROOM_POST = [0.1, 0.05] as const;
/** A hand that ends up further than this from what it went for has not got it, metres. */
const HAND_SHORT = 0.12;
const HURRY = 2.3;
/** The cat's own things: nobody minds where those end up. */
const TOYS = new Set<string>(["toyMouse", "yarn", "paperBall"]);
/**
 * The red dot. How near the cat has to be for it to come out, metres, and how
 * long it has to have been in view first, seconds. Then how long the game
 * goes on for a cat that takes no notice; how much longer it gets each time
 * the cat springs; the longest it ever lasts; how long the cat can be out of
 * sight before they give up; and how long before they can be got to play
 * again. All seconds.
 */
const PLAY_RANGE = 4.6;
const PLAY_NOTICE = 1.2;
const PLAY_FIRST = 16;
const PLAY_ON = 12;
const PLAY_LONGEST = 50;
const PLAY_LOST = 6;
const PLAY_REST = 60;
/** They do not call out every time the cat springs: no oftener than this, seconds. */
const PLAY_REMARK = 4.5;
/** How long what they said stays up after they have finished saying it, seconds. */
const SPEECH_LINGER = 1.1;
/**
 * Minding their things. How far off the floor something has to be before a
 * paw on it worries them, metres. How long the cat is given to take in what
 * they said, seconds; how long its paw has to have been off the thing before
 * they believe it; how long it can be out of their sight before they let the
 * matter drop; and how long they remember having said it.
 */
const MIND_HEIGHT = 0.25;
/** How long the paw has to have been out, in their sight, before they have taken in what it is on. */
const WARN_NOTICE = 0.35;
const WARN_GRACE = 0.9;
const WARN_SPARED = 1.8;
const WARN_LOST = 2.5;
const WARN_MEMORY = 20;
/** How many times they say it before they get up. */
const WARN_TIMES = 2;
/** Coming to take it away: how near the cat has to be to it to be seen off first, metres, and how long that takes, seconds. */
const RESCUE_FLAP = 0.9;
const RESCUE_FLAP_TIME = 0.55;
/**
 * How far a thing has to drop from where it stood to have gone over the
 * edge, metres; how long after that they do not need telling what the crash
 * was, seconds; and how long they go after the cat for it.
 */
const DEFY_DROP = 0.2;
const DEFY_HUSH = 2.5;
const DEFY_CHASE = 7;
/** How long they stand there with their hands in the air before they go after it. */
const DEFY_BEAT = 0.6;
/**
 * Making a fuss of the cat. How long it has to have been settled within
 * reach before a hand comes out, seconds; how fast it can be going and still
 * count as settled, m/s; how long it can be out of reach before they give
 * up; how long they will go on for if it stays; how long before they will
 * start again; and how often, least and most, they have something to say.
 */
const FUSS_NOTICE = 0.7;
const FUSS_STILL = 0.35;
const FUSS_LOST = 0.9;
const FUSS_LONGEST = 50;
const FUSS_REST = 5;
const FUSS_REMARK = [6, 10] as const;
/** Asleep, they are not woken by a cat that has been lying still on them for longer than this, seconds. */
const FUSS_ASLEEP = 2.5;
/**
 * Asking the cat up. How near their knees it has to be, on the floor, to be
 * asked, metres; how long it has to have stopped there; how long they pat
 * their knee at it; how long they will then wait for it; and how long
 * before they ask again.
 */
const BECKON_RANGE = 1.05;
const BECKON_STILL = 0.6;
const BECKON_TIME = 1.5;
const BECKON_WAIT = 9;
const BECKON_REST = 16;
/** Woken by a cat asking, how long it takes them to see what it wants, seconds. */
const BECKON_WOKEN = 1.3;
/** How long after being woken, or after the cat has left them, before they can nod off again, seconds. */
const AWAKE_FOR = 6;
/**
 * A lap. How far across the knees it goes and how far from the hips towards
 * them, metres; how far in front of the hips the middle of it is; how far
 * above the seat the top of it is; and how thick it is taken to be. The top
 * is low enough over a cushion for a cat to walk onto it off one.
 */
const LAP_SIZE = [0.36, 0.4] as const;
const LAP_AHEAD = 0.27;
const LAP_HEIGHT = 0.105;
const LAP_THICKNESS = 0.05;
/** How thick through they are sitting down, metres from the middle: what a cat on their lap comes up against. */
const SEATED_GIRTH = 0.15;
/** How long somebody on their lap is given to get off it before they get up anyway, seconds: asked, and thrown off. */
const RISE_ASKED = 1.5;
const RISE_THROWN = 0.3;
/**
 * Bitten: how long they nurse the hand, seconds; how long before they say
 * what they think of it; and how long before the cat is offered that hand
 * again.
 */
const STING_TIME = 2.6;
const STING_REMARK = 1.1;
const NIP_SULK = 22;
/**
 * Picking the cat up off something it should not be on. How long it has to
 * have stayed put there before they would sooner lift it off than flap at
 * it, seconds; the furthest from its ribs that is worth standing to do it,
 * metres; how fast they go over to it, m/s; how far it can have moved by the
 * time they get there and still be where they were going; how many times
 * their hands may close on nothing; and how long before they will think of
 * it again, having missed it or lost it.
 */
const LIFT_STILL = 0.45;
/** With the cat already in front of them when they catch it at it, how long it has to show whether it is going to move, seconds, before it is flapped at after all. */
const LIFT_BEAT = 0.8;
const LIFT_FROM = 0.8;
const LIFT_PACE = 1.6;
/** With it in their hands they come round no faster than this, radians a second: swung round at arm's length as fast as they turn empty-handed, its hindquarters go out sideways like a flail. */
const LIFT_TURN = 2.2;
/**
 * Nor do they set off with it until they are this near to facing the way
 * they are going, radians, give or take: setting off sideways and coming
 * round as they go, as they do with nothing in their hands, takes what
 * they are holding out in front of them across whatever they were stood
 * next to. And they are going at least this fast, m/s, before it is let
 * down from against their chest to where it is carried.
 */
const LIFT_SQUARE = 0.4;
const LIFT_UNDER_WAY = 0.3;
/**
 * Turning round with it against their chest, its hindquarters go round
 * this far out from the middle of them and this far off the floor, metres,
 * and are that big. If going round the short way would take them through
 * the back of a chair, and the long way would not, the long way is how
 * they go: unless it is longer than the last of these, radians.
 */
const LIFT_SWEPT = [0.33, 1.03, 0.09] as const;
const LIFT_ROUND_MOST = 4.1;
const LIFT_MOVED = 0.3;
const LIFT_TRIES = 2;
const LIFT_REST = 7;
/** How long they will stand waiting to be square on to it before they give up, seconds. */
const LIFT_WAIT = 3;
/** Held up in front of them, how long it is told what they think of it, seconds. */
const LIFT_SCOLD = 1.7;
/**
 * Where it goes. How far from where it was is far enough, metres; how far in
 * front of them it is put down, least and most; and how long they will
 * carry it about before they put it down wherever they have got to, seconds.
 */
const LIFT_AWAY = 1.8;
const LIFT_AHEAD = [0.42, 0.6] as const;
const LIFT_CARRY = 12;
/** How long, all told, it has to fight them to get out of their hands, seconds; and how long before they tell it to stop. */
const LIFT_FOUGHT = 1.3;
const LIFT_HOLD_STILL = 0.35;
/** How long they stand there afterwards: having put it down, and having lost it; and for how much of the second their hands are still in the air. */
const LIFT_AFTER = 1.2;
const LIFT_LOST = 1.5;
const LIFT_HANDS_UP = 0.8;
/** The things it is lifted off. */
const PERCHES: ReadonlySet<Offence> = new Set<Offence>(["counter", "table", "desk", "laptop"]);
const ROUTINE: readonly StationName[] = ["desk", "coffee", "desk", "window", "sofa", "bookcase", "desk", "fridge", "wardrobe", "sofa"];
const DURATION: Record<StationName, readonly [number, number]> = {
  desk: [24, 38],
  coffee: [6, 9],
  sofa: [20, 28],
  bookcase: [6, 9],
  window: [6, 10],
  fridge: [4, 6],
  wardrobe: [6, 9],
  bowl: [2, 3],
};
const USE: Record<StationName, Gesture> = {
  desk: "type",
  coffee: "work",
  sofa: "read",
  bookcase: "read",
  window: "back",
  fridge: "work",
  wardrobe: "work",
  bowl: "reach",
};

const LINES = {
  counter: ["Off the worktop!", "Not on the counter.", "Down. Now."],
  table: ["Not on the table!", "We eat off that.", "Off!"],
  desk: ["I'm working here.", "Not the desk.", "Excuse me?"],
  laptop: ["I was using that.", "Not the keyboard!"],
  thief: ["Hey! That's mine!", "Give that back.", "Drop it!"],
  sofa: ["Not the sofa!", "Claws off!", "You have a post for that."],
  defiance: ["NO!", "I said NO!", "What did I JUST say?"],
  warn: ["Don't you dare.", "Don't.", "Leave it.", "No. No, no."],
  warned: ["I mean it.", "I'm warning you.", "Don't. You. Dare."],
  rescue: ["Right. That's it.", "Oh no you don't.", "Give me that."],
  spared: ["Good.", "Thank you.", "That's better."],
  shoo: ["Psst!", "Shoo!", "Off you go."],
  up: ["Up we get.", "Sorry, puss.", "Come on. Down you go."],
  beckon: ["Up you come.", "Come on up, then.", "Room for one.", "Coming up?"],
  fuss: ["Hello, you.", "Oh, hello.", "There you are.", "Come here, then."],
  fussing: ["Who's a good cat?", "You like that, don't you.", "Soft old thing.", "Yes. Yes, I know.", "Where has this come from?"],
  fussOver: ["Off you go, then.", "Was it something I said?", "Charming."],
  nip: ["Ow!", "Ow! Teeth!", "Ouch!"],
  nipAfter: ["What was that for?", "Fine. Be like that.", "And I was being so nice.", "Every time. Every single time."],
  stay: ["And stay off.", "Thank you.", "Honestly."],
  lifted: ["Right. Up you come.", "Come here, you.", "That's it. Up.", "Oh no you don't."],
  holdStill: ["Hold still!", "Stop wriggling!", "Oh, stop it."],
  put: ["Down you go.", "There. And stay off.", "Floor. That's where cats go."],
  slipped: ["Fine! Go!", "All right, all right!", "Ow! Claws!"],
  lost: ["Where did you go?", "Hmph.", "I know it was you."],
  alarm: ["What was THAT?", "What now?!", "Oh no."],
  hm: ["Hm?", "What was that?", "Hello?"],
  nothing: ["Must be the wind.", "Hm. Nothing.", "Odd."],
  dismay: ["Oh, come ON.", "That was a present.", "Not again."],
  tidy: ["Honestly.", "Every single day.", "How did that get there?"],
  feed: ["All right, all right.", "Hungry again?", "Dinner time, is it?"],
  fed: ["There you go.", "Bon appetit.", "There. Happy?"],
  trip: ["Whoa!", "CAT!", "Watch it!"],
  hello: ["Hello, you.", "What do you want?", "Yes, I see you."],
  doze: ["z z z"],
  wake: ["Hm? What?", "I wasn't asleep."],
  caught: ["I saw that.", "Really?", "You little..."],
  play: ["What's this, then?", "Look! What's that?", "Ooh. What is it?"],
  pounced: ["So close!", "Nearly!", "Get it!", "Ha! Missed."],
  played: ["That's enough for now.", "All gone.", "Good hunting."],
  bored: ["Suit yourself.", "No? All right."],
} as const;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const vc = new THREE.Vector3();
const vd = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const turned = new THREE.Quaternion();
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const ribsAt = new THREE.Vector3();
const ribsTurn = new THREE.Quaternion();
const headAt = new THREE.Vector3();
const headFacing = new THREE.Vector3();
const floorAt = new THREE.Vector3();

/** How a particular thing is picked up and carried. */
export interface Carry {
  readonly hold: Handhold;
  /** Where on it the hand or hands have it, from its own origin: the middle of what `hold` describes. */
  readonly at: readonly [number, number, number];
  /**
   * How far round its own upright it is turned in the hand, radians, for its
   * long way to lie where the hold wants that; half a turn more does as
   * well. Null if it is round, and any way will do.
   */
  readonly turn: number | null;
}

/** The widest thing that lies flat which one hand will take from above, as half its width, metres; and the thickest post one will go round. */
const OVER_WIDTH = 0.055;
const POST_WIDTH = 0.04;
const NOWHERE = [0, 0, 0] as const;

/** How somebody would take hold of something of that shape, taken by itself. */
function holdOf(shape: Prop["spec"]["shapes"][number], fallback: number): Carry {
  const at = shape.offset ?? NOWHERE;
  if (shape.type === "box") {
    const [x, y, z] = shape.half;
    const narrow = Math.min(x, z);
    const wide = Math.max(x, z);
    // Lying flat and no wider than a hand: from above, across the width of it.
    if (narrow <= OVER_WIDTH && y <= narrow * 1.6) return { hold: { grasp: "over", girth: narrow, depth: y, bulk: narrow }, at, turn: z >= x ? 0 : Math.PI / 2 };
    // A post: a hand goes round it.
    if (wide <= POST_WIDTH) return { hold: { grasp: "around", girth: wide, depth: y, bulk: wide }, at, turn: null };
    // Anything else between two hands, the long way across from one to the other.
    return { hold: { grasp: "both", girth: wide, depth: y, bulk: narrow }, at, turn: x >= z ? 0 : Math.PI / 2 };
  }
  const radius = shape.type === "hull" ? fallback : shape.radius;
  const depth = shape.type === "cylinder" ? shape.halfHeight : shape.type === "capsule" ? shape.halfHeight + radius : radius;
  return { hold: { grasp: radius <= ONE_HAND ? "around" : "both", girth: radius, depth, bulk: radius }, at, turn: null };
}

const carries = new Map<Prop["spec"], Carry>();
const soles = new Map<Prop["spec"], number>();

/** How far below its own origin the bottom of a thing is, metres, stood as it is made to stand. */
function sole(prop: Prop): number {
  let found = soles.get(prop.spec);
  if (found === undefined) {
    let lowest = Infinity;
    for (const shape of prop.spec.shapes) {
      const y = shape.offset?.[1] ?? 0;
      if (shape.type === "box") lowest = Math.min(lowest, y - shape.half[1]);
      else if (shape.type === "cylinder") lowest = Math.min(lowest, y - shape.halfHeight);
      else if (shape.type === "capsule") lowest = Math.min(lowest, y - shape.halfHeight - shape.radius);
      else if (shape.type === "ball") lowest = Math.min(lowest, y - shape.radius);
      else for (const point of shape.points) lowest = Math.min(lowest, y + point[1]);
    }
    found = lowest === Infinity ? prop.spec.radius : -lowest;
    soles.set(prop.spec, found);
  }
  return found;
}

/**
 * How a thing is picked up and carried: by the first part of it that one
 * hand can take, a lamp by its stem; and if there is none, by the bulk of
 * it, in both.
 */
export function handhold(prop: Prop): Carry {
  let found = carries.get(prop.spec);
  if (!found) {
    for (const shape of prop.spec.shapes) {
      const carry = holdOf(shape, prop.spec.radius);
      if (!found || (found.hold.grasp === "both" && carry.hold.grasp !== "both")) found = carry;
    }
    found ??= { hold: { grasp: "both", girth: prop.spec.radius, depth: prop.spec.radius, bulk: prop.spec.radius }, at: NOWHERE, turn: null };
    carries.set(prop.spec, found);
  }
  return found;
}

export class Human {
  readonly body: HumanBody;
  readonly nav: Nav;
  activity: Activity;
  mood: HumanMood = "calm";
  /** What they have in their hand. */
  held: Prop | null = null;
  /** How it is held. */
  private heldBy: Carry | null = null;
  /** How it is to stand when they have put it down. */
  private readonly heldFrom = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  /** How it lay in the hand when the hand closed on it, against how a hand holds it: where it was from there, and how it was turned. */
  private readonly heldOff = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  /** How far it has settled into the hand from how it lay, 0..1, or has still to go to where it is being put; and whether it is on its way out. */
  private heldIn = 1;
  private heldLeaving = false;
  /** How far it had to go to its place from where the hand let go of it, metres. */
  private heldShort = 0;
  /**
   * How it gets to its place. Straight there, in the hand for as far as the
   * hand can take it: or, when what its place is on is in the way of that,
   * `putRound`, which is up in front of it to `putWay[0]`, level with a
   * point just above its place; in over the edge to that point, `putWay[1]`;
   * and down. `putAt` is how far along that a hand can take it, and
   * `putLeg` which leg of it that is on: 0 the way up, 1 the way in, 2 the
   * way down. `putFrom` is where the hand let go of it.
   */
  private readonly putAt = new THREE.Vector3();
  private readonly putWay = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private putRound = false;
  private putLeg = 2;
  private readonly putFrom = new THREE.Vector3();
  /** How far round its own upright it is turned in the hand, radians. */
  private heldTurn = 0;
  /** Whether they can see the cat at the moment. */
  seesCat = false;
  dozing = false;
  /** What they last said, for the heads-up display. */
  speech: { text: string; until: number; mood: HumanMood } | null = null;
  time = 0;

  /**
   * Their body as the cat and loose things find it. On their feet it is a
   * pillar. Sat down it is a trunk in the seat and a pair of shins in front of
   * it, with nothing in between: that is where a lap is.
   */
  private readonly capsule: RAPIER.RigidBody;
  private readonly seated: RAPIER.RigidBody;
  private seatedOut = false;
  /** Their lap: something to stand on, for as long as they are sat somewhere that leaves them one. */
  private readonly lap: RAPIER.RigidBody;
  private lapOut = false;
  private readonly lapCentre = new THREE.Vector3();
  private lapYaw = 0;
  /** The seat they are in, if it is one that leaves them a lap. */
  private lapSeat: Seat | null = null;
  /** When they will get up, having given whoever is on their lap the chance to get off it first; 0 if they are not waiting to. */
  private riseAt = 0;
  private readonly random = new Random(4242);
  private readonly path: THREE.Vector3[] = [];
  private pathIndex = 0;
  private pace = WALK;
  private face: number | null = null;
  private arrived = true;
  private routineIndex = 0;
  private senseTimer = 0;
  private senseCursor = 0;
  private readonly catPoint = new THREE.Vector3();
  private readonly lastCatPoint = new THREE.Vector3();
  private readonly noticed = new Set<Prop>();
  private readonly ignored = new Set<Prop>();
  private readonly breakages: { position: THREE.Vector3; seen: boolean }[] = [];
  private scoldAfter = 0;
  private speakAfter = 0;
  private tripAfter = 0;
  private feedAfter = 0;
  private helloAfter = 0;
  private lastScratch = -10;
  private readonly meows: number[] = [];
  private readonly glance = new THREE.Vector3();
  private glanceTimer = 0;
  private moodTimer = 0;
  private placed = false;
  /** The red dot: whether it is out, how the game is going, and when it can next be got out. */
  private playing = false;
  private playNotice = 0;
  private playUntil = 0;
  private playEnds = 0;
  private playSeen = 0;
  private playScore = 0;
  private playLost = 0;
  private playAfter = 0;
  private playRemark = 0;
  private playLine = -1;
  /**
   * Making a fuss of the cat: the hand that does it, how long the cat has
   * been settled within reach of one, how long it has been out of reach
   * since, and when they will next be of a mind to and have something to say.
   */
  private readonly fuss: Fuss;
  private fussHand: "L" | "R" = "R";
  private fussNotice = 0;
  private fussLost = 0;
  private fussAfter = 0;
  private fussRemark = 0;
  private fussLine = -1;
  /** How many times the hand had been down the cat's back when last they looked. */
  private fussStrokes = 0;
  /** Picking the cat up: the hands that do it, and when they will next think of it. */
  private readonly lift: Lift;
  private liftAfter = 0;
  /** Which way they are turning round with it, having thought about what is next to them: 1 for the way yaw goes up, 0 for whichever is shorter, and null if they have not thought yet. */
  private roundWay: -1 | 0 | 1 | null = null;
  /** Until when they are patting their knee at the cat, and when they will next think of it. */
  private beckonUntil = 0;
  private beckonAfter = 0;
  /** Nobody drops off the moment they have been woken, or stopped doing something: not before this. */
  private dozeAfter = 0;
  /** Until when they are nursing a bitten hand, and when they will have something to say about it; 0 if they are not. */
  private stung = 0;
  private stungRemark = 0;
  /** Where the cat was a moment ago, and how long it has been more or less still. */
  private readonly catWas = new THREE.Vector3();
  private catStill = 0;
  /** What they have told the cat to leave alone and are waiting to see about. */
  private warning: Warning | null = null;
  /** Seconds they have been watching a paw go out towards something of theirs. */
  private noticing = 0;
  /** What they last told it to leave alone, when the matter was dropped, and how many times they had said so by then. */
  private warnedBefore: { prop: Prop; time: number; told: number } | null = null;
  /** Something they have just watched go over the edge: what, where, and until when its crash is no news to them. */
  private defiedProp: Prop | null = null;
  private readonly defiedAt = new THREE.Vector3();
  private hushUntil = 0;

  constructor(private readonly world: HumanWorld, readonly model: HumanModel | null = null) {
    this.body = new HumanBody(model ?? undefined);
    this.fuss = new Fuss(this.body, world);
    this.lift = new Lift(this.body, world);
    this.nav = new Nav(world.home, world.physics);
    this.capsule = world.physics.addKinematic({ type: "capsule", halfHeight: 0.55, radius: 0.2 }, "human");
    this.seated = world.physics.addKinematic(
      [
        { type: "capsule", halfHeight: 0.28, radius: SEATED_GIRTH, offset: [0, 0.43, 0] },
        { type: "box", half: [0.17, 0.2, 0.09], offset: [0, -0.22, 0.44] },
      ],
      "human",
    );
    world.physics.setLayer(this.seated, "none");
    this.lap = world.physics.addKinematic({ type: "box", half: [LAP_SIZE[0] / 2, LAP_THICKNESS / 2, LAP_SIZE[1] / 2] }, "perch");
    world.physics.setLayer(this.lap, "none");
    // The day starts at the desk.
    const desk = world.home.stations.desk;
    this.body.place(desk.entry ?? desk.position, desk.yaw);
    this.body.seat = this.seatOf(desk);
    this.body.sitting = 1;
    this.activity = { kind: "station", name: "desk", stage: "use", timer: 26 };
    this.body.update(0);
    this.moveCapsule();
  }

  get position(): THREE.Vector3 {
    return this.body.position;
  }

  /** True while they are on their way to see what a noise was. */
  get alarmed(): boolean {
    return this.activity.kind === "investigate" && this.activity.hurry;
  }

  // ---- what reaches them from outside -------------------------------------------------------

  /** A sound, somewhere in the flat. */
  hear(position: THREE.Vector3, loudness: number, cause: "crash" | "thud" | "meow" | "scratch" | "landing"): void {
    const here = this.body.position;
    const distance = Math.hypot(position.x - here.x, position.z - here.z);
    const perceived = (loudness * (this.room(position) === this.room(here) ? 1 : 0.75)) / (1 + distance * 0.12);
    if (cause === "meow") {
      this.heardMeow(position, perceived, distance);
      return;
    }
    if (cause === "scratch") {
      const sofa = this.world.home.zones.sofa;
      const onSofa = position.x > sofa.min.x - 0.25 && position.x < sofa.max.x + 0.35 && position.z > sofa.min.z - 0.35 && position.z < sofa.max.z + 0.35;
      if (!onSofa) return;
      this.lastScratch = this.time;
      if (perceived > 0.05 && this.time > this.scoldAfter) {
        this.wake();
        this.scold("sofa");
      }
      return;
    }
    if (perceived < 0.05) return;
    // They watched it go: nobody needs to ask what that was.
    if (this.time < this.hushUntil && position.distanceToSquared(this.defiedAt) < 3 * 3) return;
    this.wake();
    if (perceived < 0.15) {
      this.glanceAt(position, 1.6);
      return;
    }
    const loud = perceived >= 0.4;
    // If they can see who did it there is nothing to investigate.
    this.world.catCentre(va);
    if (this.seesCat && va.distanceTo(position) < 1.8 && this.activity.kind !== "shoo") {
      this.glanceAt(position, 1.2);
      this.say(LINES.caught, "cross");
      this.setMood("cross", 3);
      return;
    }
    if (loud) {
      this.say(LINES.alarm, "alarmed", true);
      this.setMood("alarmed", 2.5);
      this.world.humanMoment("alarm");
    } else {
      this.say(LINES.hm, "curious");
      this.setMood("curious", 2.5);
    }
    this.glanceAt(position, 1.5);
    const current = this.activity;
    if (current.kind === "investigate") {
      // Something else has gone: go and look at the latest.
      if (loud || !current.hurry) {
        current.point.copy(position);
        current.hurry ||= loud;
        current.stage = "go";
        this.plan(position, 1.3, loud ? HURRY : WALK);
      }
      return;
    }
    this.begin({ kind: "investigate", point: position.clone(), hurry: loud, stage: "go", timer: 0 }, loud ? 4 : 3);
  }

  /** Something has smashed. */
  sawShatter(prop: Prop): void {
    // Something they had their eye on at the time is not a thing they come across later.
    const watched = this.warning?.prop === prop || (prop === this.defiedProp && this.time < this.hushUntil);
    this.breakages.push({ position: prop.position.clone(), seen: watched });
    if (this.breakages.length > 12) this.breakages.shift();
    this.noticed.delete(prop);
    if (this.held === prop) this.letGo();
  }

  private heardMeow(position: THREE.Vector3, perceived: number, distance: number): void {
    if (perceived < 0.04) return;
    const asleep = this.dozing;
    this.wake();
    this.glanceAt(position, 1.8);
    this.meows.push(this.time);
    while (this.meows.length > 0 && this.time - (this.meows[0] as number) > 9) this.meows.shift();
    const bowl = this.world.home.bowl;
    const byBowl = Math.hypot(position.x - bowl.x, position.z - bowl.z) < 1.6;
    const wanted = byBowl ? 2 : 3;
    if (this.meows.length >= wanted && !this.world.bowlFull && this.time > this.feedAfter && PRIORITY[this.activity.kind] < 3) {
      this.feedAfter = this.time + 45;
      this.meows.length = 0;
      this.say(LINES.feed, "fond", true);
      this.setMood("fond", 4);
      this.begin({ kind: "feed", stage: "go", timer: 0 }, 3);
      return;
    }
    const activity = this.activity;
    // From the floor by their knees, it is asking to come up.
    if (activity.kind === "station" && activity.stage === "use" && this.time > this.beckonUntil && this.welcoming && this.catAtKnees) {
      // Woken by it, they have to find out what is going on first.
      if (asleep) this.beckonAfter = this.time + BECKON_WOKEN;
      else this.beckon(activity);
      return;
    }
    // Asked nicely, from the sofa, they will play.
    if (activity.kind === "station" && activity.name === "sofa" && activity.stage === "use" && distance < PLAY_RANGE && this.mayPlay() && !this.catOnLap) {
      this.beginPlay(activity);
      return;
    }
    if (distance < 3.2 && this.time > this.helloAfter && this.activity.kind === "station") {
      this.helloAfter = this.time + 12;
      this.say(LINES.hello, "fond");
      this.setMood("fond", 2.5);
    }
  }

  // ---- every step ---------------------------------------------------------------------------

  update(dt: number): void {
    this.time += dt;
    this.senseTimer -= dt;
    if (this.senseTimer <= 0) {
      this.senseTimer = 0.2;
      this.sense();
    }
    const cat = this.world.catCentre(va);
    this.catStill = dt > 0 && !this.world.catAirborne && cat.distanceTo(this.catWas) < FUSS_STILL * dt ? this.catStill + dt : 0;
    this.catWas.copy(cat);
    if (!this.mind(dt)) this.think(dt);
    this.keepLap();
    this.move(dt);
    this.underfoot();
    this.look(dt);
    if (this.moodTimer > 0) {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) this.mood = "calm";
    }
    this.lookAhead();
    this.body.update(dt);
    if (this.model) {
      this.model.setExpression(this.expression());
      this.model.speaking = this.speaking;
      this.model.showBook(this.body.book(va, rotation), va, rotation);
      this.model.update(dt);
    }
    this.carry(dt);
    // The cat goes where their hands have got to with it.
    this.lift.follow();
    this.moveCapsule();
    if (this.speech && this.time > this.speech.until) this.speech = null;
  }

  /**
   * Tells the body how much room there is in front of it, for as long as it
   * has a hand going for something or putting something down: it is the
   * body that decides how far to lean, and it does not know the house.
   */
  private lookAhead(): void {
    const body = this.body;
    if (body.gesture === "reach" || body.gesture === "place") this.roomAhead();
    else body.room.fill(Infinity);
  }

  /** Finds how far in front of them the house or its furniture begins, at each height their body asks about. */
  private roomAhead(): void {
    const body = this.body;
    const room = body.room;
    const physics = this.world.physics;
    const sin = Math.sin(body.yaw);
    const cos = Math.cos(body.yaw);
    for (let index = 0; index < ROOM_HEIGHTS.length; index += 1) {
      va.set(body.position.x, body.position.y + (ROOM_HEIGHTS[index] as number), body.position.z);
      vb.set(va.x + sin * ROOM_AHEAD, va.y, va.z + cos * ROOM_AHEAD);
      const got = physics.sweepPost(va, vb, ROOM_POST[0], ROOM_POST[1]);
      // Nothing that far ahead is nothing to worry about; and something they are stood in already tells them nothing.
      room[index] = got >= 1 || got <= 0.001 ? Infinity : got * ROOM_AHEAD + ROOM_POST[0];
    }
  }

  private expression(): Expression {
    if (this.dozing) return "sleepy";
    switch (this.mood) {
      case "cross":
        return "cross";
      case "alarmed":
        return "surprised";
      case "fond":
        return "pleased";
      default:
        return "neutral";
    }
  }

  private setMood(mood: HumanMood, seconds: number): void {
    this.mood = mood;
    this.moodTimer = seconds;
  }

  /** Whether their mouth is going: for as long as it takes to say a thing, which is less time than the words stay up to be read. A snore is not said. */
  get speaking(): boolean {
    return this.speech !== null && this.time < this.speech.until - SPEECH_LINGER && this.speech.text !== LINES.doze[0];
  }

  /** Has them say one of these there and then: for a place's scene, which knows things about the day that they do not. */
  speak(lines: readonly string[], mood: HumanMood): void {
    this.say(lines, mood, true);
  }

  private say(lines: readonly string[], mood: HumanMood, force = false): void {
    if (!force && this.time < this.speakAfter) return;
    const text = this.random.pick(lines);
    this.speakAfter = this.time + 2.2;
    this.speech = { text, until: this.time + 1.7 + text.length * 0.05, mood };
    this.world.humanSays(text, mood);
  }

  private glanceAt(point: THREE.Vector3, seconds: number): void {
    this.glance.copy(point);
    this.glanceTimer = seconds;
  }

  private wake(): void {
    if (!this.dozing) return;
    this.dozing = false;
    this.say(LINES.wake, "curious", true);
    this.world.humanMoment("wake");
    if (this.activity.kind === "station" && this.activity.stage === "doze") {
      this.activity.stage = "use";
      this.activity.timer = Math.min(this.activity.timer, 4);
      this.dozeAfter = this.time + AWAKE_FOR;
    }
  }

  private room(point: THREE.Vector3): number {
    return this.world.home.room(point.x, point.z);
  }

  // ---- senses -------------------------------------------------------------------------------

  /** True if `point` is in front of their eyes with nothing solid in the way. */
  private sees(point: THREE.Vector3, range = 9): boolean {
    if (this.dozing) return false;
    const eyes = this.body.eyes(va);
    const to = vb.subVectors(point, eyes);
    const distance = to.length();
    if (distance > range) return false;
    if (distance < 0.5) return true;
    to.multiplyScalar(1 / distance);
    const gaze = vc.copy(AXIS_Z).applyQuaternion(this.body.rig.headRotation);
    if (gaze.dot(to) < 0.36) return false;
    return this.world.physics.raycast(eyes, to, distance, "solid") >= distance - 0.14;
  }

  private sense(): void {
    const world = this.world;
    world.catCentre(this.catPoint);
    this.seesCat = this.sees(this.catPoint);
    if (this.seesCat) this.lastCatPoint.copy(this.catPoint);

    // Things that are not where they belong.
    const props = world.props.all;
    for (let checked = 0; checked < 14 && props.length > 0; checked += 1) {
      this.senseCursor = (this.senseCursor + 1) % props.length;
      const prop = props[this.senseCursor] as Prop;
      if (prop.broken || prop.held || this.noticed.has(prop) || this.ignored.has(prop) || TOYS.has(prop.kind)) continue;
      if (!prop.fallen && prop.position.distanceToSquared(prop.home) < 0.45 * 0.45) continue;
      if (prop.velocity.lengthSq() > 0.01) continue;
      if (this.sees(prop.position, 6.5)) this.noticed.add(prop);
    }
    for (const spot of this.breakages) {
      if (spot.seen || !this.sees(spot.position, 7)) continue;
      spot.seen = true;
      this.say(LINES.dismay, "cross", true);
      this.setMood("cross", 4);
      this.glanceAt(spot.position, 2);
      world.humanMoment("dismay");
    }
    // A paw on something of theirs is a more pressing matter than where the cat is standing to do it.
    const meddled = world.catMeddling;
    const minding = this.warning !== null || (meddled !== null && this.minds(meddled));
    if (this.seesCat && this.time > this.scoldAfter && !minding) {
      const offence = this.offence();
      if (offence) this.scold(offence);
    }
  }

  /** What, if anything, the cat is doing wrong where they can see it. */
  private offence(): Offence | null {
    const world = this.world;
    // In their own hands it is not doing anything, wherever that is.
    if (world.catHeld) return null;
    if (world.carried && !TOYS.has(world.carried.kind)) return "thief";
    if (world.catAirborne) return null;
    const zones = world.home.zones;
    const point = this.catPoint;
    if (inZone(zones.laptop, point)) return "laptop";
    if (inZone(zones.kitchenTops, point)) return "counter";
    if (inZone(zones.diningTable, point)) return "table";
    if (inZone(zones.desk, point)) return "desk";
    return null;
  }

  private scold(offence: Offence): void {
    // They are already seeing to it.
    if (this.activity.kind === "lift") return;
    if (this.activity.kind === "shoo") {
      this.activity.reason = offence;
      return;
    }
    this.say((offence !== "thief" && offence !== "defiance" ? this.world.home.lines?.[offence] : undefined) ?? LINES[offence], "cross", true);
    this.setMood("cross", 6);
    this.world.humanMoment("scold");
    this.begin({ kind: "shoo", reason: offence, stage: "chase", timer: 0, replan: 0, lost: 0, done: false }, 5);
  }

  // ---- deciding -----------------------------------------------------------------------------

  /** Takes up `next` if it matters more than what they are doing. */
  private begin(next: Activity, priority: number): boolean {
    if (priority <= PRIORITY[this.activity.kind] && !(this.activity.kind === "investigate" && next.kind === "investigate")) return false;
    this.start(next);
    return true;
  }

  private start(next: Activity): void {
    // Whatever they were doing, they stop: up out of the chair, hands free.
    this.putDotAway();
    this.fuss.end();
    this.lift.release();
    this.fussNotice = 0;
    if (next.kind !== "rescue") this.dropWarning();
    this.rise(next.kind === "shoo" || next.kind === "rescue" || (next.kind === "investigate" && next.hurry));
    this.body.crouch = 0;
    this.body.gesture = this.held ? "hold" : "swing";
    this.dozing = false;
    this.face = null;
    this.path.length = 0;
    this.pathIndex = 0;
    this.arrived = true;
    this.activity = next;
    const here = this.body.position;
    switch (next.kind) {
      case "station": {
        const station = this.world.home.stations[next.name];
        this.nav.routeVia(here.x, here.z, station.node, station.entry ?? station.position, this.path);
        this.go(WALK);
        break;
      }
      case "investigate":
        this.plan(next.point, 1.3, next.hurry ? HURRY : WALK);
        break;
      case "feed": {
        const station = this.world.home.stations.bowl;
        this.nav.routeVia(here.x, here.z, station.node, station.position, this.path);
        this.go(WALK);
        break;
      }
      case "tidy":
        if (next.stage === "carry") this.bring(next.prop);
        else if (!this.standBy(next.prop.position, this.takeFrom(next.prop))) {
          this.ignored.add(next.prop);
          this.noticed.delete(next.prop);
        }
        break;
      case "rescue":
        this.plan(next.prop.position, 0.75, HURRY);
        break;
      default:
        break;
    }
  }

  private plan(target: THREE.Vector3, within: number, pace: number): boolean {
    const here = this.body.position;
    const reached = this.nav.route(here.x, here.z, target, within, this.path);
    this.go(pace);
    return reached;
  }

  /**
   * Sets off for the nearest spot to something that a hand can get to it
   * from, which may be round the other side of whatever it is on or by, and
   * says whether there is one within `far` of it.
   */
  private standBy(target: THREE.Vector3, far: number): boolean {
    const here = this.body.position;
    const off = this.nav.approach(here.x, here.z, target, STAND_OFF, far, this.path);
    this.go(WALK);
    return off < Infinity;
  }

  /** The furthest off that a hand will get to something from, lying where it is. */
  private takeFrom(prop: Prop): number {
    return prop.position.y - this.body.position.y < LOW ? TAKE_LOW : TAKE_FROM;
  }

  /** Sets off with something to where it lives: to where a hand can put it there, or failing that as near as their rounds go. */
  private bring(prop: Prop): void {
    if (!this.standBy(prop.home, PUT_FROM)) this.plan(prop.home, 0.85, WALK);
  }

  private go(pace: number): void {
    this.pathIndex = 0;
    this.pace = pace;
    this.arrived = this.path.length === 0;
    this.face = null;
  }

  /** Picks the next thing to do once the present one is over. */
  private finish(): void {
    this.body.gesture = this.held ? "hold" : "swing";
    this.body.crouch = 0;
    if (this.held) {
      // Whatever took them away from it, they still have something in their hand that lives somewhere.
      this.start({ kind: "tidy", prop: this.held, stage: "carry", timer: 0 });
      return;
    }
    for (const prop of this.noticed) {
      if (prop.broken || prop.held) {
        this.noticed.delete(prop);
        continue;
      }
      this.start({ kind: "tidy", prop, stage: "go", timer: 0 });
      if (this.noticed.has(prop)) return;
    }
    this.start({ kind: "station", name: ROUTINE[this.routineIndex % ROUTINE.length] as StationName, stage: "go", timer: 0 });
  }

  // ---- a lap ---------------------------------------------------------------------------------

  /** True while the cat is on their lap. */
  get catOnLap(): boolean {
    if (!this.lapOut || this.world.catAirborne) return false;
    const cat = this.world.catCentre(va);
    const top = this.lapCentre.y + LAP_THICKNESS / 2;
    if (Math.abs(this.world.catGround - top) > 0.06) return false;
    const dx = cat.x - this.lapCentre.x;
    const dz = cat.z - this.lapCentre.z;
    const sin = Math.sin(this.lapYaw);
    const cos = Math.cos(this.lapYaw);
    return Math.abs(dx * cos - dz * sin) < LAP_SIZE[0] / 2 + 0.06 && Math.abs(dx * sin + dz * cos) < LAP_SIZE[1] / 2 + 0.06;
  }

  /**
   * Gets them up out of their seat. Somebody on their lap is asked to get
   * down first and given a moment to do it; in a hurry they are simply
   * thrown off, which is what happens to cats on laps when something
   * smashes.
   */
  private rise(hurried: boolean): void {
    const body = this.body;
    const seat = body.seat;
    if (!seat) return;
    if (!this.catOnLap) {
      body.seat = null;
      this.riseAt = 0;
      return;
    }
    if (hurried) {
      this.world.startleCat(seat.position.x, seat.position.z);
      this.riseAt = this.time + RISE_THROWN;
    } else if (this.riseAt <= 0) {
      this.say(LINES.up, "fond", true);
      this.world.shiftCat(seat.yaw);
      this.riseAt = this.time + RISE_ASKED;
    }
  }

  /** Keeps the lap where their knees are, and gets them up once it is empty or they have waited long enough. */
  private keepLap(): void {
    const body = this.body;
    const physics = this.world.physics;
    if (this.riseAt > 0 && (this.time >= this.riseAt || !this.catOnLap)) {
      this.riseAt = 0;
      body.seat = null;
    }
    const seat = this.lapSeat;
    // There while they are sat in it, and until they are well on the way up out of it.
    const out = seat !== null && body.sitting > (body.seat ? 0.9 : 0.6);
    if (seat && body.seat !== seat && body.sitting < 0.05) this.lapSeat = null;
    if (out && seat) {
      this.lapYaw = seat.yaw;
      this.lapCentre.set(
        seat.position.x + Math.sin(seat.yaw) * LAP_AHEAD,
        seat.position.y + LAP_HEIGHT - LAP_THICKNESS / 2,
        seat.position.z + Math.cos(seat.yaw) * LAP_AHEAD,
      );
      physics.moveKinematic(this.lap, this.lapCentre, seat.yaw, !this.lapOut);
    }
    if (out !== this.lapOut) {
      this.lapOut = out;
      physics.setLayer(this.lap, out ? "perch" : "none");
    }
  }

  // ---- minding their things ------------------------------------------------------------------

  /** Whether a paw on `prop` is something to say anything about: it is theirs, and it has somewhere to fall. */
  private minds(prop: Prop): boolean {
    return !TOYS.has(prop.kind) && !prop.broken && prop.position.y > MIND_HEIGHT;
  }

  /**
   * Keeps an eye on whatever the cat has laid a paw on. They say so; if it
   * pushes the thing after that they say so again; and if it pushes it after
   * that they come and take it away. Returns true while watching the cat is
   * all they are doing.
   */
  private mind(dt: number): boolean {
    const world = this.world;
    const meddled = world.catMeddling;
    let warning = this.warning;
    if (!warning) {
      if (!meddled || !this.seesCat || PRIORITY[this.activity.kind] >= PRIORITY.rescue || !this.minds(meddled)) {
        this.noticing = 0;
        return false;
      }
      // They look up first, and speak when the paw has got there: a tap is over before they can.
      this.noticing += dt;
      this.glanceAt(this.catPoint, 0.2);
      if (this.noticing < WARN_NOTICE) return false;
      this.noticing = 0;
      warning = this.warn(meddled);
    }
    const prop = warning.prop;
    if (prop.broken || prop.position.y < warning.stood - DEFY_DROP || (prop.spilt && !warning.spilt)) {
      this.defied(prop);
      return false;
    }
    if (prop.held) {
      // Somebody has picked it up: a different matter.
      this.dropWarning();
      return false;
    }
    // Once they are on their way there is nothing more to be said.
    if (this.activity.kind === "rescue") return false;
    const pushes = world.catNudges;
    if (this.time < warning.heard) {
      warning.pushes = pushes;
    } else if (pushes > warning.pushes) {
      if (warning.told >= WARN_TIMES) {
        this.say(LINES.rescue, "cross", true);
        world.humanMoment("rescue");
        this.start({ kind: "rescue", prop, stage: "go", timer: 0, replan: 0.5, done: false });
        return false;
      }
      warning.pushes = pushes;
      warning.told += 1;
      warning.heard = this.time + WARN_GRACE;
      this.say(LINES.warned, "cross", true);
    }
    warning.quiet = meddled === prop ? 0 : warning.quiet + dt;
    warning.lost = this.seesCat ? 0 : warning.lost + dt;
    if (warning.quiet > WARN_SPARED || warning.lost > WARN_LOST) {
      if (warning.lost <= WARN_LOST) this.say(LINES.spared, "calm", true);
      this.dropWarning();
      return false;
    }
    // Stopped where they are, eyes on the cat, and a finger going.
    this.setMood("cross", 0.6);
    const body = this.body;
    if (!this.held) body.gesture = "warn";
    if (body.seat === null) this.face = Math.atan2(this.catPoint.x - body.position.x, this.catPoint.z - body.position.z);
    return true;
  }

  private warn(prop: Prop): Warning {
    // At it again, and so soon: they do not start from the beginning.
    const before = this.warnedBefore;
    const again = before !== null && before.prop === prop && this.time - before.time < WARN_MEMORY;
    const told = again ? Math.min(WARN_TIMES, before.told + 1) : 1;
    this.say(told > 1 ? LINES.warned : LINES.warn, "cross", true);
    this.world.humanMoment("warn");
    const activity = this.activity;
    if (activity.kind === "station" && activity.stage === "play") {
      // The game is over.
      this.putDotAway();
      activity.stage = "use";
      activity.timer = Math.max(activity.timer, 16);
    }
    const warning: Warning = { prop, told, heard: this.time + WARN_GRACE, pushes: this.world.catNudges, quiet: 0, lost: 0, stood: prop.position.y, spilt: prop.spilt, face: this.face };
    this.warning = warning;
    return warning;
  }

  /** Lets the matter drop, and goes back to whatever they were about. */
  private dropWarning(): void {
    const warning = this.warning;
    if (!warning) return;
    this.warning = null;
    this.warnedBefore = { prop: warning.prop, time: this.time, told: warning.told };
    if (this.activity.kind === "rescue") return;
    this.face = warning.face;
    this.body.gesture = this.held ? "hold" : "swing";
  }

  /** It did it anyway, and they watched it do it. */
  private defied(prop: Prop): void {
    this.warning = null;
    this.warnedBefore = null;
    this.defiedProp = prop;
    this.defiedAt.copy(prop.position);
    this.hushUntil = this.time + DEFY_HUSH;
    // They saw where it went, so it does not have to be come across again before it is picked up: from where they stop to shout, it may well be out of sight behind what it fell off.
    this.noticed.add(prop);
    this.world.humanMoment("defy");
    this.scold("defiance");
  }

  // ---- making a fuss of the cat ----------------------------------------------------------------

  /**
   * Whether the cat has put itself where a hand could make a fuss of it, and
   * they are of a mind to: which hand, or null.
   */
  private fussable(): "L" | "R" | null {
    if (!this.welcoming || this.catStill < 0.25) return null;
    // One that has been lying on them all the while does not wake them. One that has just arrived does.
    if (this.dozing && this.catStill > FUSS_ASLEEP) return null;
    return this.fuss.handFor();
  }

  /** Whether they are sat down with their hands free and of a mind to have the cat on them. */
  private get welcoming(): boolean {
    const body = this.body;
    if (body.seat === null || body.sitting < 0.94 || this.held || this.riseAt > 0) return false;
    if (this.mood === "cross" || this.mood === "alarmed" || this.time < this.fussAfter) return false;
    // Not with something of theirs in its mouth, or under its paw.
    const carried = this.world.carried;
    return !((carried && !TOYS.has(carried.kind)) || this.world.catMeddling);
  }

  /**
   * Where a cat would get up onto their lap: the middle of it, on top.
   * Returns false if they have not got one just now.
   */
  lapPoint(out: THREE.Vector3): boolean {
    if (!this.lapOut || this.riseAt > 0) return false;
    out.copy(this.lapCentre);
    out.y += LAP_THICKNESS / 2;
    return true;
  }

  /** Whether the cat is on the floor by their knees: which is where a cat asks from. */
  private get catAtKnees(): boolean {
    if (!this.lapOut || this.world.catAirborne) return false;
    // On the floor: up on the cushion beside them it does not need asking.
    if (this.world.catGround > this.lapCentre.y - 0.3) return false;
    const cat = this.world.catCentre(va);
    return Math.hypot(cat.x - this.lapCentre.x, cat.z - this.lapCentre.z) < BECKON_RANGE;
  }

  /** Pats their knee at it. */
  private beckon(activity: Extract<Activity, { kind: "station" }>): void {
    this.beckonUntil = this.time + BECKON_TIME;
    this.beckonAfter = this.time + BECKON_REST;
    // Having asked, they neither nod off nor get up and go before it has had the chance to come.
    activity.timer = Math.max(activity.timer, BECKON_WAIT);
    this.dozeAfter = this.time + BECKON_WAIT;
    this.say(LINES.beckon, "fond", true);
    this.setMood("fond", 2);
    this.world.humanMoment("beckon");
  }

  /** True once the cat has been settled within reach for long enough to be taken as asking. */
  private noticeFuss(dt: number): boolean {
    const hand = this.fussable();
    this.fussNotice = hand ? this.fussNotice + dt : 0;
    if (!hand || this.fussNotice < FUSS_NOTICE) return false;
    this.fussHand = hand;
    return true;
  }

  private beginFuss(activity: Extract<Activity, { kind: "station" }>): void {
    this.putDotAway();
    if (this.dozing) {
      // Woken by a cat arriving: no complaints.
      this.dozing = false;
      this.world.humanMoment("wake");
    }
    activity.stage = "fuss";
    this.fussNotice = 0;
    this.fussLost = 0;
    this.fussRemark = this.time + this.random.range(FUSS_REMARK[0], FUSS_REMARK[1]);
    this.fussStrokes = 0;
    this.fuss.begin(this.fussHand);
    this.say(LINES.fuss, "fond", true);
    this.setMood("fond", 2);
    this.world.humanMoment("fuss");
  }

  /** Sat where they are with a hand on the cat, for as long as the cat will have it. */
  private makeFuss(activity: Extract<Activity, { kind: "station" }>, dt: number): void {
    const body = this.body;
    const fuss = this.fuss;
    this.setMood("fond", 1);
    const reached = fuss.update(dt) && !this.world.catAirborne;
    body.gesture = reached ? "stroke" : this.catOnLap ? "aside" : "lap";
    this.fussLost = reached ? 0 : this.fussLost + dt;
    if (this.fussLost > FUSS_LOST) {
      // It has gone, or got out of reach, which comes to the same thing.
      this.endFuss(activity);
      this.say(LINES.fussOver, "calm", true);
      return;
    }
    if (fuss.strokes > this.fussStrokes) {
      this.fussStrokes = fuss.strokes;
      this.world.humanMoment("stroke");
    }
    if (reached && this.time > this.fussRemark && fuss.phase === "stroke") {
      this.fussRemark = this.time + this.random.range(FUSS_REMARK[0], FUSS_REMARK[1]);
      // Never the same thing twice running.
      const lines = LINES.fussing;
      let line = Math.min(lines.length - 1, Math.floor(this.random.range(0, lines.length)));
      if (line === this.fussLine) line = (line + 1) % lines.length;
      this.fussLine = line;
      this.say([lines[line] as string], "fond", true);
    }
    // Nobody gets up with a cat on them until they really have to.
    if (fuss.time > FUSS_LONGEST) {
      this.fussAfter = this.time + FUSS_REST;
      this.routineIndex += 1;
      this.finish();
    }
  }

  private endFuss(activity: Extract<Activity, { kind: "station" }>): void {
    this.fuss.end();
    activity.stage = "use";
    activity.timer = Math.max(activity.timer, 5);
    this.dozeAfter = this.time + AWAKE_FOR;
    this.fussAfter = this.time + FUSS_REST;
    this.fussNotice = 0;
  }

  /**
   * The cat has bitten the hand that was stroking it. The hand comes away
   * at once, and it is some time before it is offered again. Returns false
   * if there was no hand there to bite.
   */
  nipped(): boolean {
    const activity = this.activity;
    if (activity.kind === "lift" && this.lift.has) {
      // Bitten for their trouble. The hands open, and whichever of them its head was nearer is the one that got it.
      const body = this.body;
      const head = this.world.catBack(0, headAt, headFacing);
      body.handed = body.palm("L", va).distanceToSquared(head) < body.palm("R", vb).distanceToSquared(head) ? "L" : "R";
      this.lift.release();
      this.stung = this.time + STING_TIME;
      this.stungRemark = this.time + STING_REMARK;
      body.gesture = "sting";
      this.say(LINES.nip, "alarmed", true);
      this.setMood("alarmed", 0.9);
      this.world.humanMoment("bite");
      this.afterLift(activity, STING_TIME);
      return true;
    }
    if (activity.kind !== "station" || activity.stage !== "fuss") return false;
    this.endFuss(activity);
    this.fussAfter = this.time + NIP_SULK;
    this.stung = this.time + STING_TIME;
    this.stungRemark = this.time + STING_REMARK;
    this.body.handed = this.fussHand;
    this.body.gesture = "sting";
    this.say(LINES.nip, "alarmed", true);
    this.setMood("alarmed", 0.9);
    this.world.humanMoment("nip");
    return true;
  }

  // ---- picking the cat up ---------------------------------------------------------------------

  /** True if the cat is somewhere it can be lifted off, and they have the hands to do it with. */
  private liftable(): boolean {
    const world = this.world;
    if (this.held || world.carried || world.catAirborne || world.catHeld || !this.seesCat) return false;
    const offence = this.offence();
    return offence !== null && PERCHES.has(offence);
  }

  /** True if the cat is to be lifted off what it is on and not flapped at: it has stayed put there, or sat down. */
  private mayLift(): boolean {
    if (this.time < this.liftAfter || !this.liftable()) return false;
    return this.world.catPosture !== "stand" || this.catStill > LIFT_STILL;
  }

  /**
   * True while the cat is still where they set out to pick it up from. They
   * do not have to be looking at it to know that: getting round a chair to
   * it, they have their back to it half the time.
   */
  private waiting(activity: Extract<Activity, { kind: "lift" }>): boolean {
    const world = this.world;
    return !this.held && !world.carried && !world.catAirborne && !world.catHeld && ribsAt.distanceTo(activity.from) <= LIFT_MOVED;
  }

  /** Sets off to pick the cat up from where it is. Returns false if there is nowhere to stand to do that from. */
  private beginLift(reason: Offence): boolean {
    this.world.catRibs(ribsAt, ribsTurn);
    if (!this.standBy(ribsAt, LIFT_FROM)) return false;
    this.pace = LIFT_PACE;
    this.activity = { kind: "lift", reason, stage: "go", timer: 0, tries: 0, fought: 0, told: false, from: ribsAt.clone(), to: new THREE.Vector3(), rest: 0 };
    return true;
  }

  /** Thinks better of picking it up, and goes back to seeing it off the way they always have. */
  private chaseAgain(reason: Offence): void {
    this.lift.end();
    this.liftAfter = this.time + LIFT_REST;
    this.path.length = 0;
    this.arrived = true;
    this.face = null;
    // Past the point where a cat that has got down by itself is told so, and let alone.
    this.activity = { kind: "shoo", reason, stage: "chase", timer: 0.8, replan: 0, lost: 0, done: false };
  }

  /** It is out of their hands, one way or another: they stand there for `rest` seconds, and then get on with their day. */
  private afterLift(activity: Extract<Activity, { kind: "lift" }>, rest: number): void {
    activity.stage = "after";
    activity.timer = 0;
    activity.rest = rest;
    this.liftAfter = this.time + LIFT_REST;
    this.path.length = 0;
    this.arrived = true;
    this.face = null;
  }

  /** Sets off with the cat for somewhere to put it down: the nearest place there is for that which is far enough from where it was. */
  private carryOff(activity: Extract<Activity, { kind: "lift" }>): void {
    const here = this.body.position;
    const from = activity.from;
    const spots = this.world.home.setDowns;
    const tried = new Set<THREE.Vector3>();
    for (let pass = 0; pass < spots.length; pass += 1) {
      let best: THREE.Vector3 | null = null;
      let nearest = Infinity;
      for (const spot of spots) {
        if (tried.has(spot) || Math.hypot(spot.x - from.x, spot.z - from.z) < LIFT_AWAY) continue;
        const away = Math.hypot(spot.x - here.x, spot.z - here.z);
        if (away >= nearest) continue;
        nearest = away;
        best = spot;
      }
      if (!best) break;
      tried.add(best);
      if (this.standBy(best, PUT_FROM)) {
        activity.to.copy(best);
        return;
      }
    }
    // Nowhere they can get to: then down behind them, which is at least not where it was.
    const dx = here.x - from.x;
    const dz = here.z - from.z;
    const away = Math.max(1e-3, Math.hypot(dx, dz));
    activity.to.set(here.x + (dx / away) * LIFT_AHEAD[1], here.y, here.z + (dz / away) * LIFT_AHEAD[1]);
    this.path.length = 0;
    this.arrived = true;
  }

  private liftCat(activity: Extract<Activity, { kind: "lift" }>, dt: number): void {
    const body = this.body;
    const world = this.world;
    const lift = this.lift;
    const here = body.position;
    activity.timer += dt;
    if (activity.stage === "after") {
      // Hands in the air if it got away from them, a bitten one nursed, and otherwise on their hips: and a look at it.
      this.glanceAt(this.catPoint, 0.3);
      if (this.time < this.stung) {
        body.gesture = "sting";
        if (this.stungRemark > 0 && this.time > this.stungRemark) {
          this.stungRemark = 0;
          this.say(LINES.nipAfter, "cross", true);
          this.setMood("cross", 1.6);
        }
      } else if (body.gesture !== "up" || activity.timer > LIFT_HANDS_UP) body.gesture = "hips";
      if (this.seesCat) this.face = Math.atan2(this.catPoint.x - here.x, this.catPoint.z - here.z);
      if (activity.timer > activity.rest) {
        this.scoldAfter = this.time + 1.5;
        this.finish();
      }
      return;
    }
    // Their eyes are on it from start to finish.
    world.catRibs(ribsAt, ribsTurn);
    this.glanceAt(world.catBack(0, headAt, headFacing), 0.3);
    this.setMood("cross", 1);
    if (activity.stage === "go") {
      // It has not waited for them.
      if (!this.waiting(activity)) {
        this.chaseAgain(activity.reason);
        return;
      }
      if (!this.arrived) return;
      activity.stage = "take";
      activity.timer = 0;
      return;
    }
    if (activity.stage === "take") {
      if (!lift.active) {
        if (!this.waiting(activity) || activity.timer > LIFT_WAIT) {
          this.chaseAgain(activity.reason);
          return;
        }
        // Round to face it, and up out of whatever they were sat in, before the hands go out.
        this.face = Math.atan2(ribsAt.x - here.x, ribsAt.z - here.z);
        if (body.sitting > 0.12 || Math.abs(angleDelta(body.yaw, this.face)) > SQUARE_ON) return;
        lift.begin();
      }
      if (!lift.update(dt)) {
        // Their hands closed on nothing. Once more, if it is still there to be had; and then it is seen off like any other cat.
        activity.tries += 1;
        if (activity.tries < LIFT_TRIES && this.liftable() && this.standBy(ribsAt, LIFT_FROM)) {
          activity.from.copy(ribsAt);
          activity.stage = "go";
          activity.timer = 0;
          return;
        }
        this.chaseAgain(activity.reason);
        return;
      }
      if (lift.has) {
        activity.stage = "scold";
        activity.timer = 0;
        lift.shown = true;
        this.face = null;
        this.say(LINES.lifted, "cross", true);
        world.humanMoment("lift");
      }
      return;
    }
    // They have it.
    if (!lift.update(dt)) {
      if (lift.put) {
        this.say(LINES.put, "cross", true);
        world.humanMoment("putdown");
        this.afterLift(activity, LIFT_AFTER);
      } else this.lostCat(activity);
      return;
    }
    // What it does about that is up to it. Enough of it, and it is out of their hands.
    activity.fought += clamp01(world.catStruggle) * dt;
    if (activity.fought > LIFT_FOUGHT) {
      lift.release();
      this.lostCat(activity);
      return;
    }
    if (!activity.told && activity.fought > LIFT_HOLD_STILL) {
      activity.told = true;
      this.say(LINES.holdStill, "cross", true);
    }
    if (activity.stage === "scold") {
      // Held up where it has to look at them.
      lift.shown = true;
      if (activity.timer > LIFT_SCOLD) {
        // In against their chest with it, and round to face the way they are taking it.
        lift.shown = false;
        lift.close = true;
        this.roundWay = null;
        this.carryOff(activity);
        activity.stage = "carry";
        activity.timer = 0;
      }
    } else if (activity.stage === "carry") {
      // Down to where it is carried once they are on their way.
      if (body.speed > LIFT_UNDER_WAY) lift.close = false;
      if (this.arrived || activity.timer > LIFT_CARRY) {
        this.path.length = 0;
        this.arrived = true;
        activity.stage = "put";
        activity.timer = 0;
      }
    } else if (lift.phase === "have") {
      // Round to face where it goes, and down with it: a little in front of their feet.
      const dx = activity.to.x - here.x;
      const dz = activity.to.z - here.z;
      const away = Math.hypot(dx, dz);
      if (away > 0.2) this.face = Math.atan2(dx, dz);
      if (this.face !== null && Math.abs(angleDelta(body.yaw, this.face)) > SQUARE_ON && activity.timer < LIFT_WAIT) return;
      const ahead = clamp(away, LIFT_AHEAD[0], LIFT_AHEAD[1]);
      lift.setDown(floorAt.set(here.x + Math.sin(body.yaw) * ahead, here.y, here.z + Math.cos(body.yaw) * ahead));
    }
  }

  /** It has got out of their hands. */
  private lostCat(activity: Extract<Activity, { kind: "lift" }>): void {
    this.body.gesture = "up";
    this.say(LINES.slipped, "alarmed", true);
    this.setMood("alarmed", 1.2);
    this.world.humanMoment("slip");
    this.afterLift(activity, LIFT_LOST);
  }

  // ---- the red dot ----------------------------------------------------------------------------

  private mayPlay(): boolean {
    return !this.playing && this.time > this.playAfter && this.mood !== "cross" && this.mood !== "alarmed";
  }

  private beginPlay(activity: Extract<Activity, { kind: "station" }>): void {
    activity.stage = "play";
    this.playing = true;
    this.playNotice = 0;
    this.playUntil = this.time + PLAY_FIRST;
    this.playEnds = this.time + PLAY_LONGEST;
    this.playSeen = this.world.dotPounces;
    this.playScore = 0;
    this.playLost = 0;
    this.say(LINES.play, "fond");
    this.setMood("fond", 2);
    this.world.humanMoment("play");
  }

  /** Sat where they are, pointing it about the floor for as long as the cat will chase it. */
  private play(activity: Extract<Activity, { kind: "station" }>, dt: number): void {
    const body = this.body;
    const world = this.world;
    body.gesture = "point";
    world.shineDot(body.pointerGrip(va), body.yaw);
    const dot = world.dotPoint;
    body.reach.copy(dot ?? this.catPoint);
    // They watch the cat, not the dot; unless the cat has gone, when the dot is all there is to watch.
    this.setMood("fond", 1);
    if (!this.seesCat && dot) this.glanceAt(dot, 0.3);
    const pounces = world.dotPounces;
    if (pounces > this.playSeen) {
      this.playScore += pounces - this.playSeen;
      this.playSeen = pounces;
      this.playUntil = Math.min(this.playEnds, Math.max(this.playUntil, this.time + PLAY_ON));
      if (this.time > this.playRemark) {
        this.playRemark = this.time + PLAY_REMARK;
        // Never the same thing twice running.
        const lines = LINES.pounced;
        let line = Math.min(lines.length - 1, Math.floor(this.random.range(0, lines.length)));
        if (line === this.playLine) line = (line + 1) % lines.length;
        this.playLine = line;
        this.say([lines[line] as string], "fond", true);
      }
    }
    this.playLost = this.seesCat ? 0 : this.playLost + dt;
    // A cat that has come and got on them has said what it wants, and it is not the light: that goes away
    // without a word, and the next thing said is said to the cat.
    const onThem = this.catOnLap;
    if (this.time < this.playUntil && this.playLost < PLAY_LOST && !onThem) return;
    if (!onThem) this.say(this.playScore > 0 ? LINES.played : LINES.bored, "fond", true);
    this.putDotAway();
    // One thing said at a time.
    this.beckonAfter = Math.max(this.beckonAfter, this.time + 2.4);
    // A page or two more before the book wins.
    activity.stage = "use";
    activity.timer = Math.max(activity.timer, 16);
  }

  private putDotAway(): void {
    if (!this.playing) return;
    this.playing = false;
    this.playAfter = this.time + PLAY_REST;
    this.world.shineDot(null);
  }

  private seatOf(station: Station): Seat {
    const depth = station.depth ?? 0.24;
    return {
      position: new THREE.Vector3(station.position.x - Math.sin(station.yaw) * depth, station.seat ?? 0.45, station.position.z - Math.cos(station.yaw) * depth),
      yaw: station.yaw,
      recline: station.recline,
      legs: station.legs,
    };
  }

  private think(dt: number): void {
    const activity = this.activity;
    const body = this.body;
    const world = this.world;
    switch (activity.kind) {
      case "station": {
        const station = world.home.stations[activity.name];
        if (activity.stage === "go") {
          if (!this.arrived) break;
          this.face = station.yaw;
          if (Math.abs(angleDelta(body.yaw, station.yaw)) > 0.2) break;
          const [low, high] = DURATION[activity.name];
          activity.timer = this.random.range(low, high);
          if (station.pose === "sit") {
            body.seat = this.seatOf(station);
            this.lapSeat = station.lap ? body.seat : null;
            activity.stage = "settle";
          } else {
            activity.stage = "use";
          }
        } else if (activity.stage === "settle") {
          if (body.sitting > 0.94) activity.stage = "use";
        } else if (activity.stage === "fuss") {
          this.makeFuss(activity, dt);
        } else if (this.noticeFuss(dt)) {
          // Whatever they were at, it can wait.
          this.beginFuss(activity);
        } else if (activity.stage === "play") {
          this.play(activity, dt);
        } else if (this.time < this.stung) {
          // Nursing it, and looking at the cat that did it.
          body.gesture = "sting";
          this.glanceAt(this.catPoint, 0.3);
          if (this.stungRemark > 0 && this.time > this.stungRemark) {
            this.stungRemark = 0;
            this.say(LINES.nipAfter, "cross", true);
            this.setMood("cross", 1.6);
          }
        } else if (this.time < this.beckonUntil) {
          body.gesture = "pat";
          this.glanceAt(this.catPoint, 0.3);
        } else {
          const dozing = activity.stage === "doze";
          // With the cat on their lap there is nowhere there to put their hands, or a book.
          body.gesture = this.catOnLap ? "aside" : dozing ? "lap" : USE[activity.name];
          if (station.focus) body.reach.copy(station.focus);
          activity.timer -= dt;
          // Stopped at their knees where they can see it, it wants to come up.
          const atKnees = this.catAtKnees;
          if (!dozing && atKnees && this.time > this.beckonAfter && this.seesCat && this.catStill > BECKON_STILL && this.welcoming) {
            this.beckon(activity);
            break;
          }
          // With the cat sitting further off looking at them, the book can wait. (Not with it sitting on them: there is no pointing a light at the floor round a cat.)
          const watched = activity.name === "sofa" && !dozing && !atKnees && !this.catOnLap && this.seesCat && this.mayPlay()
            && Math.hypot(this.catPoint.x - body.position.x, this.catPoint.z - body.position.z) < PLAY_RANGE;
          this.playNotice = watched ? this.playNotice + dt : 0;
          if (this.playNotice > PLAY_NOTICE) {
            this.beginPlay(activity);
            break;
          }
          if (activity.name === "sofa" && !dozing && activity.timer < 14 && this.time > this.dozeAfter) {
            // A page or two and the book wins.
            activity.stage = "doze";
            this.dozing = true;
            world.humanMoment("doze");
          }
          if (dozing && this.time > this.speakAfter + 2.5) this.say(LINES.doze, "calm");
          if (activity.timer <= 0) {
            this.routineIndex += 1;
            this.finish();
          }
        }
        break;
      }
      case "investigate": {
        if (activity.stage === "go") {
          this.glanceAt(activity.point, 0.3);
          if (!this.arrived) break;
          activity.stage = "look";
          activity.timer = activity.hurry ? 2.6 : 2;
          this.face = Math.atan2(activity.point.x - body.position.x, activity.point.z - body.position.z);
          body.gesture = "hips";
        } else {
          this.glanceAt(activity.point, 0.3);
          activity.timer -= dt;
          if (activity.timer <= 0) {
            if (this.noticed.size === 0 && !this.breakages.some((spot) => spot.seen)) this.say(LINES.nothing, "calm");
            this.finish();
          }
        }
        break;
      }
      case "shoo": {
        const target = this.seesCat ? this.catPoint : this.lastCatPoint;
        const distance = Math.hypot(target.x - body.position.x, target.z - body.position.z);
        // Chasing and flapping are timed from when they began. A glare is counted down, below.
        if (activity.stage !== "glare") activity.timer += dt;
        if (activity.stage === "chase") {
          if (activity.reason === "defiance" && activity.timer < DEFY_BEAT) {
            // It looked at them and did it. That takes a moment to believe.
            this.face = Math.atan2(target.x - body.position.x, target.z - body.position.z);
            if (!this.held) body.gesture = "up";
            break;
          }
          if (body.gesture === "up") body.gesture = this.held ? "hold" : "swing";
          activity.lost = this.seesCat ? 0 : activity.lost + dt;
          // Having done what it was told not to, it is not let off for looking innocent afterwards.
          const still = this.offence() !== null || (activity.reason === "sofa" && this.time - this.lastScratch < 1.5)
            || (activity.reason === "defiance" && activity.timer < DEFY_CHASE);
          if (activity.lost > 3.2 || activity.timer > 16) {
            this.say(LINES.lost, "cross");
            this.scoldAfter = this.time + 2;
            this.finish();
            break;
          }
          if (this.seesCat && !still && activity.timer > 0.7) {
            // It has thought better of it.
            this.say(LINES.stay, "cross");
            activity.stage = "glare";
            activity.timer = 1.2;
            this.path.length = 0;
            this.arrived = true;
            break;
          }
          // Close enough to flap at, or as close as they are going to get.
          if (this.seesCat && (distance < 1.3 || (this.arrived && activity.timer > 0.5 && distance < 3.4))) {
            if (this.time >= this.liftAfter && this.liftable()) {
              // One that stays where it is to see what they will do about it is not flapped at: it is lifted off.
              // It gets a moment to show which it is going to be.
              if (this.mayLift()) {
                if (this.beginLift(activity.reason)) break;
              } else if (activity.timer < LIFT_BEAT) {
                this.path.length = 0;
                this.arrived = true;
                this.face = Math.atan2(target.x - body.position.x, target.z - body.position.z);
                break;
              }
            }
            activity.stage = "shoo";
            activity.timer = 0;
            this.path.length = 0;
            this.arrived = true;
            break;
          }
          activity.replan -= dt;
          if (activity.replan <= 0) {
            activity.replan = 0.45;
            this.plan(target, 0.95, HURRY);
          }
        } else if (activity.stage === "shoo") {
          this.face = Math.atan2(target.x - body.position.x, target.z - body.position.z);
          body.gesture = "shoo";
          if (activity.timer > 0.32 && !activity.done) {
            activity.done = true;
            // Not on top of what they have only just shouted.
            this.say(LINES.shoo, "cross", activity.reason !== "defiance");
            world.startleCat(body.position.x, body.position.z);
            world.humanMoment("shoo");
          }
          if (activity.timer > 0.95) {
            activity.stage = "glare";
            activity.timer = 1.3;
          }
        } else {
          this.face = Math.atan2(target.x - body.position.x, target.z - body.position.z);
          body.gesture = "hips";
          activity.timer -= dt;
          if (activity.timer <= 0) {
            this.scoldAfter = this.time + 1.5;
            this.finish();
          }
        }
        break;
      }
      case "lift":
        this.liftCat(activity, dt);
        break;
      case "tidy": {
        const prop = activity.prop;
        if (prop.broken || (prop.held && this.held !== prop)) {
          this.noticed.delete(prop);
          this.finish();
          break;
        }
        if (activity.stage === "go") {
          if (!this.arrived) break;
          const away = Math.hypot(prop.position.x - body.position.x, prop.position.z - body.position.z);
          if (away > this.takeFrom(prop) + 0.1) {
            // It has rolled off since they set out. They go after it once; and if it is out of reach then too, it stays there.
            if (!activity.again && this.standBy(prop.position, this.takeFrom(prop))) {
              activity.again = true;
              break;
            }
            this.ignored.add(prop);
            this.noticed.delete(prop);
            this.finish();
            break;
          }
          activity.stage = "pick";
          activity.timer = 0;
        } else if (activity.stage === "pick") {
          // The hand goes to the part of it that a hand takes it by, and the rest of them follows it down.
          const by = handhold(prop);
          this.face = Math.atan2(prop.position.x - body.position.x, prop.position.z - body.position.z);
          // Round to face it first: nobody turns once they are down on their heels.
          if (activity.timer === 0 && Math.abs(angleDelta(body.yaw, this.face)) > SQUARE_ON) break;
          body.gesture = "reach";
          body.grasp = by.hold;
          body.reach.set(by.at[0], by.at[1], by.at[2]).applyQuaternion(prop.object.quaternion).add(prop.position);
          activity.timer += dt;
          if (activity.timer > TAKE_TIME) {
            body.held(va, rotation);
            if (va.distanceTo(body.reach) > HAND_SHORT) {
              // They could not get a hand to it. It may have rolled, so they go after it once more; and then leave it where it is.
              body.grasp = null;
              body.gesture = "swing";
              activity.tries = (activity.tries ?? 0) + 1;
              if (activity.tries < 2 && this.standBy(prop.position, this.takeFrom(prop))) {
                activity.stage = "go";
                activity.again = false;
                break;
              }
              this.ignored.add(prop);
              this.noticed.delete(prop);
              this.finish();
              break;
            }
            this.take(prop);
            body.gesture = "hold";
            this.say(LINES.tidy, "cross");
            this.bring(prop);
            activity.stage = "carry";
          }
        } else if (activity.stage === "carry") {
          if (!this.arrived) break;
          activity.stage = "place";
          activity.timer = 0;
        } else {
          const by = this.heldBy ?? handhold(prop);
          this.face = Math.atan2(prop.home.x - body.position.x, prop.home.z - body.position.z);
          // Up off their heels and round to face where it goes, before it is put there.
          if (activity.timer === 0 && (body.crouching > 0.3 || Math.abs(angleDelta(body.yaw, this.face)) > SQUARE_ON)) break;
          if (activity.timer === 0) this.wayHome(prop, by);
          body.gesture = "place";
          // Up in front of a shelf first, and then in onto it.
          const inward = this.putRound && this.putLeg > 0;
          body.reach.set(by.at[0], by.at[1], by.at[2]).applyAxisAngle(AXIS_Y, prop.homeYaw).add(this.putVia(inward ? smoothstep(PUT_UP, PUT_UP + PUT_IN, activity.timer) : 1, vc));
          activity.timer += dt;
          // Once the hand has brought it there, or as near as it can be brought, it is stood straight as the hand lets go of it.
          if (activity.timer > (inward ? PUT_UP + PUT_IN + PUT_LET_GO : PLACE_TIME - SETTLE_TIME)) this.setDown(prop);
          if (this.heldLeaving && this.heldIn <= 0) {
            this.letGo();
            world.props.release(prop, va.set(0, 0, 0));
            world.props.place(prop, prop.home, prop.homeYaw);
            prop.fallen = false;
            this.noticed.delete(prop);
            world.humanMoment("tidy");
            this.finish();
          }
        }
        break;
      }
      case "rescue": {
        const prop = activity.prop;
        if (prop.broken || prop.held) {
          this.dropWarning();
          this.finish();
          break;
        }
        activity.timer += dt;
        const reach = Math.hypot(prop.position.x - body.position.x, prop.position.z - body.position.z);
        if (activity.stage === "go") {
          this.glanceAt(prop.position, 0.2);
          if (!this.arrived) {
            // It may not be where it was when they set off.
            activity.replan -= dt;
            if (activity.replan <= 0) {
              activity.replan = 0.5;
              this.plan(prop.position, 0.75, HURRY);
            }
            break;
          }
          if (reach > 1.15) {
            // They cannot get at it after all.
            this.dropWarning();
            this.finish();
            break;
          }
          activity.stage = "flap";
          activity.timer = 0;
        } else {
          // The cat is seen off first, if it is still at it; and then the thing is taken out of harm's way.
          this.face = Math.atan2(prop.position.x - body.position.x, prop.position.z - body.position.z);
          const near = Math.hypot(this.catPoint.x - prop.position.x, this.catPoint.z - prop.position.z) < RESCUE_FLAP;
          if ((near || activity.done) && activity.timer < RESCUE_FLAP_TIME) {
            body.gesture = "shoo";
            if (activity.timer > 0.25 && !activity.done) {
              activity.done = true;
              world.startleCat(body.position.x, body.position.z);
              world.humanMoment("shoo");
            }
            break;
          }
          this.dropWarning();
          this.warnedBefore = null;
          if (this.held) {
            // With their hands full, seeing the cat off is all they can do about it.
            this.finish();
            break;
          }
          this.noticed.add(prop);
          this.activity = { kind: "tidy", prop, stage: "pick", timer: 0 };
        }
        break;
      }
      case "feed": {
        const station = world.home.stations.bowl;
        if (activity.stage === "go") {
          if (!this.arrived) break;
          this.face = station.yaw;
          if (Math.abs(angleDelta(body.yaw, station.yaw)) > 0.25) break;
          activity.stage = "pour";
          activity.timer = 0;
        } else {
          body.gesture = "reach";
          body.grasp = null;
          body.reach.copy(world.home.bowl);
          body.reach.y += 0.12;
          activity.timer += dt;
          if (activity.timer > 1.5 && !world.bowlFull) {
            world.bowlFull = true;
            world.humanMoment("feed");
            this.say(LINES.fed, "fond", true);
            this.setMood("fond", 4);
          }
          if (activity.timer > 2.4) this.finish();
        }
        break;
      }
      default:
        break;
    }
  }

  // ---- moving -------------------------------------------------------------------------------

  private move(dt: number): void {
    const body = this.body;
    const here = body.position;
    // No walking until they are up out of the chair and off their haunches.
    const ready = body.sitting < 0.12 && body.crouching < 0.25 && body.stumble < 0.5;
    // Stopped to tell the cat something, they stay stopped until that is settled.
    const halted = this.warning !== null && this.activity.kind !== "rescue";
    const target = halted ? undefined : this.path[this.pathIndex];
    let wanted = 0;
    if (target && ready) {
      const dx = target.x - here.x;
      const dz = target.z - here.z;
      const distance = Math.hypot(dx, dz);
      const last = this.pathIndex === this.path.length - 1;
      if (distance < (last ? 0.07 : 0.3)) {
        this.pathIndex += 1;
        if (this.pathIndex >= this.path.length) {
          this.path.length = 0;
          this.arrived = true;
        }
      } else {
        const heading = Math.atan2(dx, dz);
        const off = angleDelta(body.yaw, heading);
        const rate = (this.lift.has ? LIFT_TURN : this.pace > WALK ? 5.2 : 3.8) * dt;
        let turn = clamp(off, -rate, rate);
        if (this.lift.close) {
          // Round with it whichever way does not swing it into something, if there is such a way.
          if (this.roundWay === null) this.roundWay = this.wayRound(heading);
          if (Math.abs(off) < LIFT_SQUARE) this.roundWay = 0;
          else if (this.roundWay !== 0 && Math.sign(off) !== this.roundWay) turn = this.roundWay * rate;
        }
        body.yaw += turn;
        // Slow right down to turn, and into the last step.
        wanted = this.pace * clamp01(1.25 - Math.abs(off) / (this.lift.has ? LIFT_SQUARE : 1.1)) * (last ? clamp(distance / 0.6, 0.22, 1) : 1);
      }
    } else if (this.face !== null && ready) {
      const off = angleDelta(body.yaw, this.face);
      const rate = (this.lift.has ? LIFT_TURN : 3.6) * dt;
      body.yaw += clamp(off, -rate, rate);
    }
    body.speed = moveToward(body.speed, wanted, (wanted > body.speed ? 3.2 : 6) * dt);
    here.x += Math.sin(body.yaw) * body.speed * dt;
    here.z += Math.cos(body.yaw) * body.speed * dt;
  }

  /**
   * Which way round to `heading` they should go with what they have against
   * their chest: 1 or -1 for the long way, if the short way would swing it
   * into the house or its furniture and the long way would not, and 0 for
   * the short way.
   */
  private wayRound(heading: number): -1 | 0 | 1 {
    const off = angleDelta(this.body.yaw, heading);
    const short = Math.abs(off);
    const way = off < 0 ? -1 : 1;
    if (short < LIFT_SQUARE || this.roundClear(short, way)) return 0;
    const long = Math.PI * 2 - short;
    return long < LIFT_ROUND_MOST && this.roundClear(long, -way) ? (way < 0 ? 1 : -1) : 0;
  }

  /** Whether there is nothing in the way of its hindquarters for `angle` round from the way they face, radians, going `way`. */
  private roundClear(angle: number, way: number): boolean {
    const here = this.body.position;
    const yaw = this.body.yaw;
    const physics = this.world.physics;
    const [out, up, ball] = LIFT_SWEPT;
    const steps = Math.max(1, Math.ceil(angle / 0.2));
    for (let step = 0; step < steps; step += 1) {
      const a = yaw + (way * angle * step) / steps;
      const b = yaw + (way * angle * (step + 1)) / steps;
      va.set(here.x + Math.sin(a) * out, here.y + up, here.z + Math.cos(a) * out);
      vb.set(here.x + Math.sin(b) * out, here.y + up, here.z + Math.cos(b) * out);
      if (physics.sweepBall(va, vb, ball, "solid") < 0.999) return false;
    }
    return true;
  }

  /** Cats get under feet. */
  private underfoot(): void {
    const world = this.world;
    const body = this.body;
    const here = body.position;
    // Not one they have in their hands, though.
    if (world.catHeld || world.catAirborne || Math.abs(world.catGround - here.y) > 0.22 || body.sitting > 0.3) return;
    const cat = world.catCentre(va);
    const dx = cat.x - here.x;
    const dz = cat.z - here.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.4) {
      // Legs have right of way.
      const scale = 1.5 / Math.max(distance, 0.05);
      world.nudgeCat(dx * scale, dz * scale);
    }
    if (body.speed < 0.75 || this.time < this.tripAfter) return;
    const ax = here.x + Math.sin(body.yaw) * 0.34;
    const az = here.z + Math.cos(body.yaw) * 0.34;
    if (Math.hypot(cat.x - ax, cat.z - az) > 0.3) return;
    this.tripAfter = this.time + 6;
    body.stumble = 1;
    body.speed *= 0.2;
    this.say(LINES.trip, "alarmed", true);
    this.setMood("alarmed", 2);
    world.humanMoment("trip");
    const prop = this.held;
    if (prop) {
      // Whatever was in hand goes flying.
      this.letGo();
      world.props.release(prop, vb.set(Math.sin(body.yaw) * 1.6, 1.2, Math.cos(body.yaw) * 1.6));
      this.noticed.add(prop);
      if (this.activity.kind === "tidy") this.finish();
    }
  }

  private look(dt: number): void {
    const body = this.body;
    if (this.glanceTimer > 0) {
      this.glanceTimer -= dt;
      body.lookAt = this.glance;
      return;
    }
    const close = Math.hypot(this.catPoint.x - body.position.x, this.catPoint.z - body.position.z) < 2.4;
    if (this.seesCat && (this.mood === "cross" || this.mood === "fond" || this.activity.kind === "shoo" || (close && this.activity.kind !== "station"))) {
      body.lookAt = this.catPoint;
      return;
    }
    const activity = this.activity;
    if (activity.kind === "station" && activity.stage === "use") {
      // What they are there to look at; unless they have a book open, which is what they look at then.
      const focus = this.world.home.stations[activity.name].focus;
      body.lookAt = focus && activity.name !== "sofa" && body.gesture !== "read" ? focus : null;
      return;
    }
    body.lookAt = null;
  }

  /**
   * Takes hold of something the hands have got to. From then on it goes
   * where the hand goes. It does not jump to how a hand holds it, though:
   * it is in the hand as it lay, and shifts in it over the next moment,
   * turned whichever way round is nearest to how it lay.
   */
  private take(prop: Prop): void {
    const by = handhold(prop);
    this.world.props.hold(prop);
    this.held = prop;
    this.heldBy = by;
    this.body.grasp = by.hold;
    this.heldIn = 0;
    this.heldLeaving = false;
    this.heldShort = 0;
    this.putRound = false;
    this.body.held(va, rotation);
    turned.copy(rotation).invert().multiply(prop.object.quaternion);
    const lies = 2 * Math.atan2(turned.y, turned.w);
    this.heldTurn = by.turn === null ? lies : by.turn + Math.PI * Math.round((lies - by.turn) / Math.PI);
    // Where it is from where the hand would have it, and how it is turned from that, as the hand has them.
    this.inHand(by, va, rotation);
    turned.copy(rotation).invert();
    this.heldOff.position.subVectors(prop.position, va).applyQuaternion(turned);
    this.heldOff.rotation.copy(turned).multiply(prop.object.quaternion);
  }

  /**
   * Works out how what they hold is to get to its place, and how much of
   * that is in the hand. Straight there, if nothing is in the way. If what
   * its place is on is, then up in front of that, as near to it as leaves
   * the thing room, and in over the edge: with the hand taking it as far of
   * that as it can, and the thing going the rest by itself. Fills `putAt`,
   * `putWay`, `putRound` and `putLeg`.
   */
  private wayHome(prop: Prop, by: Carry): void {
    const body = this.body;
    const physics = this.world.physics;
    const home = prop.home;
    this.putAt.copy(home);
    this.putRound = false;
    this.putLeg = 2;
    // What they can get a hand to depends on what there is in front of them to keep out of.
    this.roomAhead();
    // Is there anything between where it is and just above where it goes? A ball no bigger than clears its place tells.
    const from = va;
    this.inHand(by, from, rotation);
    const over = this.putWay[1].copy(home);
    over.y += PUT_OVER;
    const round = clamp(Math.min(prop.spec.radius * 0.8, sole(prop) + PUT_OVER - 0.008), 0.012, 0.12);
    if (physics.sweepBall(from, over, round, "solid") >= 0.999) return;
    // There is. How near to its place can it go and still have a clear way up, or down, to the height of it?
    const low = Math.min(from.y, over.y);
    const high = Math.max(from.y, over.y);
    const start = vb.set(from.x, (low + high) / 2, from.z);
    const end = vc.set(over.x, start.y, over.z);
    const along = start.distanceTo(end);
    const got = along < 1e-4 ? 1 : Math.max(0, physics.sweepPost(start, end, round, Math.max(0.001, (high - low) / 2)) - PUT_CLEAR / along);
    const edge = this.putWay[0].lerpVectors(start, end, got);
    edge.y = over.y;
    this.putRound = true;
    // And how far along that can a hand take it?
    const short = (at: THREE.Vector3): number => body.shortOf(vd.set(by.at[0], by.at[1], by.at[2]).applyAxisAngle(AXIS_Y, prop.homeYaw).add(at), by.hold);
    if (short(home) <= PUT_WITHIN) return;
    // Not all the way. As far in over the edge as it can, then.
    this.putLeg = 1;
    for (let step = 4; step >= 1; step -= 1) {
      this.putAt.lerpVectors(edge, over, step / 4);
      if (short(this.putAt) <= PUT_WITHIN) return;
    }
    // Or as far up in front of it.
    this.putLeg = 0;
    const height = from.y;
    const steps = Math.max(1, Math.ceil(Math.abs(over.y - height) / PUT_STEP));
    for (let step = 0; step <= steps; step += 1) {
      this.putAt.set(edge.x, lerp(over.y, height, step / steps), edge.z);
      if (short(this.putAt) <= PUT_WITHIN) return;
    }
  }

  /**
   * Where the hand is taking what it holds, `inward` of the way in from the
   * top of the way up to as far as it takes it, 0..1.
   */
  private putVia(inward: number, out: THREE.Vector3): THREE.Vector3 {
    if (!this.putRound || this.putLeg === 0 || inward >= 1) return out.copy(this.putAt);
    const edge = this.putWay[0];
    const over = this.putWay[1];
    if (this.putLeg === 1) return out.lerpVectors(edge, this.putAt, inward);
    const across = edge.distanceTo(over);
    const gone = inward * (across + PUT_OVER);
    return gone < across ? out.lerpVectors(edge, over, gone / across) : out.lerpVectors(over, this.putAt, (gone - across) / PUT_OVER);
  }

  /** Each place in turn that it goes by on its way from the hand to where it lives: `index` counts from 0, and the last of them is its home. */
  private wayPoint(index: number, home: THREE.Vector3): THREE.Vector3 {
    const at = this.putRound ? this.putLeg + index : 2;
    return at < 2 ? (this.putWay[at] as THREE.Vector3) : home;
  }

  /**
   * Starts what they hold on its way out of the hand, to stand at its home
   * as it should: set down there, if that is where the hand has it, and
   * tossed the rest of the way if the hand could not get that far.
   */
  private setDown(prop: Prop): void {
    if (this.heldLeaving || !this.heldBy) return;
    this.heldLeaving = true;
    this.heldFrom.position.copy(prop.home);
    this.heldFrom.rotation.setFromAxisAngle(AXIS_Y, prop.homeYaw);
    this.inHand(this.heldBy, va, rotation);
    this.putFrom.copy(va);
    this.heldShort = 0;
    for (let index = 0; ; index += 1) {
      const to = this.wayPoint(index, prop.home);
      this.heldShort += va.distanceTo(to);
      if (to === prop.home) break;
      va.copy(to);
    }
  }

  /** They have nothing in their hands any more: whoever calls this says what becomes of the thing. */
  private letGo(): void {
    this.held = null;
    this.heldBy = null;
    this.body.grasp = null;
  }

  /** Where what they hold is, in the hand that holds it, in the world. */
  private inHand(by: Carry, position: THREE.Vector3, turn: THREE.Quaternion): void {
    this.body.held(position, turn);
    turn.multiply(turned.setFromAxisAngle(AXIS_Y, this.heldTurn));
    // The hand has it by a part of it that is not always its middle.
    position.sub(vb.set(by.at[0], by.at[1], by.at[2]).applyQuaternion(turn));
  }

  private carry(dt: number): void {
    const prop = this.held;
    const by = this.heldBy;
    if (!prop || !by) return;
    if (prop.broken) {
      this.letGo();
      return;
    }
    const short = this.heldLeaving ? this.heldShort : 0;
    this.heldIn = clamp01(this.heldIn + (this.heldLeaving ? -dt : dt) / (SETTLE_TIME + short * TOSS_TIME));
    this.inHand(by, va, rotation);
    if (this.heldIn < 1 && !this.heldLeaving) {
      // Just taken: it is in the hand, and still some of the way from how it lay there to how it is held.
      const still = 1 - this.heldIn * this.heldIn * (3 - 2 * this.heldIn);
      va.add(vb.copy(this.heldOff.position).multiplyScalar(still).applyQuaternion(rotation));
      rotation.multiply(turned.identity().slerp(this.heldOff.rotation, still));
    } else if (this.heldIn < 1) {
      const eased = this.heldIn * this.heldIn * (3 - 2 * this.heldIn);
      if (this.putRound) {
        // The rest of the way up in front of what its place is on, in over the edge and down: from where the hand let go of it.
        let left = (1 - eased) * short;
        va.copy(this.putFrom);
        for (let index = 0; ; index += 1) {
          const to = this.wayPoint(index, this.heldFrom.position);
          const leg = va.distanceTo(to);
          if (left <= leg || to === this.heldFrom.position) {
            va.lerp(to, leg > 1e-6 ? Math.min(1, left / leg) : 1);
            break;
          }
          left -= leg;
          va.copy(to);
        }
      } else {
        // Set down, it eases out of the hand. Tossed, it goes at the one speed all the way, and up and over.
        const tossed = smoothstep(TOSS_FROM, TOSS_AT, short);
        const t = lerp(eased, this.heldIn, tossed);
        va.lerpVectors(this.heldFrom.position, va, t);
        va.y += Math.sin(Math.PI * this.heldIn) * short * TOSS_HEIGHT * tossed;
      }
      rotation.copy(turned.copy(this.heldFrom.rotation).slerp(rotation, eased));
    }
    this.world.props.carry(prop, va, rotation);
  }

  private moveCapsule(): void {
    const body = this.body;
    const physics = this.world.physics;
    const pelvis = body.rig.pose.pelvis;
    va.set(pelvis.x, body.position.y + 0.76, pelvis.z);
    physics.moveKinematic(this.capsule, va, 0, !this.placed);
    // Sat down, they are a different shape: one a cat can get in close to, and up onto.
    const seat = body.seat;
    const down = seat !== null && body.sitting > 0.7;
    if (down && seat) physics.moveKinematic(this.seated, seat.position, seat.yaw, !this.seatedOut);
    if (down !== this.seatedOut || !this.placed) {
      this.seatedOut = down;
      physics.setLayer(this.seated, down ? "human" : "none");
      physics.setLayer(this.capsule, down ? "none" : "human");
    }
    this.placed = true;
  }
}
