import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand, type CatCommand } from "../cat/controller";
import { LEG_IDS } from "../cat/anatomy";
import type { GroundSample } from "../cat/environment";
import { angleDelta } from "../core/math";
import { inZone } from "../world/level";
import { Simulation } from "./simulation";

/**
 * The red dot: that it is put down where a cat can spring at it and held
 * there while one winds itself up, that it is gone the instant the paws come
 * down and before it can be trodden on, and that whoever is holding it keeps
 * it to the floor in front of them.
 */

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;
/** Where a hand is, sat on the sofa, and which way its owner faces: out across the living room. */
const HAND = new THREE.Vector3(-2.74, 0.79, -1.13);
const FACING = Math.PI / 2;

async function room(x: number, y: number, z: number, yaw: number): Promise<Simulation> {
  const sim = await Simulation.create({ human: false });
  sim.controller.autoRest = false;
  // The fly is not wanted for this.
  sim.fly?.perchAt(new THREE.Vector3(6.2, 2.2, 4.4), 3600, new THREE.Vector3(-1, 0, 0));
  sim.teleport(new THREE.Vector3(x, y, z), yaw * DEGREES);
  return sim;
}

function run(sim: Simulation, seconds: number, command: CatCommand = createCommand(), each?: () => void): void {
  for (let time = 0; time < seconds - 1e-9; time += STEP) {
    sim.step(STEP, command);
    each?.();
  }
}

/** Runs until the dot has been put down somewhere and left there. */
function untilStill(sim: Simulation, seconds = 6): boolean {
  const idle = createCommand();
  for (let time = 0; time < seconds; time += STEP) {
    sim.step(STEP, idle);
    if (sim.dot.still) return true;
  }
  return false;
}

/**
 * A cat with a simple mind: whenever it is told there is a dot to spring at,
 * it holds the button for most of a second and lets go. Calls `each` after
 * every step.
 */
function chase(sim: Simulation, seconds: number, each?: () => void): void {
  const command = createCommand();
  let held = 0;
  let rest = 0;
  for (let time = 0; time < seconds; time += STEP) {
    if (held <= 0 && rest <= 0 && !sim.controller.jump.active && sim.pounceTarget() === "dot") held = 0.9;
    command.jump = held > 0;
    if (held > 0) {
      held -= STEP;
      if (held <= 0) rest = 1.5;
    }
    rest -= STEP;
    sim.step(STEP, command);
    each?.();
  }
}

/** How far over the ground the dot is from the cat's chest. */
function away(sim: Simulation): number {
  const chest = sim.cat.locomotion.chest;
  return Math.hypot(sim.dot.position.x - chest.x, sim.dot.position.z - chest.z);
}

describe("the red dot", () => {
  it("comes on at their feet and is swept out to rest in front of the cat's nose", async () => {
    const sim = await room(-0.6, 0, -1.0, -90);
    const dot = sim.dot;
    expect(dot.on).toBe(false);
    expect(sim.pounceTarget()).toBeNull();
    sim.shineDot(HAND, FACING);
    run(sim, STEP);
    expect(dot.on).toBe(true);
    // Not on the cat out of nowhere: it starts from where the hand is.
    expect(Math.hypot(dot.position.x - HAND.x, dot.position.z - HAND.z)).toBeLessThan(0.6);
    expect(dot.still).toBe(false);
    expect(sim.pounceTarget()).toBeNull();
    // It has the cat's whole attention from the moment it appears.
    expect(sim.controller.prey).toBe(dot.position);
    expect(sim.controller.enthralled).toBe(true);

    expect(untilStill(sim, 2)).toBe(true);
    run(sim, 0.1);
    // Near enough to spring at, too far to walk onto, and in front of its nose.
    expect(away(sim)).toBeGreaterThan(0.6);
    expect(away(sim)).toBeLessThan(1.2);
    const chest = sim.cat.locomotion.chest;
    const bearing = Math.atan2(dot.position.x - chest.x, dot.position.z - chest.z);
    expect(Math.abs(angleDelta(sim.cat.locomotion.yaw, bearing))).toBeLessThan(0.9);
    expect(dot.position.y).toBeLessThan(0.03);
    expect(dot.normal.y).toBeGreaterThan(0.99);
    expect(sim.pounceTarget()).toBe("dot");
  });

  it("waits for a cat that is winding itself up, and is gone the instant its paws come down", async () => {
    const sim = await room(-0.6, 0, -1.0, -90);
    const dot = sim.dot;
    const heard: string[] = [];
    const paws = new THREE.Vector3();
    sim.listen({
      pounce: (at) => {
        heard.push("pounce");
        paws.copy(at);
      },
      dot: () => heard.push("dot"),
      catch: () => heard.push("catch"),
    });
    sim.shineDot(HAND, FACING);
    expect(untilStill(sim)).toBe(true);
    const mark = dot.position.clone();

    // Longer than it is ever left lying about for a cat that is doing nothing.
    const hold = createCommand();
    hold.jump = true;
    let strayed = 0;
    let wiggled = false;
    run(sim, 3.3, hold, () => {
      strayed = Math.max(strayed, dot.position.distanceTo(mark));
      wiggled ||= sim.controller.wiggling;
    });
    expect(strayed).toBeLessThan(0.012);
    expect(dot.still).toBe(true);
    expect(wiggled).toBe(true);
    expect(sim.controller.aim.kind).toBe("pounce");

    run(sim, 1.2);
    expect(heard).toEqual(["pounce", "dot"]);
    expect(dot.pounced).toBe(1);
    // Both forepaws came down on the very spot.
    expect(Math.hypot(paws.x - mark.x, paws.z - mark.z)).toBeLessThan(0.03);
    // And it is somewhere else, out from under them, waiting to be sprung at again.
    expect(Math.hypot(dot.position.x - paws.x, dot.position.z - paws.z)).toBeGreaterThan(0.5);
    // Nothing was caught, because there is nothing there; and nothing is eaten.
    expect(sim.controller.eating).toBe(0);
    expect(untilStill(sim, 2)).toBe(true);
    run(sim, 0.5);
    expect(sim.pounceTarget()).toBe("dot");
  });

  it("does not wait for ever: a cat that takes too long finds it gone, and does not spring at the floor", async () => {
    const sim = await room(-0.6, 0, -1.0, -90);
    const dot = sim.dot;
    let sprung = 0;
    sim.listen({ pounce: () => (sprung += 1) });
    sim.shineDot(HAND, FACING);
    expect(untilStill(sim)).toBe(true);
    const mark = dot.position.clone();
    const hold = createCommand();
    hold.jump = true;
    let lost = -1;
    for (let time = 0; time < 7 && lost < 0; time += STEP) {
      sim.step(STEP, hold);
      if (sim.controller.quarryLost) lost = time;
    }
    // It stayed for as long as it was promised, and no longer than a hand has patience for.
    expect(lost).toBeGreaterThan(3.4);
    expect(lost).toBeLessThan(5.2);
    expect(sim.controller.aimValid).toBe(false);
    // Let go now and nothing happens: the spring was for the dot.
    run(sim, 0.8);
    expect(sprung).toBe(0);
    expect(dot.pounced).toBe(0);
    // It has gone somewhere a cat can see is somewhere else, and can be sprung at there.
    expect(untilStill(sim, 2)).toBe(true);
    expect(Math.hypot(dot.position.x - mark.x, dot.position.z - mark.z)).toBeGreaterThan(0.5);

    // A cat that will not let go of the button is led a dance: it comes round to face each new place in turn.
    let turns = 0;
    let wasLost = false;
    run(sim, 12, hold, () => {
      if (sim.controller.quarryLost && !wasLost) turns += 1;
      wasLost = sim.controller.quarryLost;
    });
    expect(turns).toBeGreaterThanOrEqual(2);
    expect(sprung).toBe(0);
    const chest = sim.cat.locomotion.chest;
    if (dot.still) expect(Math.abs(angleDelta(sim.cat.locomotion.yaw, Math.atan2(dot.position.x - chest.x, dot.position.z - chest.z)))).toBeLessThan(0.5);
  });

  it("will not be walked onto", async () => {
    const sim = await room(-0.6, 0, -1.0, -90);
    const dot = sim.dot;
    sim.shineDot(HAND, FACING);
    expect(untilStill(sim)).toBe(true);
    // Straight at it, wherever it goes, for ten seconds.
    const command = createCommand();
    let nearestStill = Infinity;
    run(sim, 10, command, () => {
      const chest = sim.cat.locomotion.chest;
      const dx = dot.position.x - chest.x;
      const dz = dot.position.z - chest.z;
      const length = Math.max(1e-3, Math.hypot(dx, dz));
      command.moveX = dx / length;
      command.moveZ = dz / length;
      if (dot.still) nearestStill = Math.min(nearestStill, away(sim));
    });
    expect(nearestStill).toBeGreaterThan(0.28);
    expect(dot.pounced).toBe(0);
  });

  it("is kept to the floor in front of whoever is holding it, for as long as the cat will play", async () => {
    const sim = await room(-0.6, 0, -1.0, -90);
    const dot = sim.dot;
    const physics = sim.physics;
    sim.shineDot(HAND, FACING);
    const beam = new THREE.Vector3();
    const probe = new THREE.Vector3();
    const beside = new THREE.Vector3();
    const ground: GroundSample = { y: 0, normal: new THREE.Vector3() };
    let rests = 0;
    let onRug = 0;
    let onBoards = 0;
    let wasStill = false;
    const faults: string[] = [];
    let furthestCat = 0;
    chase(sim, 90, () => {
      const chest = sim.cat.locomotion.chest;
      furthestCat = Math.max(furthestCat, Math.hypot(chest.x - HAND.x, chest.z - HAND.z));
      if (dot.still === wasStill) return;
      wasStill = dot.still;
      if (!wasStill) return;
      rests += 1;
      const at = dot.position;
      const out = Math.hypot(at.x - HAND.x, at.z - HAND.z);
      if (out < 0.85 || out > 4.25) faults.push(`${out.toFixed(2)} m from the hand`);
      if (Math.abs(angleDelta(FACING, Math.atan2(at.x - HAND.x, at.z - HAND.z))) > 1.32) faults.push("round behind them");
      if (at.y > 0.03) faults.push(`up at ${at.y.toFixed(2)}`);
      if (!inZone(sim.level.bounds, at)) faults.push("outside the flat");
      // Nothing between the hand and it.
      beam.subVectors(at, HAND);
      const length = beam.length();
      if (physics.raycast(HAND, beam.normalize(), length - 0.05, "solid") < length - 0.05) faults.push("in shadow");
      // It lies on top of whatever is there, rug or bare boards, and not under it.
      if (!physics.groundBelow(at.x, at.z, at.y + 0.1, -0.1, ground)) faults.push("over nothing");
      const above = at.y - ground.y;
      if (above < 0.001 || above > 0.007) faults.push(`${(above * 1000).toFixed(1)} mm off what it is lying on`);
      if (ground.y > sim.level.rugThickness - 0.001) onRug += 1;
      else if (ground.y < 0.001) onBoards += 1;
      // And room round it for a cat to come down.
      probe.set(at.x, at.y + 0.06, at.z);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (physics.sweepBall(probe, beside.set(at.x + dx * 0.18, probe.y, at.z + dz * 0.18), 0.03, "solid") < 1) faults.push("hard up against something");
      }
    });
    expect(faults).toEqual([]);
    expect(rests).toBeGreaterThan(20);
    // On the rug in front of the sofa now and then, and mostly out on the boards.
    expect(onRug).toBeGreaterThan(0);
    expect(onBoards).toBeGreaterThan(10);
    // A spring every few seconds, all the way through.
    expect(dot.pounced).toBeGreaterThanOrEqual(22);
    // The cat was led about the room, and never out of it.
    expect(furthestCat).toBeGreaterThan(2);
    expect(furthestCat).toBeLessThan(4.6);
  });

  it("lies on the rug when that is what is in front of the cat, and a cat that follows it there stands on the rug too", async () => {
    // On the boards, looking across the rug at the sofa.
    const sim = await room(-0.9, 0, -1.2, -90);
    const dot = sim.dot;
    const rug = sim.level.rugThickness;
    const ground: GroundSample = { y: 0, normal: new THREE.Vector3() };
    for (const id of LEG_IDS) expect(sim.cat.locomotion.feet[id].position.y).toBeLessThan(0.002);
    sim.shineDot(HAND, FACING);
    expect(untilStill(sim)).toBe(true);
    expect(sim.physics.groundBelow(dot.position.x, dot.position.z, 0.2, -0.1, ground)).toBe(true);
    expect(ground.y).toBeCloseTo(rug, 3);
    // On top of the pile, where it can be seen: not on the boards underneath.
    expect(dot.position.y).toBeGreaterThan(rug + 0.001);
    expect(dot.position.y).toBeLessThan(rug + 0.007);
    expect(dot.normal.y).toBeGreaterThan(0.99);

    // The cat springs and comes down where it was. From then on every paw it puts down is put down on the rug, not in it.
    const command = createCommand();
    command.jump = true;
    run(sim, 0.9, command);
    command.jump = false;
    let stoodOnRug = 0;
    run(sim, 1.6, command, () => {
      if (sim.controller.jump.active) return;
      for (const id of LEG_IDS) {
        const foot = sim.cat.locomotion.feet[id];
        if (!foot.planted || !sim.physics.groundBelow(foot.position.x, foot.position.z, 0.2, -0.1, ground)) continue;
        expect(foot.position.y, id).toBeCloseTo(ground.y, 3);
        if (ground.y > rug - 0.001) stoodOnRug += 1;
      }
    });
    expect(dot.pounced).toBe(1);
    expect(stoodOnRug).toBeGreaterThan(120);
  });

  it("leads a cat that has got up on something back down to the floor", async () => {
    // On the coffee table, in front of the sofa.
    const table = 0.41;
    const sim = await room(-2.15, table, -1.6, 90);
    expect(sim.cat.locomotion.frontPoint.y).toBeGreaterThan(0.3);
    sim.shineDot(HAND, FACING);
    expect(untilStill(sim)).toBe(true);
    expect(sim.dot.position.y).toBeLessThan(0.03);
    // Within a jump down of it, not at the other end of the room.
    expect(away(sim)).toBeLessThan(1.4);
  });

  it("is played about on the floor in front of them when the cat is not there to chase it", async () => {
    // In the study, the other side of a wall.
    const sim = await room(4.6, 0, 3.0, 0);
    const dot = sim.dot;
    sim.shineDot(HAND, FACING);
    let rests = 0;
    let wasStill = false;
    let nearest = Infinity;
    let furthest = 0;
    const places = new Set<string>();
    run(sim, 20, createCommand(), () => {
      if (dot.still === wasStill) return;
      wasStill = dot.still;
      if (!wasStill) return;
      rests += 1;
      const out = Math.hypot(dot.position.x - HAND.x, dot.position.z - HAND.z);
      nearest = Math.min(nearest, out);
      furthest = Math.max(furthest, out);
      places.add(`${dot.position.x.toFixed(1)},${dot.position.z.toFixed(1)}`);
    });
    expect(rests).toBeGreaterThanOrEqual(4);
    expect(places.size).toBeGreaterThanOrEqual(3);
    expect(nearest).toBeGreaterThan(1.2);
    expect(furthest).toBeLessThan(2.9);
    expect(sim.pounceTarget()).toBeNull();
  });

  it("goes out when it is put away, and the cat is its own again", async () => {
    const sim = await room(-0.6, 0, -1.0, -90);
    sim.shineDot(HAND, FACING);
    expect(untilStill(sim)).toBe(true);
    expect(sim.dotPoint).toBe(sim.dot.position);
    sim.shineDot(null);
    run(sim, STEP);
    expect(sim.dot.on).toBe(false);
    expect(sim.dotPoint).toBeNull();
    expect(sim.controller.enthralled).toBe(false);
    expect(sim.controller.prey).not.toBe(sim.dot.position);
    expect(sim.pounceTarget()).not.toBe("dot");
  });
});
