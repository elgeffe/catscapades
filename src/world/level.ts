import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import type { Mover } from "./mover";
import * as furniture from "./furniture";
import { COLOURS } from "./furniture";
import { buildCeiling, buildFloor, buildOutside, buildWall, door, window as windowOpening, WALL_HEIGHT } from "./house";
import type { PropKind } from "./prop-catalogue";
import { rugTexture } from "./textures";

/**
 * The flat: an open living room and kitchen, a study and a bedroom, with
 * everything in them. This file is the level design; it is the only place
 * that knows where things are.
 */

export interface PropPlacement {
  readonly kind: PropKind;
  readonly position: THREE.Vector3;
  readonly yaw: number;
  /** A name the game can find it by ("deskMug", "fish"...). */
  readonly tag?: string;
  readonly tint?: number;
  /** Tipped onto its side to start with (a book lying flat is the default; this stands one up). */
  readonly pitch?: number;
}

export interface Zone {
  readonly min: THREE.Vector3;
  readonly max: THREE.Vector3;
}

/** Somewhere the human goes to do something. */
export interface Station {
  /** Where they stand (or where their feet are when seated). */
  readonly position: THREE.Vector3;
  /** Which way they face. */
  readonly yaw: number;
  readonly pose: "stand" | "sit" | "crouch";
  /** Height of the seat, for sitting. */
  readonly seat?: number;
  /** How far behind where they stand the seat is, metres, if it is not a chair's worth. */
  readonly depth?: number;
  /** How far they lean back into it, radians; and how far out in front of their hips their feet end up, metres. */
  readonly recline?: number;
  readonly legs?: number;
  /** True if, sat here, they have a lap with room on it for a cat. */
  readonly lap?: boolean;
  /** Nearest point of the walking network. */
  readonly node: string;
  /** Where they walk to before settling in, if that is not `position` itself. */
  readonly entry?: THREE.Vector3;
  /** What their hands are busy with here. */
  readonly focus?: THREE.Vector3;
}

/** Somewhere a stranger stands or sits. */
export interface Post {
  readonly position: THREE.Vector3;
  readonly yaw: number;
  /** The height of what they sit on here, if they sit. */
  readonly seat?: number;
  /** How long they stay, seconds, where this is one stop on a round. */
  readonly wait?: number;
}

export interface LampSpec {
  readonly position: THREE.Vector3;
  readonly colour: number;
  readonly intensity: number;
  readonly distance: number;
  /** True for a lamp whose shade lets light out underneath and nowhere else: one hung over a table. */
  readonly shaded?: boolean;
  /** A name for a lamp that may not be on, depending on how the story has gone: the scene says which are out (`Simulation.unlit`). */
  readonly tag?: string;
}

/** A hole in an outside wall that the sun can shine through. */
export interface SunWindow {
  readonly along: "x" | "z";
  readonly fixed: number;
  readonly from: number;
  readonly to: number;
  readonly bottom: number;
  readonly top: number;
}

/**
 * What a place has to have for somebody to live in it: where they go to do
 * things, how they walk between them, and what they mind a cat being on.
 * A place without one has nobody in it.
 */
export interface Home {
  readonly stations: Readonly<Record<StationName, Station>>;
  /** The human's walking network: named points and the straight, clear lines between them. */
  readonly nav: { readonly nodes: Readonly<Record<string, readonly [number, number]>>; readonly edges: readonly (readonly [string, string])[] };
  /** What is theirs, and no place for a cat. One a place has not got is a box with nothing in it, somewhere under the ground. */
  readonly zones: Readonly<Record<HomeZoneName, Zone>>;
  /** Where they put the cat's dinner. */
  readonly bowl: THREE.Vector3;
  /** Open floor to put a cat down on that has been lifted off something: well away from anything it should not be on. */
  readonly setDowns: readonly THREE.Vector3[];
  /** Which room a point is in: a noise from another room is not so loud. */
  room(x: number, z: number): number;
  /** What they say about a cat on something, where the usual words would be the wrong ones for this place. */
  readonly lines?: Readonly<Partial<Record<"counter" | "table" | "desk" | "laptop" | "sofa", readonly string[]>>>;
}

export interface Level {
  readonly group: THREE.Group;
  readonly props: readonly PropPlacement[];
  /** Places the to-do list cares about, by whatever names the list for this place knows them. */
  readonly zones: Readonly<Record<string, Zone>>;
  /** Whoever lives here, or null for a place with nobody in it. */
  readonly home: Home | null;
  readonly lamps: readonly LampSpec[];
  readonly catStart: { readonly position: THREE.Vector3; readonly yaw: number };
  /** Direction sunlight travels. */
  readonly sun: THREE.Vector3;
  /** The windows on the sunny sides of the house. */
  readonly sunWindows: readonly SunWindow[];
  /** True out of doors, where the sun gets to whatever nothing is in the way of. */
  readonly openAir: boolean;
  /** True where it is first thing in the morning: a low sun and a warm light. Afternoon if left out. */
  readonly dawn?: boolean;
  readonly bounds: Zone;
  /** Things worth sharpening claws on. */
  readonly scratchPosts: readonly THREE.Vector3[];
  /** The cat's food bowl, if there is one here. */
  readonly bowl: THREE.Vector3 | null;
  /** Where flies get in, and hang about when there is nobody to bother: by the big window. */
  readonly flyHaunt: THREE.Vector3;
  /** Where a bird sits out of reach, in a place that has one. The middle of the ground it comes down to is then `flyHaunt`. */
  readonly perches?: readonly THREE.Vector3[];
  /** The rugs, and how thick they are. */
  readonly rugs: readonly Rug[];
  readonly rugThickness: number;
  /** True after dark: no sun, a little moon, and whatever lamps there are. */
  readonly night?: boolean;
  /** What is seen along the horizon. Rooftops, if left out. */
  readonly outlook?: "town" | "hills" | "mountains";
  /** Places the scene played here goes by, by whatever names it knows them: where somebody stands, where the pigeons come down. */
  readonly spots?: Readonly<Record<string, THREE.Vector3>>;
  /** Where the people of a place stand, sit and walk to, by who they are: one post, or the stops of a round. */
  readonly posts?: Readonly<Record<string, readonly Post[]>>;
  /** Ways along the ground, by name: a beat somebody walks, the way a tram goes. */
  readonly routes?: Readonly<Record<string, readonly THREE.Vector3[]>>;
  /** The parts of the place that move, by name: a tram, an awning, a hatch. */
  readonly movers?: Readonly<Record<string, Mover>>;
  /** A cat whose middle is below this has fallen off the place altogether, and is put back where it last stood safely. */
  readonly pit?: number;
}

/** A rug: where the middle of it is, how far it reaches along its own x and z, and how it is turned. */
export interface Rug {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly yaw: number;
}

/** The places a person keeps a cat off. */
export type HomeZoneName = "laptop" | "kitchenTops" | "diningTable" | "desk" | "sofa";
/** A zone for a place that has not got the thing: nothing is ever in it. */
export const NOWHERE: Zone = { min: new THREE.Vector3(0, -100, 0), max: new THREE.Vector3(0, -100, 0) };
export type StationName = "desk" | "coffee" | "sofa" | "bookcase" | "bowl" | "fridge" | "window" | "wardrobe";

const WALLS = {
  outside: 0xd9cfbd,
  main: 0xf0e7d8,
  study: 0xa3b5c1,
  bedroom: 0xe9d3c8,
} as const;

/**
 * A rug is something lying on the floor, not a picture of one: paws stand on
 * it, what is dropped on it lies on it, and light falls on it. This is how
 * thick it is, and how far in from the edge it gets to be that thick: the edge
 * slopes, so that what is rolled or pushed at it rides up onto it instead of
 * being stopped dead by a step.
 */
const RUG = 0.012;
const RUG_EDGE = 0.03;

interface RugSpec extends Rug {
  readonly colours: readonly [string, string, string, string];
}

const RUGS: readonly RugSpec[] = [
  { x: -2.2, z: -1.6, width: 2.7, depth: 1.9, yaw: Math.PI / 2, colours: ["#b5563f", "#3f4f5c", "#e3b25c", "#efe3cc"] },
  { x: 4.3, z: 2.45, width: 2.1, depth: 1.4, yaw: 0, colours: ["#4f6f7c", "#2f3e4a", "#d9a441", "#e8dfcc"] },
  { x: 3.5, z: -1.7, width: 1.5, depth: 0.9, yaw: Math.PI / 2, colours: ["#c98f7f", "#7a4a4a", "#f1e3d3", "#f1e3d3"] },
];

export const zone = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): Zone => ({
  min: new THREE.Vector3(minX, minY, minZ),
  max: new THREE.Vector3(maxX, maxY, maxZ),
});

export function inZone(area: Zone, point: THREE.Vector3): boolean {
  return point.x >= area.min.x && point.x <= area.max.x && point.y >= area.min.y && point.y <= area.max.y && point.z >= area.min.z && point.z <= area.max.z;
}

export function buildLevel(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const HALF = Math.PI / 2;
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };

  // ---- shell -------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  buildFloor(b, { kind: "planks", tint: 0xb98a5c, min: [-4.07, -3.67], max: [2.4, 2.95], grain: "z" });
  buildFloor(b, { kind: "tile", tint: 0xe9e3d6, min: [-4.07, 2.95], max: [2.4, 4.47] });
  buildFloor(b, { kind: "planks", tint: 0xa97a4f, min: [2.4, 0.6], max: [6.27, 4.47], grain: "x" });
  buildFloor(b, { kind: "pile", tint: 0xcfc5b2, min: [2.4, -3.67], max: [6.27, 0.6] });
  buildCeiling(b, [-4.07, -3.67], [6.27, 4.47]);
  buildOutside(b, [-4.07, -3.67], [6.27, 4.47]);

  // South.
  buildWall(b, { along: "x", fixed: -3.6, from: -4.07, to: 2.4, tintNegative: WALLS.outside, tintPositive: WALLS.main, openings: [windowOpening(-2.7, 0.3, 0.42, 2.1, 0.3)] });
  buildWall(b, { along: "x", fixed: -3.6, from: 2.4, to: 6.27, tintNegative: WALLS.outside, tintPositive: WALLS.bedroom, openings: [windowOpening(3.6, 5.2, 0.9, 2.0)] });
  // North.
  buildWall(b, { along: "x", fixed: 4.4, from: -4.07, to: 2.4, tintNegative: WALLS.main, tintPositive: WALLS.outside, openings: [windowOpening(-1.9, -0.3, 1.08, 1.95, -0.14)] });
  buildWall(b, { along: "x", fixed: 4.4, from: 2.4, to: 6.27, tintNegative: WALLS.study, tintPositive: WALLS.outside });
  // West.
  buildWall(b, {
    along: "z",
    fixed: -4.0,
    from: -3.67,
    to: 4.47,
    tintNegative: WALLS.outside,
    tintPositive: WALLS.main,
    openings: [windowOpening(-2.25, -0.95, 1.12, 2.0, 0.12), windowOpening(2.5, 3.6, 1.08, 1.95, 0.14)],
  });
  // East.
  buildWall(b, { along: "z", fixed: 6.2, from: -3.67, to: 0.6, tintNegative: WALLS.bedroom, tintPositive: WALLS.outside });
  buildWall(b, { along: "z", fixed: 6.2, from: 0.6, to: 4.47, tintNegative: WALLS.study, tintPositive: WALLS.outside, openings: [windowOpening(1.9, 3.3, 0.9, 2.0, -0.16)] });
  // Between the main room and the two smaller ones, and between those.
  buildWall(b, { along: "z", fixed: 2.4, from: -3.6, to: 0.6, tintNegative: WALLS.main, tintPositive: WALLS.bedroom, openings: [door(-2.25, -1.35)] });
  buildWall(b, { along: "z", fixed: 2.4, from: 0.6, to: 4.4, tintNegative: WALLS.main, tintPositive: WALLS.study, openings: [door(1.5, 2.4)] });
  buildWall(b, { along: "x", fixed: 0.6, from: 2.4, to: 6.2, tintNegative: WALLS.bedroom, tintPositive: WALLS.study });

  furniture.curtains(b, "x", -3.6, -2.7, 0.3, 1, COLOURS.mustard);
  furniture.curtains(b, "x", -3.6, 3.6, 5.2, 1, COLOURS.sage);
  furniture.curtains(b, "z", 6.2, 1.9, 3.3, -1, COLOURS.navy);

  // ---- living room ---------------------------------------------------------------------
  furniture.sofa(b, -3.47, -1.6, HALF);
  put("cushion", -3.4, 0.52, -2.2, 0.3, { tint: 0xd8a23f });
  put("cushion", -3.4, 0.52, -1.0, -0.2, { tint: 0xc66a4a });
  furniture.coffeeTable(b, -2.15, -1.6, HALF);
  put("remote", -2.1, 0.415, -1.25, 0.4);
  put("magazine", -2.2, 0.41, -1.8, 0.2);
  put("magazine", -2.18, 0.419, -1.83, -0.3, { tint: 0x4f7b83 });
  put("mug", -2.05, 0.45, -2.0, 1, { tag: "coffeeMug", tint: 0x4f7b83 });
  furniture.tvStand(b, 2.12, -0.35, -HALF);
  put("frame", 2.1, 0.572, 0.25, -HALF);
  put("succulent", 2.08, 0.522, -0.95, 0);
  const bookcaseTop = furniture.bookcase(b, 1.7, -3.38, 0, 1.0, [0.42, 0.8, 1.18, 1.56]);
  b.at(1.7, 0, -3.38, 0);
  furniture.bookRow(b, -0.46, 0.2, 0.092, 0.03, 3);
  furniture.bookRow(b, -0.1, 0.46, 0.432, 0.03, 11);
  furniture.bookRow(b, -0.46, -0.05, 0.812, 0.03, 19);
  furniture.bookRow(b, 0.05, 0.46, 1.192, 0.03, 27);
  put("book", 1.95, 0.83, -3.36, 0.3, { tint: 0x9c3d2e });
  put("book", 1.95, 0.862, -3.36, -0.2, { tint: 0x4c6b4f });
  put("frame", 1.42, 1.284, -3.36, 0.15);
  put("trophy", 1.42, 1.674, -3.36, 0);
  put("succulent", 2.0, 1.614, -3.36, 0);
  put("vase", 1.72, bookcaseTop + 0.132, -3.36, 0, { tag: "bookcaseVase", tint: 0xc66a4a });
  const post = furniture.catTree(b, 0.78, -3.18, 0);
  furniture.catBed(b, -0.55, -2.7);
  furniture.sideTable(b, -3.55, -0.28);
  put("lamp", -3.6, 0.534, -0.3, 0, { tag: "sideLamp" });
  put("glass", -3.44, 0.58, -0.2, 0);
  lamps.push({ position: furniture.floorLamp(b, -3.62, -2.95), colour: 0xffd9a0, intensity: 2.2, distance: 5 });
  put("plant", -3.5, 0.152, 0.55, 0.4, { tag: "plant" });
  furniture.openBox(b, -2.75, 0.9, 0.5);
  put("toyMouse", -0.3, 0.02, -1.3, 2.1, { tag: "toyMouse" });
  put("yarn", -1.4, RUG + 0.057, -0.4, 0, { tint: 0xd9573f });
  // Window seat.
  put("book", -2.3, 0.438, -3.42, 1.2, { tint: 0x33658a });
  put("succulent", 0.02, 0.462, -3.42, 0);
  furniture.picture(b, -4.0 + 0.076, 1.5, -0.1, HALF, 0.5, 0.38, [0x4f7b83, 0xd8a23f, 0xe9d3c8, 0xc66a4a]);
  furniture.picture(b, 2.4 - 0.076, 1.5, 0.95, -HALF, 0.34, 0.44, [0x8fa58a, 0xf0e7d8, 0x34495e]);

  // ---- kitchen and dining ----------------------------------------------------------------
  furniture.counter(b, -1.69, 4.02, Math.PI, 4.48, { sink: -0.59, hob: 1.21 });
  furniture.counter(b, -3.62, 3.005, HALF, 1.41, {});
  furniture.fridge(b, 1.0, 4.0, Math.PI);
  furniture.wallCupboard(b, -2.965, 4.16, Math.PI, 1.93);
  furniture.wallCupboard(b, 0.2, 4.16, Math.PI, 0.8);
  b.at(0, 0, 0, 0);
  b.box("tile", 0xf4f0e6, [-1.69, 1.2, 4.327], [4.48, 0.6, 0.012], { collide: false, shadow: false });
  b.box("tile", 0xf4f0e6, [-3.927, 1.2, 3.005], [0.012, 0.6, 1.41], { collide: false, shadow: false });
  furniture.appliance(b, -0.05, 0.9, 4.12, Math.PI, [0.22, 0.34, 0.28], 0x3a3d42);
  furniture.appliance(b, -2.25, 0.9, 4.14, Math.PI, [0.3, 0.19, 0.17], 0xc8ccd0);
  put("bowl", -0.72, 0.942, 3.98, 0, { tag: "fruitBowl" });
  put("apple", -0.76, 0.99, 3.97, 0);
  put("orange", -0.68, 0.99, 4.01, 0);
  put("apple", -0.72, 1.05, 3.96, 0, { tint: 0x8fb04a });
  put("cerealBox", -2.68, 1.042, 4.16, 0.15);
  put("bottle", -3.25, 1.032, 4.15, 0);
  put("tin", -3.5, 0.957, 4.1, 0, { tint: 0x4f7b83 });
  put("tin", -3.42, 0.957, 3.98, 0);
  put("plate", -1.9, 0.913, 3.98, 0);
  put("plate", -1.9, 0.937, 3.98, 0);
  put("plate", -1.9, 0.961, 3.98, 0);
  put("glass", -1.55, 0.96, 3.9, 0);
  put("plate", 0.24, 0.913, 3.95, 0, { tint: 0xa9c7d6 });
  put("fish", 0.24, 0.94, 3.95, 0.5, { tag: "fish" });
  put("mug", -3.6, 0.95, 2.6, 0.3, { tint: 0xd8a23f });
  put("mug", -3.68, 0.95, 2.78, 1.3, { tint: 0xf3efe7 });
  put("shaker", -3.55, 0.943, 3.3, 0);
  put("spoon", -3.5, 0.908, 2.95, 0.8);
  put("succulent", -1.55, 1.122, 4.25, 0);
  put("succulent", -0.65, 1.122, 4.25, 0, { tint: 0xe9e2d2 });
  furniture.diningTable(b, -0.9, 1.75, 0);
  furniture.chair(b, -1.3, 1.16, 0);
  furniture.chair(b, -0.42, 1.0, 0.3);
  furniture.chair(b, -1.3, 2.34, Math.PI);
  furniture.chair(b, -0.5, 2.34, Math.PI);
  put("vase", -0.9, 0.882, 1.75, 0, { tag: "tableVase" });
  put("plate", -1.3, 0.763, 1.55, 0);
  put("plate", -0.5, 0.763, 1.95, 0);
  put("glass", -1.12, 0.81, 1.62, 0);
  put("glass", -0.34, 0.81, 1.9, 0);
  put("shaker", -0.72, 0.793, 1.6, 0);
  put("shaker", -0.66, 0.793, 1.64, 0, { tint: 0x33363b });
  put("spoon", -1.48, 0.758, 1.5, 0.1);
  lamps.push({ position: furniture.pendantLamp(b, -0.9, 1.75, 1.52), colour: 0xffe2b5, intensity: 3.2, distance: 5.5, shaded: true });
  put("bin", 1.82, 0.212, 4.02, 0, { tag: "bin" });
  const bowlPlace = furniture.bowls(b, 2.14, 3.2, -HALF);

  // ---- study -------------------------------------------------------------------------------
  furniture.desk(b, 4.4, 3.97, Math.PI);
  // The laptop: fixed to the desk, and warm.
  b.at(4.3, 0.7425, 3.93, Math.PI);
  b.box("metal", 0xb8bec4, [0, 0.008, 0], [0.33, 0.016, 0.23], { round: 0.006 });
  b.box("plastic", COLOURS.black, [0, 0.0165, -0.01], [0.29, 0.002, 0.13], { collide: false, shadow: false });
  b.box("metal", 0xb8bec4, [0, 0.12, -0.135], [0.33, 0.22, 0.012], { round: 0.005, collide: "obstacle" });
  b.box("glow", 0x9fc3e8, [0, 0.122, -0.1285], [0.3, 0.19, 0.002], { collide: false, shadow: false });
  furniture.officeChair(b, 4.3, 3.28, 0.12);
  furniture.wallShelf(b, 4.4, 1.42, 4.33, Math.PI, 1.3);
  furniture.filingCabinet(b, 5.55, 4.05, Math.PI);
  furniture.bookcase(b, 2.62, 3.35, HALF, 1.0, [0.42, 0.8, 1.18], COLOURS.oak);
  b.at(2.62, 0, 3.35, HALF);
  furniture.bookRow(b, -0.46, 0.46, 0.092, 0.03, 33);
  furniture.bookRow(b, -0.46, 0.1, 0.432, 0.03, 41);
  furniture.bookRow(b, -0.2, 0.46, 0.812, 0.03, 53);
  furniture.sofa(b, 5.45, 1.3, -HALF * 0.55, 0.95);
  put("mug", 4.92, 0.79, 3.78, 2.4, { tag: "deskMug" });
  put("pencilCup", 3.88, 0.793, 4.16, 0);
  put("lamp", 5.0, 0.755, 4.14, 0, { tag: "deskLamp", tint: 0x4f7b83 });
  put("phone", 4.72, 0.748, 3.74, 0.3);
  put("book", 3.92, 0.76, 3.82, 0.2, { tint: 0x7a4a6b });
  put("trophy", 3.95, 1.52, 4.2, 0);
  put("succulent", 4.4, 1.46, 4.2, 0);
  put("frame", 4.85, 1.51, 4.2, Math.PI);
  put("glass", 5.55, 0.74, 4.0, 0);
  put("magazine", 5.52, 0.685, 4.12, 0.2);
  put("vase", 2.66, 1.692, 3.1, 0, { tint: 0xe9e2d2 });
  put("clock", 2.64, 1.61, 3.6, HALF);
  put("paperBall", 3.3, 0.032, 3.9, 0);
  put("paperBall", 3.45, 0.032, 4.08, 0);
  put("paperBall", 3.12, 0.032, 4.14, 0);
  put("yarn", 5.1, RUG + 0.057, 2.1, 0, { tint: 0x4f7b83 });
  furniture.openBox(b, 3.0, 1.05, 0.2);
  furniture.picture(b, 2.4 + 0.076, 1.55, 1.05, HALF, 0.36, 0.3, [0xd8a23f, 0xf0e7d8, 0x4f7b83]);

  // ---- bedroom -----------------------------------------------------------------------------
  furniture.bed(b, 5.02, -1.7, -HALF);
  furniture.nightstand(b, 5.9, -0.55, -HALF);
  furniture.nightstand(b, 5.9, -2.85, -HALF);
  furniture.wardrobe(b, 3.4, 0.24, Math.PI);
  b.at(2.9, 0, -3.15, 0);
  b.cylinder("matte", 0xc9ad85, [0, 0.24, 0], 0.22, 0.48, { radiusTop: 0.26, segments: 20, collide: "obstacle" });
  b.cylinder("fabric", 0xf3efe7, [0, 0.47, 0], 0.24, 0.04, { collide: false, segments: 20 });
  put("sock", 3.25, 0.018, -2.95, 0.7, { tag: "sock" });
  put("sock", 3.05, 0.018, -2.72, 2.3, { tag: "sock", tint: 0x4f7b83 });
  put("sock", 4.6, 0.6, -1.2, 1.1, { tag: "sock", tint: 0xd8a23f });
  put("slipper", 3.75, RUG + 0.032, -1.4, HALF + 0.2, { tag: "slipper" });
  put("slipper", 3.7, RUG + 0.032, -1.66, HALF - 0.3, { tag: "slipper" });
  put("clock", 5.92, 0.532, -0.48, -HALF);
  put("glass", 5.8, 0.54, -0.68, 0);
  put("lamp", 5.92, 0.494, -2.85, 0, { tag: "bedLamp", tint: 0xdfb3a6 });
  put("book", 5.82, 0.498, -2.7, 0.4, { tint: 0x33658a });
  furniture.picture(b, 6.2 - 0.076, 1.75, -1.7, -HALF, 0.7, 0.4, [0xdfb3a6, 0xf3efe7, 0x8fa58a, 0x34495e]);

  // ---- rugs --------------------------------------------------------------------------------
  const group = b.finish();
  for (const rug of RUGS) {
    const w = rug.width / 2;
    const d = rug.depth / 2;
    const corners: [number, number, number][] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) corners.push([sx * w, 0, sz * d], [sx * (w - RUG_EDGE), RUG, sz * (d - RUG_EDGE)]);
    }
    physics.addStatic({ type: "hull", points: corners }, new THREE.Vector3(rug.x, 0, rug.z), rug.yaw, "ground");
    if (!visual || typeof document === "undefined") continue;
    // The same shape to look at: a box with its top drawn in by the slope of the edge. The pattern
    // is on the top of it; the edge is bound in the colour of its border.
    const geometry = new THREE.BoxGeometry(rug.width, RUG, rug.depth);
    const at = geometry.getAttribute("position");
    const facing = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < at.count; i += 1) {
      if (facing.getY(i) < 0.5) uv.setXY(i, 0.01, 0.01);
      if (at.getY(i) > 0) at.setXYZ(i, at.getX(i) - Math.sign(at.getX(i)) * RUG_EDGE, at.getY(i), at.getZ(i) - Math.sign(at.getZ(i)) * RUG_EDGE);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: rugTexture(...rug.colours), roughness: 1 }));
    mesh.position.set(rug.x, RUG / 2, rug.z);
    mesh.rotation.y = rug.yaw;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  physics.refresh();

  const zones = {
    fridgeTop: zone(0.65, 1.7, 3.67, 1.35, 2.3, 4.33),
    cupboardTop: zone(-3.95, 2.1, 3.95, 0.62, 2.6, 4.4),
    catBed: zone(-0.9, -0.05, -3.05, -0.2, 0.5, -2.35),
    laptop: zone(4.05, 0.7, 3.72, 4.55, 1.2, 4.12),
    pillow: zone(5.3, 0.5, -2.5, 6.1, 1.2, -0.9),
    kitchenTops: zone(-3.95, 0.85, 2.3, 0.6, 1.45, 4.35),
    diningTable: zone(-1.68, 0.7, 1.3, -0.12, 1.3, 2.2),
    desk: zone(3.62, 0.7, 3.58, 5.18, 1.3, 4.35),
    sofa: zone(-3.95, 0.3, -2.62, -3.0, 1.2, -0.58),
    // For a cat that is only finding its feet: the top of its own tree, and the kitchen.
    treeTop: zone(0.6, 1.1, -3.45, 1.15, 1.7, -2.9),
    coffeeTable: zone(-2.5, 0.38, -2.2, -1.8, 1.0, -1.0),
  };
  const home: Home = {
    zones,
    bowl: bowlPlace.food,
    stations: {
      desk: {
        position: new THREE.Vector3(4.3, 0, 3.52),
        yaw: 0,
        pose: "sit",
        seat: 0.51,
        node: "study",
        entry: new THREE.Vector3(3.74, 0, 3.22),
        focus: new THREE.Vector3(4.3, 0.775, 3.87),
      },
      coffee: { position: new THREE.Vector3(-0.1, 0, 3.42), yaw: 0, pose: "stand", node: "kitchen", focus: new THREE.Vector3(-0.08, 1.0, 3.95) },
      fridge: { position: new THREE.Vector3(1.0, 0, 3.35), yaw: 0, pose: "stand", node: "kitchen", focus: new THREE.Vector3(0.8, 1.15, 3.66) },
      bowl: { position: new THREE.Vector3(1.72, 0, 3.2), yaw: -HALF + Math.PI, pose: "crouch", node: "kitchenEast", focus: new THREE.Vector3(2.14, 0.12, 3.32) },
      // Sat well back in it, with their legs out in front of them: there is a lap, and a cat can walk onto it off the cushion.
      sofa: {
        position: new THREE.Vector3(-2.86, 0, -1.2),
        yaw: HALF,
        pose: "sit",
        seat: 0.45,
        depth: 0.5,
        recline: 0.14,
        legs: 0.5,
        lap: true,
        node: "sofaSide",
        entry: new THREE.Vector3(-2.72, 0, -1.2),
      },
      bookcase: { position: new THREE.Vector3(1.7, 0, -2.75), yaw: Math.PI, pose: "stand", node: "living", focus: new THREE.Vector3(1.62, 1.3, -3.2) },
      window: { position: new THREE.Vector3(-1.2, 0, -2.2), yaw: Math.PI, pose: "stand", node: "living" },
      wardrobe: { position: new THREE.Vector3(3.4, 0, -0.55), yaw: 0, pose: "stand", node: "bedroom", focus: new THREE.Vector3(3.3, 1.2, -0.1) },
    },
    nav: {
      nodes: {
        study: [3.75, 2.65],
        // Round the far side of the desk chair, for what lives at that end of the desk and on the shelf over it.
        studyEast: [5.0, 2.65],
        studyDoor: [2.95, 1.95],
        hall: [1.75, 1.95],
        kitchenEast: [1.4, 3.0],
        kitchen: [-0.2, 3.1],
        kitchenWest: [-2.4, 3.1],
        diningEast: [0.75, 0.9],
        centre: [0.6, 0.2],
        living: [0.3, -1.9],
        sofaNorth: [-2.6, -0.1],
        sofaSide: [-2.72, -1.2],
        bedroomDoorWest: [1.8, -1.8],
        bedroomDoor: [2.95, -1.8],
        bedroom: [3.4, -1.0],
        // The foot of the bed, for the way down the far side of it to the table there.
        bedroomSouth: [3.55, -3.0],
      },
      edges: [
        ["study", "studyDoor"],
        ["study", "studyEast"],
        ["studyDoor", "hall"],
        ["hall", "kitchenEast"],
        ["kitchenEast", "kitchen"],
        ["kitchen", "kitchenWest"],
        ["hall", "diningEast"],
        ["diningEast", "centre"],
        ["hall", "centre"],
        ["centre", "living"],
        ["centre", "sofaNorth"],
        ["sofaNorth", "sofaSide"],
        ["living", "bedroomDoorWest"],
        ["centre", "bedroomDoorWest"],
        ["bedroomDoorWest", "bedroomDoor"],
        ["bedroomDoor", "bedroom"],
        ["bedroom", "bedroomSouth"],
      ],
    },
    // The middle of the main room; by its own bowls; and the study rug.
    setDowns: [new THREE.Vector3(0.6, 0, -0.6), new THREE.Vector3(1.5, 0, 2.4), new THREE.Vector3(3.9, 0, 1.8)],
    // The main room, the study and the bedroom.
    room: (x, z) => (x < 2.4 ? 0 : z > 0.6 ? 1 : 2),
  };

  return {
    group,
    props,
    zones,
    home,
    lamps,
    catStart: { position: new THREE.Vector3(-0.55, 0.05, -2.7), yaw: 0.5 },
    sun: new THREE.Vector3(0.42, -0.6, 0.68).normalize(),
    sunWindows: [
      { along: "x", fixed: -3.6, from: -2.7, to: 0.3, bottom: 0.42, top: 2.1 },
      { along: "x", fixed: -3.6, from: 3.6, to: 5.2, bottom: 0.9, top: 2.0 },
      { along: "z", fixed: -4.0, from: -2.25, to: -0.95, bottom: 1.12, top: 2.0 },
      { along: "z", fixed: -4.0, from: 2.5, to: 3.6, bottom: 1.08, top: 1.95 },
    ],
    bounds: zone(-4.07, 0, -3.67, 6.27, WALL_HEIGHT, 4.47),
    scratchPosts: [post, new THREE.Vector3(-2.98, 0.3, -2.45)],
    bowl: bowlPlace.food,
    flyHaunt: new THREE.Vector3(-1.5, 1.25, -2.85),
    rugs: RUGS,
    rugThickness: RUG,
    openAir: false,
  };
}
