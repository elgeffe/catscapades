import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Simulation } from "../game/simulation";
import type { LegId } from "./anatomy";
import { createCommand, type CatCommand } from "./controller";

/**
 * A cat in a pair of hands, with nobody on the end of them: the test has it
 * by the ribs and takes it wherever it likes, so that what is seen is what
 * the cat does about being held and nothing a person did to be kind to it.
 * Somebody picking it up for real is played in `src/human/lift.test.ts`.
 */

const STEP = 1 / 60;
const LEGS: readonly LegId[] = ["FL", "FR", "HL", "HR"];
const UP = new THREE.Vector3(0, 1, 0);
/** Open floor in the middle of the main room. */
const FLOOR = new THREE.Vector3(0.6, 0, -0.6);
/** What a back will do, as shares of its length, and how far a cat will tip in the hands, radians: what `hang.ts` says, said again here so that it cannot change its mind quietly. */
const BACK = [0.72, 1.07] as const;
const TIP = [-0.6, 1.95] as const;

interface Held {
  readonly sim: Simulation;
  /** The middle of the space between the palms, and which way whoever they belong to is facing. */
  readonly at: THREE.Vector3;
  yaw: number;
  readonly turn: THREE.Quaternion;
  readonly meows: number[];
  readonly landings: number[];
}

/** A cat standing on the floor, with two hands closed on its ribs from behind. */
async function taken(yaw = 0.4): Promise<Held> {
  const sim = await Simulation.create({ human: false, fly: false });
  const meows: number[] = [];
  const landings: number[] = [];
  sim.listen({ meow: (loudness) => meows.push(loudness), landing: (impact) => landings.push(impact) });
  sim.teleport(FLOOR, yaw);
  const idle = createCommand();
  for (let index = 0; index < 30; index += 1) sim.step(STEP, idle);
  const at = new THREE.Vector3();
  sim.cat.ribs(at);
  const held: Held = { sim, at, yaw: sim.cat.heading, turn: new THREE.Quaternion().setFromAxisAngle(UP, sim.cat.heading), meows, landings };
  if (!sim.controller.pickUp(held.at, held.turn)) throw new Error("It was not there to be taken.");
  return held;
}

/** One step with the hands where they are now. */
function step(held: Held, command: CatCommand = createCommand()): void {
  held.turn.setFromAxisAngle(UP, held.yaw);
  held.sim.controller.holdAt(held.at, held.turn);
  held.sim.step(STEP, command);
}

/** Takes the hands that far, in that long. Calls `each` after every step. */
function move(held: Held, x: number, y: number, z: number, seconds: number, each?: () => void): void {
  const steps = Math.max(1, Math.round(seconds / STEP));
  for (let index = 0; index < steps; index += 1) {
    held.at.x += x / steps;
    held.at.y += y / steps;
    held.at.z += z / steps;
    step(held);
    each?.();
  }
}

function wait(held: Held, seconds: number, command?: CatCommand, each?: () => void): void {
  for (let t = 0; t < seconds; t += STEP) {
    step(held, command);
    each?.();
  }
}

/** Lets it get on by itself. Returns how long it was until `done`, or -1. */
function alone(sim: Simulation, seconds: number, done: () => boolean, command: CatCommand = createCommand()): number {
  const start = sim.time;
  while (sim.time - start < seconds) {
    sim.step(STEP, command);
    if (done()) return sim.time - start;
  }
  return -1;
}

const planted = (sim: Simulation, id: LegId): boolean => sim.cat.locomotion.feet[id].planted;

const ribs = new THREE.Vector3();
/** The middle of its rib cage, where it is taken hold of. */
function ribsOf(sim: Simulation): THREE.Vector3 {
  sim.cat.ribs(ribs);
  return ribs;
}

/** How long its back is, as a share of what it is at rest; and how far it is tipped in the hands, radians: 0 lying level in them, a quarter turn hanging straight down. */
function spine(held: Held): { length: number; tip: number } {
  const pose = held.sim.cat.rig.pose;
  const back = pose.chestPosition.clone().sub(pose.pelvisPosition);
  const length = back.length() / held.sim.cat.locomotion.restLength;
  const across = new THREE.Vector3(1, 0, 0).applyQuaternion(held.turn);
  back.addScaledVector(across, -back.dot(across)).normalize();
  const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(held.turn);
  return { length, tip: Math.atan2(back.y, back.dot(ahead)) };
}

/** Which way its chest points and which way its back faces, as how far up each of those is: 1 straight up, -1 straight down. */
function chest(sim: Simulation): { nose: number; back: number } {
  const turn = sim.cat.rig.pose.chestRotation;
  return { nose: new THREE.Vector3(0, 0, 1).applyQuaternion(turn).y, back: new THREE.Vector3(0, 1, 0).applyQuaternion(turn).y };
}

/** How far a paw goes in so long, measured from its chest: metres. */
function kicking(held: Held, id: LegId, seconds: number, command: CatCommand = createCommand()): number {
  const pose = held.sim.cat.rig.pose;
  const last = pose.legs[id].position.clone().sub(pose.chestPosition);
  const now = new THREE.Vector3();
  let travel = 0;
  wait(held, seconds, command, () => {
    now.copy(pose.legs[id].position).sub(pose.chestPosition);
    travel += now.distanceTo(last);
    last.copy(now);
  });
  return travel;
}

describe("a cat in somebody's hands", () => {
  it("comes up off the floor forepaws first, rears on its hind legs, leaves it toes last, and hangs", async () => {
    const held = await taken();
    const { sim } = held;
    const hang = sim.controller.hang;
    expect(sim.controller.held).toBe(true);
    // Not without saying something about it, and not at the top of its voice.
    expect(held.meows).toHaveLength(1);
    expect(held.meows[0]).toBeLessThan(1);
    const from = held.at.y;
    const left: Partial<Record<LegId, number>> = {};
    let reared = 0;
    let stretched = 0;
    move(held, 0, 0.72, 0, 1.2, () => {
      for (const id of LEGS) if (!planted(sim, id) && left[id] === undefined) left[id] = held.at.y - from;
      if (hang.standing) reared = Math.max(reared, chest(sim).nose);
      for (const id of LEGS) stretched = Math.max(stretched, sim.cat.rig.reachError[id]);
      const back = spine(held).length;
      expect(back).toBeGreaterThan(BACK[0] - 0.001);
      expect(back).toBeLessThan(BACK[1] + 0.001);
    });
    // The forepaws go as soon as the chest does; the hind paws stay down until the legs they are on have no more to give.
    expect(left.FL).toBeLessThan(0.1);
    expect(left.FR).toBeLessThan(0.1);
    expect(left.HL).toBeGreaterThan(0.15);
    expect(left.HR).toBeGreaterThan(0.15);
    expect(left.HL).toBeLessThan(0.35);
    // In between it is stood up on them, a good way to upright.
    expect(reared).toBeGreaterThan(0.6);
    // And no leg was pulled out longer than it is to keep a paw where it was.
    expect(stretched).toBeLessThan(0.03);

    wait(held, 1);
    // Nothing under it now: it hangs from the hands, hips straight down under its ribs, legs down under those, and it has stopped swinging.
    expect(hang.standing).toBe(false);
    for (const id of LEGS) expect(planted(sim, id)).toBe(false);
    const pose = sim.cat.rig.pose;
    expect((pose.chestPosition.y - pose.pelvisPosition.y) / sim.cat.locomotion.restLength).toBeGreaterThan(0.95);
    const root = new THREE.Vector3();
    for (const id of LEGS) expect(sim.cat.rig.legRoot(id, root).y - pose.legs[id].position.y, id).toBeGreaterThan(0.06);
    expect(sim.cat.locomotion.velocity.length()).toBeLessThan(0.05);
    // Its ribs are where the hands are: not a step behind them.
    expect(ribsOf(sim).distanceTo(held.at)).toBeLessThan(0.001);
    // Nobody else can have it meanwhile.
    expect(sim.controller.pickUp(held.at, held.turn)).toBe(false);
  });

  it("is only so long and tips only so far, however it is thrown about", async () => {
    const held = await taken();
    const { sim } = held;
    move(held, 0, 0.8, 0, 1);
    // Somebody with no idea how to hold a cat: across the room and back, up and down, and round and round.
    let seed = 12345;
    const random = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const to = held.at.clone();
    const way = new THREE.Vector3();
    const pose = sim.cat.rig.pose;
    const neck = sim.cat.locomotion.headRest.length();
    let spin = 0;
    let shortest = Infinity;
    let longest = 0;
    let down = Infinity;
    let over = -Infinity;
    for (let index = 0; index < 60 * 12; index += 1) {
      if (index % 20 === 0) {
        to.set(FLOOR.x + (random() - 0.5) * 1.2, 0.5 + random() * 1.1, FLOOR.z + (random() - 0.5) * 1.2);
        spin = (random() - 0.5) * 12;
      }
      const far = way.subVectors(to, held.at).length();
      if (far > 1e-6) held.at.addScaledVector(way, Math.min(1, (3 * STEP) / far));
      held.yaw += spin * STEP;
      step(held);
      const { length, tip } = spine(held);
      shortest = Math.min(shortest, length);
      longest = Math.max(longest, length);
      down = Math.min(down, tip);
      over = Math.max(over, tip);
      expect(ribsOf(sim).distanceTo(held.at)).toBeLessThan(0.001);
      expect(pose.headPosition.distanceTo(pose.chestPosition)).toBeLessThan(neck + 0.03);
      for (const id of LEGS) expect(sim.cat.rig.reachError[id]).toBeLessThan(0.03);
    }
    expect(sim.controller.held).toBe(true);
    // It was thrown about enough to find both ends of what its back will do, and both ends of how far it will tip.
    expect(shortest).toBeLessThan(0.8);
    expect(longest).toBeGreaterThan(1.05);
    expect(shortest).toBeGreaterThan(BACK[0] - 0.001);
    expect(longest).toBeLessThan(BACK[1] + 0.001);
    // Never stood on its head, and never laid on its back.
    expect(down).toBeGreaterThan(TIP[0] - 0.001);
    expect(over).toBeLessThan(TIP[1] + 0.001);
    expect(down).toBeLessThan(TIP[0] + 0.1);
    expect(over).toBeGreaterThan(TIP[1] - 0.1);
  });

  it("is put down hind paws first, sits back on them, and let go of there drops onto its forepaws and is a cat on a floor again", async () => {
    const held = await taken();
    const { sim } = held;
    const hang = sim.controller.hang;
    const facing = sim.cat.heading;
    move(held, 0, 0.7, 0, 1);
    move(held, 0.5, 0, 0.2, 1);
    wait(held, 0.6);
    // Down until its ribs are a hand's length off the floor, which is where somebody putting it down lets go.
    const order: LegId[] = [];
    const note = (): void => {
      for (const id of LEGS) if (planted(sim, id) && !order.includes(id)) order.push(id);
    };
    const drop = held.at.y - 0.31;
    move(held, 0, -drop, 0, drop / 0.6, note);
    wait(held, 0.3, undefined, note);
    expect(order.slice().sort()).toEqual(["HL", "HR"]);
    expect(hang.standing).toBe(true);
    // Stood on end between the hands, with its hips let down behind its heels: not hung from them with its toes on the floor.
    expect(chest(sim).nose).toBeGreaterThan(0.9);
    expect(spine(held).length).toBeLessThan(0.97);
    expect(sim.cat.rig.pose.pelvisPosition.y).toBeLessThan(sim.cat.locomotion.pelvisHeight - 0.02);

    sim.controller.putDown();
    expect(sim.controller.held).toBe(false);
    expect(sim.controller.busy).toBe(true);
    const down = alone(sim, 1, () => !sim.controller.busy);
    expect(down).toBeGreaterThan(0.1);
    expect(down).toBeLessThan(0.5);
    // Down onto its forepaws: a bump, not a crash.
    expect(held.landings).toHaveLength(1);
    expect(held.landings[0]).toBeLessThan(2.2);
    alone(sim, 0.5, () => false);
    for (const id of LEGS) {
      expect(planted(sim, id), id).toBe(true);
      expect(Math.abs(sim.cat.locomotion.feet[id].position.y), id).toBeLessThan(0.01);
    }
    // The right way up, level, facing the way it was held, and under where the hands were.
    expect(chest(sim).back).toBeGreaterThan(0.95);
    expect(Math.abs(chest(sim).nose)).toBeLessThan(0.2);
    expect(Math.abs(sim.cat.heading - facing)).toBeLessThan(0.2);
    const centre = sim.cat.centre(new THREE.Vector3());
    expect(Math.hypot(centre.x - held.at.x, centre.z - held.at.z)).toBeLessThan(0.25);
    // And it can walk away.
    const go = createCommand();
    go.moveZ = 1;
    alone(sim, 1, () => false, go);
    const now = sim.cat.centre(new THREE.Vector3());
    expect(Math.hypot(now.x - centre.x, now.z - centre.z)).toBeGreaterThan(0.5);
  });

  it("falls if it is let go of with nothing under it, and lands on its feet", async () => {
    const held = await taken();
    const { sim } = held;
    move(held, 0, 0.9, 0, 1.2);
    wait(held, 0.8);
    // Whoever had it was behind it.
    const holder = sim.controller.hang.holder;
    holder.x = held.at.x - Math.sin(held.yaw) * 0.3;
    holder.z = held.at.z - Math.cos(held.yaw) * 0.3;
    holder.radius = 0.2;
    sim.controller.putDown();
    // It is nobody's now, and not to be snatched out of the air either.
    expect(sim.controller.held).toBe(false);
    expect(sim.controller.pickUp(held.at, held.turn)).toBe(false);
    sim.step(STEP, createCommand());
    expect(sim.controller.jump.active).toBe(true);
    expect(sim.controller.pickUp(held.at, held.turn)).toBe(false);
    const landed = alone(sim, 1.5, () => held.landings.length > 0);
    // A metre takes a little under half a second to fall.
    expect(landed).toBeGreaterThan(0.3);
    expect(landed).toBeLessThan(0.6);
    expect(held.landings[0]).toBeGreaterThan(2.5);
    expect(alone(sim, 1.5, () => !sim.controller.busy)).toBeGreaterThan(0);
    alone(sim, 0.5, () => false);
    for (const id of LEGS) {
      expect(planted(sim, id), id).toBe(true);
      expect(Math.abs(sim.cat.locomotion.feet[id].position.y), id).toBeLessThan(0.01);
    }
    expect(chest(sim).back).toBeGreaterThan(0.95);
    // Not on top of them, and not facing them.
    const centre = sim.cat.centre(new THREE.Vector3());
    expect(Math.hypot(centre.x - holder.x, centre.z - holder.z)).toBeGreaterThan(0.3);
    expect(Math.cos(sim.cat.heading - Math.atan2(centre.x - holder.x, centre.z - holder.z))).toBeGreaterThan(0.7);
  });

  it("fights as hard as it is pushed, and stops when the pushing does", async () => {
    const held = await taken();
    const { sim } = held;
    const hang = sim.controller.hang;
    move(held, 0, 0.9, 0, 1.2);
    wait(held, 1.5);
    // Left alone, it hangs there.
    const quiet = kicking(held, "HL", 1.5);
    expect(quiet).toBeLessThan(0.05);
    expect(hang.struggle).toBe(0);
    // The stick half over: it kicks.
    const half = createCommand();
    half.moveX = 0.5;
    const some = kicking(held, "HL", 1.5, half);
    expect(hang.struggle).toBeCloseTo(0.5, 5);
    expect(some).toBeGreaterThan(0.5);
    // Hard over: it kicks for all it is worth, and so it does if it is told to jump.
    const full = createCommand();
    full.moveZ = -1;
    const all = kicking(held, "HL", 1.5, full);
    expect(hang.struggle).toBe(1);
    expect(all).toBeGreaterThan(some * 1.8);
    const jump = createCommand();
    jump.jump = true;
    expect(kicking(held, "HL", 1.5, jump)).toBeGreaterThan(some * 1.8);
    expect(hang.struggle).toBe(1);
    // Its forepaws go as well, but it is the hind legs that do the work.
    expect(kicking(held, "FL", 1, full)).toBeLessThan(kicking(held, "HL", 1, full) * 0.5);
    // None of which gets it out of a pair of hands that do not mind.
    expect(sim.controller.held).toBe(true);
    // Let alone again, it is still again before long.
    wait(held, 2.5);
    expect(hang.struggle).toBe(0);
    expect(kicking(held, "HL", 1.5)).toBeLessThan(0.08);
    for (let index = 0; index < 30; index += 1) {
      step(held);
      const back = spine(held).length;
      expect(back).toBeGreaterThan(BACK[0] - 0.001);
      expect(back).toBeLessThan(BACK[1] + 0.001);
    }
  });

  it("snaps at one hand and then the other when it is told to bite", async () => {
    const held = await taken();
    const { sim } = held;
    const hang = sim.controller.hang;
    move(held, 0, 0.9, 0, 1.2);
    wait(held, 1);
    const bite = createCommand();
    bite.grab = true;
    const ahead = new THREE.Vector3();
    const sides: number[] = [];
    for (let go = 0; go < 2; go += 1) {
      step(held, bite);
      expect(hang.nipping).toBe(true);
      let round = 0;
      let open = 0;
      let lasted = 0;
      wait(held, 0.75, undefined, () => {
        if (hang.nipping) lasted += STEP;
        ahead.set(0, 0, 1).applyQuaternion(sim.cat.rig.pose.headRotation);
        let off = Math.atan2(ahead.x, ahead.z) - sim.cat.heading;
        off -= Math.round(off / (Math.PI * 2)) * Math.PI * 2;
        if (Math.abs(off) > Math.abs(round)) round = off;
        open = Math.max(open, sim.cat.mouthOpen);
      });
      // Head right round to the hand on that side, mouth open, and back: half a second of it.
      expect(Math.abs(round)).toBeGreaterThan(1.5);
      expect(open).toBeGreaterThan(0.6);
      expect(lasted).toBeGreaterThan(0.4);
      expect(lasted).toBeLessThan(0.6);
      expect(hang.nipping).toBe(false);
      sides.push(Math.sign(round));
    }
    expect(sides[0]).toBe(-(sides[1] as number));
    // Still held: teeth on nothing let go of nothing.
    expect(sim.controller.held).toBe(true);
  });
});
