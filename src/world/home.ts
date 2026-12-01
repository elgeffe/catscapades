import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { buildLevel, zone, type Level } from "./level";
import { Mover } from "./mover";

/**
 * The finale: the house again, the evening the cat comes home.
 *
 * It is the house of chapter 1 as it was (`buildLevel`), with three things
 * that were not there before: the robot vacuum, bought for the company;
 * the bag of cat food on top of the fridge; and, on the floor by the front
 * of the sitting room where the ranger put it down, whatever the cat
 * carried down the mountain. All four of the things it might have carried
 * are laid out here, and the scene puts away the three it did not.
 *
 * The person is on the sofa, asleep, more or less: that is the scene's.
 * So is everything that is "poised", and the chain that runs through the
 * house from the mug on the coffee table to the cat's bowl.
 *
 * Nobody else is here, and nothing about the place is new: it is all
 * something the player has knocked over once already.
 */

/** Where the robot vacuum goes round, on the floor of the sitting room, the dining end and back. */
const ROUND: readonly (readonly [number, number])[] = [
  [-1.4, 0.4],
  [0.9, 0.6],
  [1.4, -1.6],
  [-0.4, -1.9],
  [-1.6, -0.6],
];

export function buildHome(physics: Physics, visual = true): Level {
  const house = buildLevel(physics, visual);
  const props = [...house.props];
  const at = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
  // The four things that might have come down the mountain, where the ranger put them down.
  const KEEP = at(0.4, 0.9);
  props.push({ kind: "pineCone", position: at(KEEP.x, KEEP.z, 0.04), yaw: 0.4, tag: "keepsake" });
  props.push({ kind: "feather", position: at(KEEP.x + 0.2, KEEP.z, 0.02), yaw: 1.2, tag: "keepsake" });
  props.push({ kind: "glove", position: at(KEEP.x - 0.2, KEEP.z, 0.02), yaw: -0.5, tag: "keepsake" });
  props.push({ kind: "ribbon", position: at(KEEP.x, KEEP.z + 0.2, 0.02), yaw: 0.6, tag: "keepsake" });
  // The cat food, on top of the fridge where it has always been, and the cat's blanket in its bed.
  props.push({ kind: "cerealBox", position: at(0.9, 3.95, 1.86), yaw: 0.2, tag: "food", tint: 0x8a5a9a });
  props.push({ kind: "cushion", position: at(-0.55, -2.7, 0.14), yaw: 0, tag: "blanket", tint: 0x8fa58a });

  const movers: Record<string, Mover> = {};
  const [startX, startZ] = ROUND[0] as readonly [number, number];
  movers.vacuum = new Mover(physics, visual, at(startX, startZ), 0, (m) => {
    // A round grey robot with a light on top. Nothing solid: what it bumps, the scene bumps.
    m.cylinder("plastic", 0x3a3d42, [0, 0.04, 0], 0.17, 0.08, { collide: false, segments: 24 });
    m.cylinder("plastic", 0x5a5e64, [0, 0.083, 0], 0.15, 0.006, { collide: false, segments: 24, shadow: false });
    m.cylinder("glow", 0x5ad97a, [0, 0.088, 0.09], 0.016, 0.004, { collide: false, segments: 10, shadow: false });
  });
  house.group.add(movers.vacuum.group);
  physics.refresh();

  const zones = {
    ...house.zones,
    // The tops of the things in the chain, where what is poised is poised.
    windowSeat: zone(-2.9, 0.38, -3.6, -1.6, 0.8, -3.1),
    sideTable: zone(-3.85, 0.45, -0.6, -3.25, 0.9, 0.05),
    bookcaseTop: zone(1.1, 1.6, -3.6, 2.3, 2.3, -3.0),
    // In the cat's bed, for what is to be the last thing in the last picture.
    bed: zone(-0.9, -0.05, -3.05, -0.2, 0.5, -2.35),
  };

  return {
    ...house,
    props,
    zones,
    // The person is the scene's, asleep on the sofa: nobody here is the house's own person.
    home: null,
    movers,
    spots: {
      keepsake: KEEP,
      sofa: at(-2.86, -1.2),
      sofaSide: at(-2.6, -0.4),
      kitchen: at(-0.1, 3.3),
      middle: at(-0.4, 0.2),
      food: at(0.9, 3.95, 1.86),
      bowl: (house.bowl ?? at(2.14, 3.32, 0.12)).clone(),
      // Where the evening sun comes in, low through the south windows, for the blanket to end up in.
      sun: at(-1.4, -2.95),
      treeTop: at(0.88, -3.16, 1.16),
      ...Object.fromEntries(ROUND.map(([x, z], index) => [`round${index}`, at(x, z)])),
    },
    // The cat is put down by the front of the sitting room, where the ranger let it go.
    catStart: { position: new THREE.Vector3(0.9, 0.05, 0.4), yaw: -2.4 },
  };
}

export const VACUUM_ROUND = ROUND.length;
