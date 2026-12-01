import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand } from "../cat/controller";
import { inZone } from "../world/level";
import type { FlyState } from "./fly";
import { Script } from "./script";
import { Simulation } from "./simulation";

/**
 * The fly, and what a cat can do about it: that it sits for one that creeps
 * and springs and is gone before one that walks up, that a paw will do if it
 * comes near enough, that there is always another, and that the cat's own
 * toys get the same treatment.
 */

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;

async function flat(): Promise<Simulation> {
  const sim = await Simulation.create({ human: false });
  sim.controller.autoRest = false;
  return sim;
}

/** Puts the cat somewhere, if asked, and plays a script from there. */
function play(sim: Simulation, at: readonly [number, number, number, number] | null, source: string, each?: () => void): void {
  if (at) sim.teleport(new THREE.Vector3(at[0], at[1], at[2]), at[3] * DEGREES);
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
    each?.();
  }
}

/** How far the cat's chest is from the fly, over the ground. */
function away(sim: Simulation): number {
  const fly = sim.fly;
  if (!fly) return Infinity;
  const chest = sim.cat.locomotion.chest;
  return Math.hypot(fly.position.x - chest.x, fly.position.z - chest.z);
}

describe("the fly", () => {
  it("sits for a cat that creeps up and springs, and is eaten", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    const heard: string[] = [];
    sim.listen({ pounce: () => heard.push("pounce"), catch: (how) => heard.push(`caught by ${how}`) });
    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.0), 60);

    // On its belly from two metres off to a little over one.
    play(sim, [0.6, 0, -1.2, 0], "idle:0.3,fwd+sneak:2.2,idle:0.4");
    expect(fly.state).toBe("perched");
    expect(away(sim)).toBeGreaterThan(0.8);
    expect(away(sim)).toBeLessThan(1.3);
    // It has the cat's whole attention.
    expect(sim.controller.prey).toBe(fly.position);

    let wiggled = false;
    play(sim, null, "jump:1.1", () => {
      wiggled ||= sim.controller.wiggling;
    });
    play(sim, null, "idle:1");
    expect(wiggled).toBe(true);
    expect(heard).toEqual(["pounce", "caught by pounce"]);
    expect(fly.state).toBe("caught");
    expect(fly.caught).toBe(1);
    // Both forepaws on it.
    const paws = sim.cat.rig.pose.legs;
    for (const id of ["FL", "FR"] as const) {
      expect(Math.hypot(paws[id].position.x - fly.position.x, paws[id].position.z - fly.position.z), id).toBeLessThan(0.08);
    }

    // Head down, and that is the end of that one.
    let mouthNearest = Infinity;
    const mouth = new THREE.Vector3();
    play(sim, null, "idle:1.6", () => {
      if (sim.controller.eating <= 0) return;
      sim.controller.mouth(mouth);
      mouthNearest = Math.min(mouthNearest, mouth.distanceTo(fly.position));
    });
    expect(mouthNearest).toBeLessThan(0.03);
    expect(fly.about).toBe(false);
    expect(sim.controller.prey).toBeNull();
    // A fly is not dinner.
    expect(sim.kibble).toBe(0);

    // Another finds its way in before long.
    play(sim, null, "idle:62");
    expect(fly.about).toBe(true);
  });

  it("is gone before a cat that just walks up to it", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    let caught = 0;
    sim.listen({ catch: () => (caught += 1) });
    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.0), 60);
    let nearestSeated = Infinity;
    play(sim, [0.6, 0, -1.4, 0], "idle:0.3,fwd:1.6", () => {
      if (fly.state === "perched") nearestSeated = Math.min(nearestSeated, away(sim));
    });
    expect(fly.state).toBe("flying");
    // It saw that coming from well outside a pounce.
    expect(nearestSeated).toBeGreaterThan(1.1);
    expect(fly.position.y).toBeGreaterThan(0.2);
    expect(caught).toBe(0);
  });

  it("is chattered at where it cannot be got at: in volleys, the mouth barely opening, the teeth meeting on each click", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    // On the ceiling over the middle of the room, and going nowhere.
    fly.perchAt(new THREE.Vector3(0.6, 2.2, 0.4), 3600, new THREE.Vector3(0, -1, 0));
    // Time is counted in steps: a burst is told of in the step it starts in, which is its moment nought.
    let step = 0;
    const bursts: { at: number; beats: readonly number[] }[] = [];
    sim.listen({ chatter: (beats) => bursts.push({ at: step, beats }) });
    const jaw: { time: number; open: number }[] = [];
    play(sim, [0.6, 0, -0.4, 0], "idle:14", () => {
      if (sim.controller.chattering) jaw.push({ time: step, open: sim.cat.mouthOpen });
      step += 1;
    });
    expect(fly.state).toBe("perched");
    // Not all the time: a burst, a wait, another.
    expect(bursts.length).toBeGreaterThanOrEqual(2);
    expect(bursts.length).toBeLessThanOrEqual(5);
    expect(bursts[0]?.beats).not.toEqual(bursts[1]?.beats);
    const widest = Math.max(...jaw.map((sample) => sample.open));
    expect(widest).toBeGreaterThan(0.15);
    expect(widest).toBeLessThan(0.22);
    for (const burst of bursts) {
      expect(burst.beats.length).toBeGreaterThanOrEqual(6);
      for (const beat of burst.beats) {
        // What is heard and what is seen keep time: at each click the sound was promised, the mouth is all but shut.
        const off = (sample: { time: number }): number => Math.abs((sample.time - burst.at) * STEP - beat);
        const nearest = jaw.reduce((best, sample) => (off(sample) < off(best) ? sample : best));
        expect(off(nearest)).toBeLessThan(STEP * 0.51);
        expect(nearest.open).toBeLessThan(0.1);
      }
    }
  });

  it("takes off at a meow, and at a crash", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.0), 60);
    play(sim, [0.6, 0, -0.6, 0], "idle:0.5");
    expect(fly.state).toBe("perched");
    play(sim, null, "meow:0.3");
    expect(fly.state).toBe("flying");

    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.0), 60);
    sim.noise(new THREE.Vector3(1.6, 0, 1.6), 0.8, "crash");
    expect(fly.state).toBe("flying");
    // Not at something at the other end of the flat.
    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.0), 60);
    sim.noise(new THREE.Vector3(5.5, 0, 3.5), 0.8, "crash");
    expect(fly.state).toBe("perched");
  });

  it("is not to be had with a paw while it sits: it sees one coming", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    let caught = 0;
    sim.listen({ catch: () => (caught += 1) });
    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.0), 60);
    // Crept up to within a paw's length and a bit.
    play(sim, [0.6, 0, -0.2, 0], "idle:0.3,to0.6_0.58+sneak:2.6,idle:0.3");
    expect(fly.state).toBe("perched");
    expect(away(sim)).toBeLessThan(0.42);
    expect(sim.flyNear).toBe(false);
    play(sim, null, "swipe:0.6,idle:0.4");
    expect(fly.state).toBe("flying");
    expect(caught).toBe(0);

    // Nor does it wait for a nose.
    fly.perchAt(new THREE.Vector3(0.6, 0.004, 1.6), 60);
    let nearestSeated = Infinity;
    play(sim, null, "fwd+sneak:2.5", () => {
      if (fly.state === "perched") nearestSeated = Math.min(nearestSeated, away(sim));
    });
    expect(fly.state).toBe("flying");
    expect(nearestSeated).toBeGreaterThan(0.24);
    expect(nearestSeated).toBeLessThan(0.3);
  });

  it("can be knocked out of the air by a paw that is quick enough", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    const heard: string[] = [];
    let swipes = 0;
    sim.listen({ catch: (how) => heard.push(how), swipe: () => (swipes += 1) });
    sim.teleport(new THREE.Vector3(0.6, 0, 0.2), 0);
    // A cat with nothing else to do: a paw at it every time it comes past its nose.
    const command = createCommand();
    let near = false;
    let passes = 0;
    for (let time = 0; time < 240 && heard.length === 0; time += STEP) {
      command.swipe = sim.flyNear && !near;
      if (command.swipe) passes += 1;
      near = sim.flyNear;
      sim.step(STEP, command);
    }
    expect(heard).toEqual(["swat"]);
    expect(fly.state).toBe("caught");
    // Not the first time of asking, as a rule, but it does not take all day either.
    expect(passes).toBeGreaterThanOrEqual(1);
    expect(passes).toBeLessThan(12);
    expect(swipes).toBe(passes);
    // Down it comes, and stays down.
    play(sim, null, "idle:1");
    expect(fly.position.y).toBeLessThan(0.01);
    play(sim, null, "idle:1");
    expect(fly.about).toBe(false);
    expect(sim.controller.eating).toBe(0);
  });

  it("keeps to the flat, keeps coming down near the cat, and never sits in the furniture", async () => {
    const sim = await flat();
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    const bounds = sim.level.bounds;
    const centre = new THREE.Vector3();
    const probe = new THREE.Vector3();
    let state: FlyState = fly.state;
    let onFloor = 0;
    let elsewhere = 0;
    let outside = 0;
    let buried = 0;
    let furthestPerch = 0;
    play(sim, [0.6, 0, 0.2, 0], "idle:240", () => {
      if (!inZone(bounds, fly.position)) outside += 1;
      if (fly.state === state) return;
      state = fly.state;
      if (state !== "perched") return;
      // Whatever it is on is under it or behind it, not all round it.
      probe.copy(fly.position).addScaledVector(fly.normal, 0.05);
      if (sim.physics.sweepBall(probe, centre.copy(probe).addScaledVector(fly.normal, 0.1), 0.02, "solid") < 1) buried += 1;
      if (fly.grounded && fly.position.y < 0.1) {
        onFloor += 1;
        furthestPerch = Math.max(furthestPerch, away(sim));
      } else {
        elsewhere += 1;
      }
    });
    expect(outside).toBe(0);
    expect(buried).toBe(0);
    // Somewhere a cat could spring on it, a fair few times in four minutes.
    expect(onFloor).toBeGreaterThanOrEqual(6);
    expect(furthestPerch).toBeLessThan(2.4);
    expect(onFloor + elsewhere).toBeGreaterThanOrEqual(10);
    expect(fly.caught).toBe(0);
  });
});

describe("the cat's own toys", () => {
  it("get sprung on, and shoot out from under its paws", async () => {
    const sim = await flat();
    // Nothing else to spring on.
    sim.fly?.perchAt(new THREE.Vector3(6.2, 2.2, 4.4), 600, new THREE.Vector3(-1, 0, 0));
    const mouse = sim.props.all.find((prop) => prop.tag === "toyMouse");
    if (!mouse) throw new Error("No toy mouse.");
    const before = mouse.position.clone();
    const heard: string[] = [];
    sim.listen({ pounce: () => heard.push("pounce"), bat: (prop) => heard.push(prop.kind) });
    play(sim, [-1.35, 0, -1.3, 90], "idle:0.4");
    expect(sim.controller.toy).not.toBeNull();
    let kind = "";
    play(sim, null, "jump:0.8", () => {
      if (sim.controller.aimValid) kind = sim.controller.aim.kind;
    });
    expect(kind).toBe("pounce");
    play(sim, null, "idle:1.6");
    expect(heard).toEqual(["pounce", "toyMouse"]);
    // Off across the floor, onwards from where the cat came from.
    expect(mouse.position.x - before.x).toBeGreaterThan(0.25);
    expect(sim.controller.eating).toBe(0);
  });

  it("are left alone when there is somewhere to jump up to instead", async () => {
    const sim = await flat();
    sim.fly?.perchAt(new THREE.Vector3(6.2, 2.2, 4.4), 600, new THREE.Vector3(-1, 0, 0));
    // By the desk, with the paper balls on the floor in front of it.
    let kind = "";
    play(sim, [2.7, 0, 3.9, 90], "idle:0.3,e+jump:0.5", () => {
      if (sim.controller.aimValid) kind = sim.controller.aim.kind;
    });
    expect(kind).toBe("up");
  });
});
