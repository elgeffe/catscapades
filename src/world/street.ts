import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import { zone, type LampSpec, type Level, type Post, type PropPlacement } from "./level";
import { Mover } from "./mover";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The front of the house and what is across the road from it: a strip of
 * front garden behind a low wall, the drive with the car on it, the garage
 * standing open, a quiet road with a removal van at the kerb, and on the far
 * side of that a small playground with nobody in it.
 *
 * South (-z) is the house; the road runs east and west. Nobody the cat
 * knows is about: only the removal men next door, and somebody's dog tied
 * up by the playground. This file is the only one that knows where things
 * are here.
 */

const WEST = -10;
const EAST = 10;
/** The face of the house, the kerb on its side of the road, the kerb on the other, the playground's railings and its far hedge. */
const HOUSE = -7;
const KERB = -2;
const FAR_KERB = 2.5;
const PARK = 3.5;
const NORTH = 9;
/** The drive, and the garage at the top of it. */
const DRIVE = [3.2, 7.2] as const;
const GARAGE_BACK = -11.6;
/** The playground, and the gap in its railings. */
const PARK_X = [-8, 4] as const;
const PARK_GATE = [-2.9, -1.3] as const;
/** How high the van's floor is, and where its tail lift is when it is down. */
const VAN_FLOOR = 1.45;
const LIFT_DOWN = 0.06;
/** The packing case on the pavement the men's lunch is on. */
const LUNCH = [-0.9, -2.55] as const;

export function buildStreet(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };

  // ---- the ground ---------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  outdoors.beyond(b, [WEST, GARAGE_BACK], [EAST, NORTH]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [WEST, HOUSE], [-1.0, -3]);
  outdoors.ground(b, "flags", OUTDOORS.paving, [-1.0, HOUSE], [0, -3]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [0, HOUSE], [DRIVE[0], -3]);
  outdoors.ground(b, "flags", 0xa9a39a, [DRIVE[0], HOUSE], [DRIVE[1], -3]);
  outdoors.ground(b, "flags", 0x9c9a96, [DRIVE[0], GARAGE_BACK], [DRIVE[1], HOUSE]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [DRIVE[1], HOUSE], [EAST, -3]);
  outdoors.ground(b, "flags", OUTDOORS.pavement, [WEST, -3], [EAST, KERB]);
  outdoors.ground(b, "asphalt", 0x6d6e72, [WEST, KERB], [EAST, FAR_KERB]);
  outdoors.ground(b, "flags", OUTDOORS.pavement, [WEST, FAR_KERB], [EAST, PARK]);
  outdoors.ground(b, "turf", 0x86a765, [PARK_X[0], PARK], [PARK_X[1], NORTH]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [WEST, PARK], [PARK_X[0], NORTH]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [PARK_X[1], PARK], [EAST, NORTH]);
  // A dashed line down the middle of the road, and the kerbstones either side of it.
  for (let x = WEST + 0.8; x < EAST; x += 2.4) b.box("matte", 0xe9e4d6, [x, 0.001, 0.25], [1.2, 0.002, 0.1], { collide: false, shadow: false });
  for (const z of [KERB, FAR_KERB]) outdoors.kerb(b, "x", z, WEST, EAST);
  // A drain in each gutter, and the lid of whatever is under the middle of the road.
  for (const [x, z] of [[-7.4, KERB + 0.24], [6.2, FAR_KERB - 0.24]] as const) {
    b.box("metal", 0x4a4c50, [x, 0.001, z], [0.42, 0.004, 0.3], { collide: false, shadow: false });
    for (let slot = 0; slot < 6; slot += 1) b.box("matte", 0x111214, [x - 0.16 + slot * 0.064, 0.0036, z], [0.026, 0.002, 0.24], { collide: false, shadow: false });
  }
  b.cylinder("metal", 0x55585c, [3.1, 0.001, 0.9], 0.3, 0.004, { collide: false, shadow: false, segments: 28 });

  // ---- the front of the house -----------------------------------------------------------------
  outdoors.facade(b, "x", HOUSE, WEST - 0.4, DRIVE[0], { face: 1, windows: [[-8.2, -6.8], [-4.4, -3.0]], doors: [-0.5], boxes: true });
  // The mat, and what was left on it.
  b.box("fabric", 0x8a6f52, [-0.5, 0.008, HOUSE + 0.75], [0.7, 0.016, 0.45], { collide: false, shadow: false });
  put("slipper", -0.3, 0.092, HOUSE + 0.22, 0.3, { tag: "slipper" });
  put("slipper", -0.68, 0.092, HOUSE + 0.2, -0.4, { tag: "slipper" });

  // The garage: three walls, a roof, and the door rolled up out of the way.
  const garageMid = (DRIVE[0] + DRIVE[1]) / 2;
  const garageDeep = HOUSE - GARAGE_BACK;
  b.box("stucco", OUTDOORS.render, [DRIVE[0] + 0.07, 1.3, (HOUSE + GARAGE_BACK) / 2], [0.14, 2.6, garageDeep], { grain: "z" });
  b.box("stucco", OUTDOORS.render, [DRIVE[1] - 0.07, 1.3, (HOUSE + GARAGE_BACK) / 2], [0.14, 2.6, garageDeep], { grain: "z" });
  b.box("stucco", OUTDOORS.render, [garageMid, 1.3, GARAGE_BACK + 0.07], [DRIVE[1] - DRIVE[0], 2.6, 0.14], { grain: "x" });
  b.box("stucco", OUTDOORS.render, [garageMid, 2.66, (HOUSE + GARAGE_BACK) / 2], [DRIVE[1] - DRIVE[0] + 0.3, 0.12, garageDeep + 0.3], { collide: "obstacle" });
  b.box("metal", 0xdcdad2, [garageMid, 2.42, HOUSE - 0.05], [DRIVE[1] - DRIVE[0] - 0.28, 0.36, 0.08], { collide: "obstacle" });
  lamps.push({ position: new THREE.Vector3(garageMid, 2.3, GARAGE_BACK + 2.0), colour: 0xffe9c4, intensity: 3.2, distance: 6.5 });
  b.box("glow", 0xfff0cc, [garageMid, 2.58, GARAGE_BACK + 2.0], [0.9, 0.03, 0.12], { collide: false, shadow: false });
  // The workbench across the back of it, and everything that has been put down on that and not put away.
  outdoors.pottingBench(b, 5.0, GARAGE_BACK + 0.5, 0, 2.6, 0.9, 0.62);
  const bench = 0.9;
  const benchZ = GARAGE_BACK + 0.5;
  put("tin", 4.6, bench + 0.057, benchZ - 0.02, 0, { tag: "shelf", tint: 0xf3efe7 });
  put("tin", 4.84, bench + 0.057, benchZ + 0.1, 0, { tag: "shelf", tint: 0x4f7b83 });
  put("tin", 4.72, bench + 0.057, benchZ - 0.14, 0, { tag: "shelf" });
  put("glass", 5.2, bench + 0.059, benchZ + 0.08, 0, { tag: "shelf" });
  put("glass", 5.42, bench + 0.059, benchZ - 0.06, 0, { tag: "shelf" });
  put("pencilCup", 5.72, bench + 0.053, benchZ - 0.1, 0, { tag: "shelf" });
  put("mug", 5.95, bench + 0.049, benchZ + 0.12, 1.2, { tag: "shelf", tint: 0xf3efe7 });
  put("bottle", 6.15, bench + 0.134, benchZ - 0.1, 0, { tag: "shelf" });
  put("box", 6.6, 0.152, GARAGE_BACK + 1.0, 0.3);
  put("box", 3.75, 0.152, GARAGE_BACK + 2.4, 1.1);
  put("paperBall", 4.6, 0.032, GARAGE_BACK + 1.3, 0);
  // The bins, round the side where nobody has to look at them.
  put("bin", 2.75, 0.212, HOUSE + 0.45, 0, { tag: "bin", tint: 0x5f7f6a });
  put("bin", 2.3, 0.212, HOUSE + 0.5, 0, { tag: "bin" });

  // The car on the drive, nose to the road.
  outdoors.car(b, garageMid, -4.9, 0);

  // The front wall, with the way in through it; a hedge to keep the neighbours out; and a tree.
  b.at(0, 0, 0, 0);
  const WALL = [-9.7, -1.3] as const;
  const wallTop = outdoors.lowWall(b, (WALL[0] + WALL[1]) / 2, -3.2, 0, WALL[1] - WALL[0] - 0.04, 0.6, 0.4);
  outdoors.lowWall(b, 1.75, -3.2, 0, 2.7, 0.6, 0.4);
  b.at(0, 0, 0, 0);
  outdoors.hedge(b, "z", DRIVE[1] + 0.3, HOUSE, -3, 1.5, 0.5);
  outdoors.hedge(b, "x", -3.2, DRIVE[1] + 0.3, EAST, 1.5, 0.5);
  const tree = outdoors.tree(b, -5.6, -5.2, 2.3, 0.15);
  put("flowerpot", 1.2, wallTop + 0.061, -3.2, 0.5);
  put("flowerpot", 2.3, wallTop + 0.061, -3.2, 2.1, { tint: 0xb4613f });
  put("yarn", -7.6, 0.057, -5.2, 0, { tint: 0x4f7b83 });
  outdoors.lampPost(b, 0.9, -2.35);
  outdoors.lampPost(b, -6.5, 2.9);

  // ---- the removal van ------------------------------------------------------------------------
  // A big one, its floor higher than a cat can jump: the way in is the tail lift, which the men work up and down as
  // they load (the scene does that), or a lift it was already on when it went up.
  const vanAt = [-5.6, -0.75] as const;
  const vanFloor = outdoors.van(b, vanAt[0], vanAt[1], { floor: VAN_FLOOR, lift: false });
  const liftAt = new THREE.Vector3(vanAt[0] + 2.25 + 0.55, 0, vanAt[1]);
  const lift = new Mover(physics, visual, liftAt.clone().setY(LIFT_DOWN), 0, (m) => {
    m.box("metal", 0x8e9499, [0, -0.03, 0], [1.1, 0.06, 2.0], { collide: false });
    m.box("metal", 0x6f757a, [0.53, 0.02, 0], [0.04, 0.04, 2.0], { collide: false });
    m.solid([0, -0.03, 0], [1.1, 0.06, 2.0]);
  });
  // The men's lunch: one of them on a packing case on the pavement, and the other case for a table.
  b.at(0, 0, 0, 0);
  b.box("boards", 0xc9a06f, [LUNCH[0] - 0.5, 0.21, LUNCH[1]], [0.5, 0.42, 0.45], { round: 0.01 });
  b.box("boards", 0xd8b889, [LUNCH[0], 0.2, LUNCH[1]], [0.4, 0.4, 0.4], { round: 0.01 });
  b.at(LUNCH[0], 0.4, LUNCH[1], 0.3);
  b.box("plastic", 0x3f78a8, [0, 0.04, 0], [0.24, 0.08, 0.17], { round: 0.015 });
  put("sandwich", LUNCH[0], 0.4 + 0.08 + 0.024, LUNCH[1], 0.3, { tag: "sandwich" });
  put("bottle", LUNCH[0] + 0.12, 0.4 + 0.134, LUNCH[1] - 0.12, 0);
  put("box", vanAt[0] + 0.9, vanFloor + 0.152, vanAt[1] - 0.6, 0.2);
  put("cushion", vanAt[0] - 0.5, vanFloor + 0.22, vanAt[1] + 0.3, 0.3, { tint: 0xd8a23f });
  put("lamp", vanAt[0] + 1.5, vanFloor + 0.014, vanAt[1] + 0.7, 0, { tag: "vanLamp", tint: 0xdfb3a6 });

  // ---- the playground ---------------------------------------------------------------------------
  b.at(0, 0, 0, 0);
  outdoors.railing(b, "x", PARK, PARK_X[0], PARK_GATE[0]);
  outdoors.railing(b, "x", PARK, PARK_GATE[1], PARK_X[1]);
  outdoors.hedge(b, "z", PARK_X[0] - 0.25, PARK, NORTH, 1.4, 0.5);
  outdoors.hedge(b, "z", PARK_X[1] + 0.25, PARK, NORTH, 1.4, 0.5);
  outdoors.hedge(b, "x", NORTH - 0.25, PARK_X[0], PARK_X[1], 1.4, 0.5);
  const slideTop = outdoors.slide(b, -5.4, 6.6, 0);
  outdoors.swings(b, 2.2, 5.2, 0);
  outdoors.sandpit(b, 0.4, 7.2);
  outdoors.parkBench(b, -1.9, 8.05, Math.PI);
  b.at(0, 0, 0, 0);
  outdoors.tree(b, 3.3, 8.1, 2.4, 0.16);
  // The one ball, inside the gap in the railings, and somebody's dog tied up there with it.
  put("ball", -2.2, 0.091, 5.0, 0, { tag: "ball" });

  // ---- the edge of the world ------------------------------------------------------------------
  outdoors.fence(b, "z", WEST, HOUSE, -3);
  outdoors.edge(b, "z", WEST - 0.15, HOUSE, NORTH);
  outdoors.edge(b, "z", EAST + 0.15, HOUSE, NORTH);
  outdoors.edge(b, "x", NORTH + 0.15, WEST, EAST);
  outdoors.edge(b, "x", PARK, WEST, PARK_X[0]);
  outdoors.edge(b, "x", PARK, PARK_X[1], EAST);
  // The houses across the way and along the road: a long way off, and only to look at.
  for (const [x, z, w, tint] of [[-17, -8, 6, OUTDOORS.render], [14, -9, 7, OUTDOORS.brickDark], [-15, 13, 8, OUTDOORS.brick], [9, 14, 7, OUTDOORS.render]] as const) {
    outdoors.farHouse(b, x, z, w, 5.2, 5, tint, { kind: tint === OUTDOORS.render ? "stucco" : "brick" });
  }

  const group = b.finish();
  group.add(lift.group);
  physics.refresh();

  const zones = {
    wallTop: zone(WALL[0] - 0.1, wallTop - 0.1, -3.5, WALL[1] + 0.1, wallTop + 0.9, -2.9),
    wallWest: zone(WALL[0] - 0.1, wallTop - 0.1, -3.5, WALL[0] + 0.9, wallTop + 0.9, -2.9),
    wallEast: zone(WALL[1] - 0.9, wallTop - 0.1, -3.5, WALL[1] + 0.1, wallTop + 0.9, -2.9),
    carRoof: zone(garageMid - 0.8, 1.35, -6.1, garageMid + 0.8, 2.3, -4.0),
    slideTop: zone(-5.95, slideTop - 0.05, 6.1, -4.85, slideTop + 1, 7.1),
    sandpit: zone(-0.8, -0.05, 6.0, 1.6, 0.6, 8.4),
    parkBench: zone(-2.8, 0, 7.75, -1.0, 1.1, 8.4),
    van: zone(vanAt[0] - 2.2, vanFloor - 0.05, vanAt[1] - 1.05, vanAt[0] + 2.25, vanFloor + 1.6, vanAt[1] + 1.05),
    lunch: zone(LUNCH[0] - 0.8, -0.1, LUNCH[1] - 0.5, LUNCH[0] + 0.4, 1, LUNCH[1] + 0.4),
    playground: zone(PARK_X[0], -0.1, PARK, PARK_X[1], 3, NORTH),
  };
  const posts: Record<string, readonly Post[]> = {
    // On the packing case, facing the road, his lunch at his elbow.
    eater: [{ position: new THREE.Vector3(LUNCH[0] - 0.5, 0, LUNCH[1] - 0.28), yaw: 0, seat: 0.42 }],
    // By the lift's buttons, at the pavement side of it.
    loader: [{ position: new THREE.Vector3(liftAt.x + 0.15, 0, vanAt[1] - 1.35), yaw: -Math.PI / 2 }],
  };
  const spots = {
    lift: liftAt,
    // The way over to the bins from the packing case: through the gap in the front wall.
    gapPavement: new THREE.Vector3(-0.45, 0, -2.65),
    gapGarden: new THREE.Vector3(-0.45, 0, -4.0),
    bins: new THREE.Vector3(2.1, 0, -5.9),
    // The dog: tied to the railings by the gap into the playground, with rope enough to cover all of it.
    dogAnchor: new THREE.Vector3((PARK_GATE[0] + PARK_GATE[1]) / 2, 0, PARK + 0.15),
    dogBed: new THREE.Vector3((PARK_GATE[0] + PARK_GATE[1]) / 2 + 0.5, 0, PARK + 0.9),
  };

  return {
    group,
    props,
    zones,
    posts,
    spots,
    movers: { lift },
    home: null,
    lamps,
    // Just through the side gate, at the corner of the house.
    catStart: { position: new THREE.Vector3(-9.2, 0.02, -6.0), yaw: 0.9 },
    // Later in the day than it was in the garden: the sun has come round to the front.
    sun: new THREE.Vector3(-0.5, -0.52, -0.69).normalize(),
    sunWindows: [],
    openAir: true,
    bounds: zone(WEST, 0, GARAGE_BACK, EAST, 5.6, NORTH),
    scratchPosts: [tree],
    bowl: null,
    flyHaunt: new THREE.Vector3(0, 1.4, 6),
    rugs: [],
    rugThickness: 0.012,
  };
}
