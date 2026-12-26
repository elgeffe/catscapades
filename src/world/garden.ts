import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";
import * as furniture from "./furniture";
import { COLOURS } from "./furniture";
import { NOWHERE, zone, type Home, type LampSpec, type Level, type PropPlacement } from "./level";
import * as outdoors from "./outdoors";
import { OUTDOORS } from "./outdoors";
import type { PropKind } from "./prop-catalogue";

/**
 * The back garden: a patio along the back of the house, a lawn with an apple
 * tree in it, a shed in one corner, a flower bed down one side and the
 * washing out. The person has brought their work outside, on the grounds
 * that there is less out here to knock over.
 *
 * North (+z) is the house. This file is the only one that knows where things
 * are here.
 */

const WEST = -7;
const EAST = 7;
const SOUTH = -6;
const NORTH = 6;
/** Where the paving stops and the grass starts. */
const PATIO = 3;
/** The top of the board along the west fence, and where it starts: the whole length of it, behind the shed and on to the house. */
const RAIL = 1.84;
const RAIL_FROM = SOUTH;
/** Where the wheelie bin stands in the passage, across. */
const PASSAGE_BIN = WEST - 1.2;
/** Where the middle of the board is across. */
const RAIL_X = WEST + 0.06;
const HALF = Math.PI / 2;

export function buildGarden(physics: Physics, visual = true): Level {
  const b = new Builder(physics, visual);
  const props: PropPlacement[] = [];
  const lamps: LampSpec[] = [];
  const put = (kind: PropKind, x: number, y: number, z: number, yaw = 0, extra: { tag?: string; tint?: number; pitch?: number } = {}): void => {
    props.push({ kind, position: new THREE.Vector3(x, y, z), yaw, ...extra });
  };

  // ---- the ground, and what is round it -----------------------------------------------------
  b.at(0, 0, 0, 0);
  outdoors.beyond(b, [WEST, SOUTH], [EAST, NORTH]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [WEST, SOUTH], [EAST, PATIO]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [WEST, PATIO], [-4.5, NORTH]);
  outdoors.ground(b, "turf", OUTDOORS.grass, [4.5, PATIO], [EAST, NORTH]);
  outdoors.ground(b, "flags", OUTDOORS.paving, [-4.5, PATIO], [4.5, NORTH]);

  // The back of the house, with the door the cat came out of.
  outdoors.facade(b, "x", NORTH, WEST - 0.4, EAST + 0.4, { face: -1, windows: [[-3.3, -1.9], [1.7, 3.1]], doors: [0], boxes: true });

  // Fences on the other three sides. The side gate, by the house, is shut and bolted on the far side.
  const GATE = [4.25, 5.05] as const;
  outdoors.fence(b, "z", WEST, SOUTH, GATE[0]);
  outdoors.fence(b, "z", WEST, GATE[1], NORTH);
  outdoors.fence(b, "z", EAST, SOUTH, NORTH);
  outdoors.fence(b, "x", SOUTH, WEST, EAST);
  outdoors.edge(b, "z", WEST - 0.15, SOUTH, GATE[0]);
  outdoors.edge(b, "z", WEST - 0.15, GATE[1], NORTH);
  outdoors.edge(b, "z", EAST + 0.15, SOUTH, NORTH);
  outdoors.edge(b, "x", SOUTH - 0.15, WEST, EAST);
  // The gate itself, shut, as tall as the fence, and the first yard of the path down the side of the house.
  b.box("boards", OUTDOORS.fenceDark, [WEST, 0.9, (GATE[0] + GATE[1]) / 2], [0.05, 1.8, GATE[1] - GATE[0]], { collide: "obstacle", grain: "y" });
  b.box("metal", COLOURS.charcoal, [WEST + 0.035, 1.05, GATE[1] - 0.12], [0.02, 0.05, 0.12], { collide: false });
  // A flat cap along the top of the gate, wider than the board: room for a cat to turn round on and face the drop.
  b.box("wood", OUTDOORS.fenceDark, [WEST - 0.02, RAIL - 0.02, (GATE[0] + GATE[1]) / 2], [0.56, 0.04, GATE[1] - GATE[0] + 0.1], { grain: "x" });
  // The way over it is the way next door's cat goes: off the shed roof onto the west fence, and along the board
  // somebody nailed along the top of it, as far as the gate. The board is just wide enough for a cat, and stands a
  // little proud of the fence on the garden side: behind the fence is the edge of the world (`outdoors.edge`).
  b.box("wood", OUTDOORS.fenceDark, [RAIL_X, RAIL - 0.02, (RAIL_FROM + NORTH) / 2], [0.16, 0.04, NORTH - RAIL_FROM], { grain: "z" });
  outdoors.ground(b, "flags", OUTDOORS.pavement, [WEST - 1.5, GATE[0]], [WEST, GATE[1]]);
  // The wheelie bin that lives in the passage: the step back up onto the gate, for a cat that got down there too soon.
  b.at(PASSAGE_BIN, 0, (GATE[0] + GATE[1]) / 2, 0);
  b.box("plastic", 0x3d4a40, [0, 0.5, 0], [0.56, 1.0, 0.58], { round: 0.03 });
  b.box("plastic", 0x334038, [0, 1.02, 0], [0.6, 0.04, 0.62], { round: 0.015 });
  b.at(0, 0, 0, 0);
  outdoors.edge(b, "x", GATE[0] - 0.15, WEST - 1.5, WEST - 0.1);
  outdoors.edge(b, "x", GATE[1] + 0.15, WEST - 1.5, WEST - 0.1);
  outdoors.edge(b, "z", WEST - 1.6, GATE[0], GATE[1]);

  // ---- the patio --------------------------------------------------------------------------------
  // Where they are working today: the garden table, a kitchen chair, and the laptop, which is warm.
  furniture.diningTable(b, -2.0, 4.2, 0);
  furniture.chair(b, -2.0, 4.96, Math.PI);
  b.at(-2.0, 0.75, 4.31, 0);
  b.box("metal", 0xb8bec4, [0, 0.008, 0], [0.33, 0.016, 0.23], { round: 0.006 });
  b.box("plastic", COLOURS.black, [0, 0.0165, -0.01], [0.29, 0.002, 0.13], { collide: false, shadow: false });
  b.box("metal", 0xb8bec4, [0, 0.12, -0.135], [0.33, 0.22, 0.012], { round: 0.005, collide: "obstacle" });
  b.box("glow", 0x9fc3e8, [0, 0.122, -0.1285], [0.3, 0.19, 0.002], { collide: false, shadow: false });
  put("mug", -1.42, 0.797, 4.38, 2.4, { tag: "deskMug" });
  put("phone", -2.5, 0.756, 4.4, 0.3);
  put("book", -2.5, 0.768, 4.05, 0.2, { tint: 0x7a4a6b });
  put("glass", -1.5, 0.81, 4.02, 0);

  // Somewhere to sit when the work has been given up on, and something to put a drink down on.
  furniture.sofa(b, 3.4, 5.4, Math.PI);
  put("cushion", 2.85, 0.52, 5.35, 0.3, { tint: 0xd8a23f });
  furniture.coffeeTable(b, 3.4, 3.9, 0);
  put("glass", 3.1, 0.46, 3.85, 0);
  put("magazine", 3.6, 0.41, 3.95, 0.3);
  outdoors.coolBox(b, 1.0, 5.5, 0);
  const bowlPlace = furniture.bowls(b, -0.95, 5.55, Math.PI);
  put("slipper", 0.55, 0.032, 5.3, 0.4, { tag: "slipper" });
  put("slipper", 0.72, 0.032, 5.15, -0.3, { tag: "slipper" });

  // A low wall along the edge of the paving, with pots along the top of it. Nothing was ever going to happen to those.
  const wallTop = outdoors.lowWall(b, 2.5, 2.82, 0, 3.4);
  for (const [index, x] of [1.2, 2.05, 2.95, 3.8].entries()) {
    put("flowerpot", x, wallTop + 0.061, 2.82, index * 1.3, { tag: "wallPot", tint: index % 2 === 0 ? 0xc0704a : 0xb4613f });
  }

  // The barbecue, off the end of the paving, and the table the food waits on.
  outdoors.barbecue(b, 5.85, 4.75);
  outdoors.gardenTable(b, 5.7, 3.7, 0, 1.5, 0.6, 0.82);
  put("plate", 5.9, 0.833, 3.7, 0);
  put("sausage", 5.87, 0.862, 3.69, 0.5, { tag: "sausage" });
  put("sausage", 5.94, 0.862, 3.72, 0.8, { tag: "sausage" });
  put("sausage", 5.99, 0.862, 3.66, -0.4, { tag: "sausage" });
  put("bottle", 6.32, 0.952, 3.6, 0);
  put("tin", 6.25, 0.877, 3.86, 0, { tint: 0x4f7b83 });

  // ---- the lawn ---------------------------------------------------------------------------------
  const appleTree = outdoors.tree(b, -2.5, -1.5);
  put("yarn", -1.4, 0.057, 2.2, 0, { tint: 0xd9573f });
  put("toyMouse", 0.9, 0.02, 1.9, 2.1, { tag: "toyMouse" });

  // The washing: a line of it, the basket it came out in, and a sock or two that did not make it.
  outdoors.washingLine(b, 3.0, -0.5, 0, 3.0);
  outdoors.washingBasket(b, 3.95, 0.25);
  put("sock", 1.75, 0.018, -0.8, 0.7, { tag: "sock" });
  put("sock", 4.6, 0.018, 0.15, 2.3, { tag: "sock", tint: 0x4f7b83 });

  // The flower bed down the east side, and who lives in it.
  outdoors.flowerBed(b, [5.6, -4.6], [EAST - 0.06, 1.6]);
  outdoors.stump(b, 6.15, -1.5, 0.3);
  put("gnome", 6.15, 0.431, -1.5, -HALF, { tag: "gnome" });
  put("wateringCan", 5.2, 0.111, -3.2, 0.6, { tag: "wateringCan" });

  // The shed in the corner, the bench against the side of it, and the way up that makes.
  const roof = outdoors.shed(b, -5.3, -4.6, HALF);
  outdoors.pottingBench(b, -5.3, -3.1, 0);
  outdoors.waterButt(b, -3.75, -5.1);
  put("flowerpot", -5.85, 0.961, -3.12, 0.4);
  put("flowerpot", -5.6, 0.961, -3.2, 1.9, { tint: 0xb4613f });
  put("book", -4.85, 0.918, -3.1, 0.3, { tint: 0x4c6b4f });
  put("box", -6.3, 0.152, -2.6, 0.3);

  const group = b.finish();
  physics.refresh();

  const zones = {
    shedRoof: zone(-6.7, roof - 0.1, -5.9, -4.1, roof + 1.2, -3.3),
    flowerBed: zone(5.5, -0.1, -4.7, EAST, 0.7, 1.7),
    basket: zone(3.55, 0.15, -0.05, 4.35, 1.0, 0.55),
    appleTree: zone(-2.7, 0, -1.7, -2.3, 1.3, -1.3),
    // Through it, and a pace beyond.
    gate: zone(WEST - 1.6, -0.1, GATE[0], WEST - 0.5, 1.3, GATE[1]),
    // On the board along the top of the west fence.
    rail: zone(RAIL_X - 0.12, RAIL - 0.1, RAIL_FROM, RAIL_X + 0.12, RAIL + 0.6, NORTH),
    laptop: zone(-2.25, 0.7, 4.1, -1.75, 1.2, 4.5),
    desk: zone(-2.78, 0.7, 3.75, -1.22, 1.3, 4.65),
    kitchenTops: zone(4.95, 0.75, 3.38, 6.45, 1.4, 4.02),
    diningTable: NOWHERE,
    sofa: zone(2.4, 0.3, 4.9, 4.4, 1.2, 5.9),
  };
  const home: Home = {
    zones,
    bowl: bowlPlace.food,
    stations: {
      desk: {
        position: new THREE.Vector3(-2.0, 0, 4.72),
        yaw: Math.PI,
        pose: "sit",
        seat: 0.48,
        node: "table",
        entry: new THREE.Vector3(-2.6, 0, 5.0),
        focus: new THREE.Vector3(-2.0, 0.782, 4.37),
      },
      // Turning the sausages.
      coffee: { position: new THREE.Vector3(5.7, 0, 3.07), yaw: 0, pose: "stand", node: "barbecue", focus: new THREE.Vector3(5.85, 0.95, 3.7) },
      fridge: { position: new THREE.Vector3(1.0, 0, 4.92), yaw: 0, pose: "stand", node: "door", focus: new THREE.Vector3(1.0, 0.45, 5.45) },
      bowl: { position: new THREE.Vector3(-0.95, 0, 5.12), yaw: 0, pose: "crouch", node: "door", focus: new THREE.Vector3(bowlPlace.food.x, 0.12, bowlPlace.food.z) },
      sofa: {
        position: new THREE.Vector3(3.8, 0, 4.79),
        yaw: Math.PI,
        pose: "sit",
        seat: 0.45,
        depth: 0.5,
        recline: 0.14,
        legs: 0.5,
        lap: true,
        node: "seat",
        entry: new THREE.Vector3(3.8, 0, 4.6),
      },
      // The seed catalogue lives on the potting bench.
      bookcase: { position: new THREE.Vector3(-5.3, 0, -2.35), yaw: Math.PI, pose: "stand", node: "shed", focus: new THREE.Vector3(-5.3, 1.05, -3.05) },
      // Hands behind their back, looking at what has come up.
      window: { position: new THREE.Vector3(4.7, 0, -2.0), yaw: HALF, pose: "stand", node: "bed" },
      // Feeling whether the washing is dry.
      wardrobe: { position: new THREE.Vector3(2.9, 0, 0.3), yaw: Math.PI, pose: "stand", node: "line", focus: new THREE.Vector3(2.9, 1.5, -0.45) },
    },
    nav: {
      nodes: {
        table: [-3.25, 5.0],
        patioWest: [-3.35, 3.4],
        patio: [0, 3.55],
        door: [0.2, 4.45],
        seat: [2.0, 4.6],
        lawn: [0, 1.5],
        line: [2.9, 0.75],
        barbecue: [5.1, 2.3],
        bed: [4.7, -2.0],
        shed: [-5.3, -2.0],
      },
      edges: [
        ["table", "patioWest"],
        ["patioWest", "patio"],
        ["patio", "door"],
        ["door", "seat"],
        ["patio", "lawn"],
        ["patioWest", "lawn"],
        ["lawn", "line"],
        ["line", "barbecue"],
        ["line", "bed"],
        ["barbecue", "bed"],
        ["lawn", "shed"],
        ["patioWest", "shed"],
      ],
    },
    // The middle of the lawn; over by the gate; and down by the shed.
    setDowns: [new THREE.Vector3(0, 0, 0.6), new THREE.Vector3(-5.2, 0, 1.6), new THREE.Vector3(-0.5, 0, -3.6)],
    // It is all one room out here.
    room: () => 0,
    lines: {
      counter: ["Not the sausages!", "Off. That's dinner.", "Down. Now."],
      sofa: ["Not the cushions!", "Claws off!", "There is a whole tree for that."],
    },
  };

  return {
    group,
    props,
    zones,
    home,
    lamps,
    catStart: { position: new THREE.Vector3(-0.2, 0.02, 5.05), yaw: Math.PI },
    spots: {
      // Next door's cat, sat on the board halfway along, facing the shed end, where anybody coming would come from.
      neighbour: new THREE.Vector3(RAIL_X, RAIL, 0.4),
      // Where it goes when it has been seen off: on along the board, past the gate, to the end by the house.
      neighbourOff: new THREE.Vector3(RAIL_X, RAIL, NORTH - 0.35),
    },
    sun: new THREE.Vector3(0.42, -0.6, 0.68).normalize(),
    sunWindows: [],
    openAir: true,
    bounds: zone(WEST - 1.6, 0, SOUTH, EAST, 5.6, NORTH),
    scratchPosts: [appleTree],
    bowl: bowlPlace.food,
    // The middle of the lawn, where the bird comes down, and the places it goes up to when it has seen something.
    flyHaunt: new THREE.Vector3(1.2, 0, -2.6),
    perches: [
      new THREE.Vector3(-1.5, 1.805, SOUTH),
      new THREE.Vector3(2.5, 1.805, SOUTH),
      new THREE.Vector3(5.5, 1.805, SOUTH),
      new THREE.Vector3(EAST, 1.805, -2.4),
      new THREE.Vector3(-5.3, roof + 0.005, -4.6),
    ],
    rugs: [],
    rugThickness: 0.012,
  };
}
