import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LEG_IDS } from "../cat/anatomy";
import { createCommand } from "../cat/controller";
import type { Human, HumanMoment } from "../human/human";
import type { Prop } from "../world/props";
import { Simulation } from "./simulation";
import { Tasks } from "./tasks";

/**
 * The slow push: a paw laid against a thing and the thing pushed towards the
 * edge a little at a time, with the cat's other paws staying where they were
 * put; and what somebody who is watching has to say about it, up to and
 * including coming to take the thing away.
 */

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;
/** On the coffee table, facing the mug, with the edge of the table beyond it. */
const BY_THE_MUG = new THREE.Vector3(-2.05, 0.41, -1.72);
const TABLE_TOP = 0.403;

interface Seen {
  readonly nudged: Prop[];
  readonly batted: Prop[];
  readonly fallen: Prop[];
  readonly moments: HumanMoment[];
  readonly said: string[];
  swipes: number;
  startled: number;
}

function watch(sim: Simulation): Seen {
  const seen: Seen = { nudged: [], batted: [], fallen: [], moments: [], said: [], swipes: 0, startled: 0 };
  sim.listen({
    nudge: (prop) => seen.nudged.push(prop),
    bat: (prop) => seen.batted.push(prop),
    fall: (prop) => seen.fallen.push(prop),
    moment: (moment) => seen.moments.push(moment),
    says: (text) => seen.said.push(text),
    swipe: () => (seen.swipes += 1),
    startle: () => (seen.startled += 1),
  });
  return seen;
}

/** A flat with nobody else in it, and the cat on the coffee table in front of the mug. */
async function table(): Promise<{ sim: Simulation; mug: Prop; seen: Seen }> {
  const sim = await Simulation.create({ human: false, fly: false });
  sim.controller.autoRest = false;
  sim.teleport(BY_THE_MUG, 180 * DEGREES);
  const mug = theMug(sim);
  const seen = watch(sim);
  idle(sim, 0.5);
  return { sim, mug, seen };
}

/**
 * The same, some way into the day: with somebody sat on the sofa behind the
 * table, who has had the cat out of sight in the kitchen until now.
 */
async function watched(): Promise<{ sim: Simulation; human: Human; mug: Prop; seen: Seen }> {
  const sim = await Simulation.create({ fly: false });
  sim.controller.autoRest = false;
  const human = sim.human;
  if (!human) throw new Error("Nobody home.");
  sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
  const command = createCommand();
  let sat = false;
  for (let time = 0; time < 200 && !sat; time += STEP) {
    sim.step(STEP, command);
    const activity = human.activity;
    sat = activity.kind === "station" && activity.name === "sofa" && activity.stage === "use" && human.body.sitting > 0.95;
  }
  if (!sat) throw new Error("Nobody sat down.");
  sim.teleport(BY_THE_MUG, 180 * DEGREES);
  const mug = theMug(sim);
  const seen = watch(sim);
  idle(sim, 0.5);
  return { sim, human, mug, seen };
}

const WARNINGS = ["Don't you dare.", "Don't.", "Leave it.", "No. No, no."];
const SECOND_WARNINGS = ["I mean it.", "I'm warning you.", "Don't. You. Dare."];
const LAST_STRAWS = ["Right. That's it.", "Oh no you don't.", "Give me that."];
const RELIEF = ["Good.", "Thank you.", "That's better."];
const FURY = ["NO!", "I said NO!", "What did I JUST say?"];
const SHOOS = ["Psst!", "Shoo!", "Off you go."];

function theMug(sim: Simulation): Prop {
  return sim.props.all.find((prop) => prop.kind === "mug" && Math.abs(prop.position.y - 0.45) < 0.02 && prop.position.x < -1)!;
}

function idle(sim: Simulation, seconds: number, each?: () => void): void {
  const command = createCommand();
  for (let time = 0; time < seconds - 1e-9; time += STEP) {
    sim.step(STEP, command);
    each?.();
  }
}

/**
 * Presses the swat button and keeps it down, for `seconds` or until `done`.
 * Returns how long that was, or -1 if `done` never said so.
 */
function hold(sim: Simulation, seconds: number, done?: () => boolean, each?: () => void): number {
  const command = createCommand();
  command.swipe = true;
  command.paw = true;
  for (let time = 0; time < seconds - 1e-9; time += STEP) {
    sim.step(STEP, command);
    command.swipe = false;
    each?.();
    if (done?.()) return time + STEP;
  }
  return done ? -1 : seconds;
}

/** Keeps count of how far any paw that is standing on something has moved while standing on it. */
function slipMeter(sim: Simulation): { read(): number; check(): void } {
  const stood = new Map<string, THREE.Vector3>();
  let worst = 0;
  return {
    read: () => worst,
    check: () => {
      const feet = sim.cat.locomotion.feet;
      for (const id of LEG_IDS) {
        const foot = feet[id];
        if (!foot.planted || foot.held) {
          stood.delete(id);
          continue;
        }
        const was = stood.get(id);
        if (was) worst = Math.max(worst, was.distanceTo(foot.position));
        else stood.set(id, foot.position.clone());
      }
    },
  };
}

/** Keeps a button down that is down already. */
function hold2(sim: Simulation, seconds: number): void {
  const command = createCommand();
  command.paw = true;
  for (let time = 0; time < seconds - 1e-9; time += STEP) sim.step(STEP, command);
}

function flatSpeed(prop: Prop): number {
  return Math.hypot(prop.velocity.x, prop.velocity.z);
}

describe("the slow push", () => {
  it("lays a paw against the mug and pushes it off the table a little at a time", async () => {
    const { sim, mug, seen } = await table();
    const controller = sim.controller;
    expect(sim.pushable).toBe(mug);
    const start = mug.position.clone();
    const slip = slipMeter(sim);
    let fastest = 0;
    let overreach = 0;
    let lowest = Infinity;
    let pushes = 0;
    let moving = 0;
    let waiting = 0;
    const took = hold(
      sim,
      10,
      () => mug.position.y < TABLE_TOP - 0.1,
      () => {
        slip.check();
        // (While it stands on the table: what it does on the way down is its own affair.)
        if (mug.position.y > start.y - 0.005) fastest = Math.max(fastest, flatSpeed(mug));
        for (const id of LEG_IDS) {
          overreach = Math.max(overreach, sim.cat.rig.reachError[id]);
          lowest = Math.min(lowest, sim.cat.locomotion.feet[id].position.y);
        }
        if (controller.pushing) moving += STEP;
        else if (controller.nudgePaw) waiting += STEP;
        pushes = Math.max(pushes, controller.nudges);
      },
    );
    // Several pushes, with a pause between each, and none of them a blow.
    expect(took).toBeGreaterThan(3);
    expect(took).toBeLessThan(9);
    expect(pushes).toBeGreaterThanOrEqual(3);
    expect(seen.nudged.length).toBe(pushes);
    expect(seen.nudged.every((prop) => prop === mug)).toBe(true);
    expect(seen.batted).toEqual([]);
    expect(seen.swipes).toBe(1);
    expect(waiting).toBeGreaterThan(0.8);
    expect(moving).toBeGreaterThan(1);
    // It went at the pace of the paw, which is nothing like the pace of a swat.
    expect(fastest).toBeGreaterThan(0.03);
    expect(fastest).toBeLessThan(0.3);
    // Straight on, the way the cat was facing, and over the end of the table.
    expect(Math.abs(mug.position.x - start.x)).toBeLessThan(0.05);
    expect(mug.position.z).toBeLessThan(start.z - 0.1);
    // With all four paws on the table throughout, none of them sliding, and no leg asked to be longer than it is.
    expect(lowest).toBeGreaterThan(TABLE_TOP - 0.02);
    expect(slip.read()).toBeLessThan(0.002);
    expect(overreach).toBeLessThan(0.004);

    // With nothing left to push the paw comes home by itself, button or no button.
    const home = hold(sim, 2, () => !controller.nudging && LEG_IDS.every((id) => sim.cat.locomotion.feet[id].planted), slip.check);
    expect(home).toBeGreaterThan(0);
    expect(sim.catMeddling).toBeNull();
    idle(sim, 1.5, slip.check);
    expect(seen.fallen).toContain(mug);
    expect(slip.read()).toBeLessThan(0.002);
    expect(sim.cat.locomotion.frontPoint.y).toBeGreaterThan(TABLE_TOP - 0.02);
  });

  it("leaves the thing alone between pushes", async () => {
    const { sim, mug } = await table();
    const controller = sim.controller;
    // Up to the first push, and through it.
    expect(hold(sim, 3, () => controller.pushing)).toBeGreaterThan(0);
    expect(hold(sim, 3, () => !controller.pushing)).toBeGreaterThan(0);
    const moved = mug.position.clone().sub(mug.home);
    expect(Math.hypot(moved.x, moved.z)).toBeGreaterThan(0.02);
    expect(Math.hypot(moved.x, moved.z)).toBeLessThan(0.06);
    // Until the next push it stays where it was pushed to, paw on it or not, while the cat shuffles up behind it.
    hold2(sim, 0.1);
    const rested = mug.position.clone();
    let strayed = 0;
    let rests = 0;
    const waited = hold(
      sim,
      4,
      () => controller.pushing,
      () => {
        if (controller.pushing) return;
        if (controller.nudgePaw) rests += 1;
        strayed = Math.max(strayed, mug.position.distanceTo(rested));
      },
    );
    expect(waited).toBeGreaterThan(0.3);
    expect(rests).toBeGreaterThan(10);
    expect(strayed).toBeLessThan(0.004);
    expect(mug.spilt).toBe(false);
  });

  it("is a swat still, for a button that is only tapped", async () => {
    const { sim, mug, seen } = await table();
    const tap = createCommand();
    tap.swipe = true;
    tap.paw = true;
    sim.step(STEP, tap);
    tap.swipe = false;
    for (let frame = 0; frame < 3; frame += 1) sim.step(STEP, tap);
    let fastest = 0;
    let nudging = false;
    idle(sim, 1.2, () => {
      fastest = Math.max(fastest, mug.velocity.length());
      nudging ||= sim.controller.nudging;
    });
    expect(nudging).toBe(false);
    expect(sim.controller.nudges).toBe(0);
    expect(seen.nudged).toEqual([]);
    expect(seen.batted).toContain(mug);
    expect(fastest).toBeGreaterThan(0.8);
  });

  it("turns into a swat if the button is let go before the first push, and into nothing after it", async () => {
    // Let go with the paw laid on it and not yet moved: a flick, from where the paw is.
    const first = await table();
    expect(hold(first.sim, 2, () => first.sim.controller.nudgePaw !== null)).toBeGreaterThan(0);
    expect(first.sim.controller.nudges).toBe(0);
    let fastest = 0;
    idle(first.sim, 1.2, () => (fastest = Math.max(fastest, first.mug.velocity.length())));
    expect(first.seen.batted).toContain(first.mug);
    expect(first.seen.nudged).toEqual([]);
    expect(fastest).toBeGreaterThan(0.8);
    expect(first.sim.controller.nudging).toBe(false);

    // Let go after a push: the paw is taken away and that is all.
    const second = await table();
    const { sim, mug, seen } = second;
    expect(hold(sim, 3, () => sim.controller.pushing)).toBeGreaterThan(0);
    expect(hold(sim, 3, () => !sim.controller.pushing)).toBeGreaterThan(0);
    const slip = slipMeter(sim);
    fastest = 0;
    idle(sim, 1.5, () => {
      slip.check();
      fastest = Math.max(fastest, mug.velocity.length());
    });
    expect(seen.batted).toEqual([]);
    expect(seen.nudged).toEqual([mug]);
    expect(fastest).toBeLessThan(0.15);
    expect(mug.position.y).toBeGreaterThan(TABLE_TOP);
    expect(sim.controller.nudging).toBe(false);
    expect(LEG_IDS.every((id) => sim.cat.locomotion.feet[id].planted && !sim.cat.locomotion.feet[id].held)).toBe(true);
    expect(slip.read()).toBeLessThan(0.002);
  });

  it("is given up the moment the cat is wanted elsewhere", async () => {
    const { sim, mug, seen } = await table();
    expect(hold(sim, 3, () => sim.controller.pushing)).toBeGreaterThan(0);
    // Still holding the button, and now steering away as well.
    const command = createCommand();
    command.paw = true;
    command.moveZ = 1;
    sim.step(STEP, command);
    expect(sim.controller.nudging).toBe(false);
    for (let time = 0; time < 1; time += STEP) sim.step(STEP, command);
    expect(seen.batted).toEqual([]);
    expect(mug.position.y).toBeGreaterThan(TABLE_TOP);
  });

  it("is given up on a thing that will not go", async () => {
    // The mug, stood on the worktop against the kitchen wall, and a cat that means to push it through.
    const sim = await Simulation.create({ human: false, fly: false });
    sim.controller.autoRest = false;
    const mug = theMug(sim);
    const top = { y: 0, normal: new THREE.Vector3() };
    expect(sim.physics.groundBelow(-2.3, 4.05, 1.2, 0.5, top)).toBe(true);
    const cereal = sim.props.all.find((prop) => prop.kind === "cerealBox")!;
    sim.props.place(cereal, new THREE.Vector3(1.5, 0.2, 0), 0);
    sim.props.place(mug, new THREE.Vector3(-2.3, top.y + 0.047, 4.28), 0);
    sim.teleport(new THREE.Vector3(-2.3, top.y, 4.04), 0);
    const seen = watch(sim);
    idle(sim, 0.6);
    const stood = mug.position.clone();
    expect(sim.pushable).toBe(mug);
    let furthest = 0;
    const gaveUp = hold(
      sim,
      8,
      () => seen.nudged.length > 0 && !sim.controller.nudging,
      () => (furthest = Math.max(furthest, mug.position.distanceTo(stood))),
    );
    // One push to find out, perhaps two; and then the paw comes off it, button or no button.
    expect(gaveUp).toBeGreaterThan(1);
    expect(gaveUp).toBeLessThan(5);
    expect(seen.nudged.length).toBeLessThanOrEqual(2);
    expect(furthest).toBeLessThan(0.035);
    hold2(sim, 1.5);
    expect(sim.controller.nudging).toBe(false);
    expect(seen.nudged.length).toBeLessThanOrEqual(2);
    expect(seen.batted).toEqual([]);
    expect(mug.spilt).toBe(false);
    expect(mug.position.distanceTo(stood)).toBeLessThan(0.02);
  });

  it("is not for things too heavy for a paw, or for a fly", async () => {
    // The plant in its pot by the sofa: that gets a swat and stays where it is.
    const sim = await Simulation.create({ human: false });
    sim.controller.autoRest = false;
    sim.fly?.perchAt(new THREE.Vector3(6.2, 2.2, 4.4), 3600, new THREE.Vector3(-1, 0, 0));
    const plant = sim.props.byTag("plant")[0]!;
    sim.teleport(new THREE.Vector3(plant.position.x + 0.42, 0, plant.position.z), -90 * DEGREES);
    const seen = watch(sim);
    idle(sim, 0.5);
    expect(sim.focus).toBe(plant);
    expect(sim.pushable).toBeNull();
    let nudging = false;
    hold(sim, 1.5, undefined, () => (nudging ||= sim.controller.nudging));
    expect(nudging).toBe(false);
    expect(seen.swipes).toBe(1);
    expect(seen.nudged).toEqual([]);

    // A fly going by over the mug as the button goes down: the paw is for the fly, and stays for the fly.
    sim.teleport(BY_THE_MUG, 180 * DEGREES);
    idle(sim, 0.5);
    expect(sim.pushable).toBe(theMug(sim));
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    fly.state = "flying";
    fly.position.set(-2.06, TABLE_TOP + 0.2, -1.9);
    fly.velocity.set(0, 0, 0);
    const command = createCommand();
    command.swipe = true;
    command.paw = true;
    sim.step(STEP, command);
    expect(sim.flyNear).toBe(true);
    expect(sim.pushable).toBeNull();
    command.swipe = false;
    nudging = false;
    for (let time = 0; time < 1; time += STEP) {
      sim.step(STEP, command);
      nudging ||= sim.controller.nudging;
    }
    expect(nudging).toBe(false);
    expect(seen.swipes).toBe(2);
    expect(seen.nudged).toEqual([]);

    // Nor for a thing on a table the cat is not standing on: from the floor that is a swat, and the prompt does not say otherwise.
    fly.perchAt(new THREE.Vector3(6.2, 2.2, 4.4), 3600, new THREE.Vector3(-1, 0, 0));
    sim.teleport(new THREE.Vector3(-2.05, 0, -2.42), 0);
    idle(sim, 0.5);
    expect(sim.focus).not.toBeNull();
    expect(sim.focus?.position.y).toBeGreaterThan(TABLE_TOP);
    expect(sim.pushable).toBeNull();
    nudging = false;
    hold(sim, 1.0, undefined, () => (nudging ||= sim.controller.nudging));
    expect(nudging).toBe(false);
    expect(seen.swipes).toBe(3);
    expect(seen.nudged).toEqual([]);
  });

  it("is done with the whole of its mind: lids down, mouth shut, whatever is flying about overhead", async () => {
    const sim = await Simulation.create({ human: false });
    sim.controller.autoRest = false;
    const fly = sim.fly;
    if (!fly) throw new Error("No fly.");
    sim.teleport(BY_THE_MUG, 180 * DEGREES);
    // Up out of reach, in plain view: the sort of thing a cat with nothing to do sits and chatters at.
    fly.perchAt(new THREE.Vector3(-1.4, 1.5, -2.6), 3600, new THREE.Vector3(0, -1, 0));
    let chattered = false;
    idle(sim, 3, () => (chattered ||= sim.controller.chattering));
    expect(chattered).toBe(true);
    expect(sim.cat.mood.hunting).toBeGreaterThan(0.4);
    // With a paw on the mug it has no time for that.
    idle(sim, 1.2);
    expect(hold(sim, 3, () => sim.controller.nudgePaw !== null)).toBeGreaterThan(0);
    chattered = false;
    let open = 0;
    // (Long enough for the look on its face to have changed, and not so long that the mug has gone.)
    hold2(sim, 1.6);
    for (let time = 0; time < 2; time += STEP) {
      const command = createCommand();
      command.paw = true;
      sim.step(STEP, command);
      chattered ||= sim.controller.chattering;
      open = Math.max(open, sim.cat.mouthOpen);
    }
    expect(sim.controller.nudging).toBe(true);
    expect(chattered).toBe(false);
    expect(open).toBeLessThan(0.02);
    expect(sim.cat.mood.hunting).toBeLessThan(0.05);
    expect(sim.cat.mood.smug).toBeGreaterThan(0.8);
  });
});

describe("being told not to", () => {
  it("is told as the paw arrives, by somebody who stays sitting; and is thanked for stopping", async () => {
    const { sim, human, mug, seen } = await watched();
    const controller = sim.controller;
    expect(human.seesCat).toBe(true);
    expect(seen.moments).toEqual([]);

    // Not before the paw is anywhere near it, and not long after it is there.
    const told = hold(sim, 3, () => seen.moments.includes("warn"));
    expect(told).toBeGreaterThan(0.3);
    expect(told).toBeLessThan(0.8);
    expect(controller.nudges).toBe(0);
    expect(WARNINGS).toContain(seen.said.at(-1));
    hold2(sim, 0.1);
    expect(human.body.gesture).toBe("warn");
    expect(human.body.sitting).toBeGreaterThan(0.9);
    expect(human.activity.kind).toBe("station");

    // The cat, for its part, looks them in the eye while it does it: as far round as its neck goes.
    const eyes = human.body.eyes(new THREE.Vector3());
    const head = sim.cat.rig.pose.headPosition;
    const to = eyes.clone().sub(head).normalize();
    const yaw = sim.cat.locomotion.yaw;
    const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    let nearest = Infinity;
    let caught = 0;
    const pushed = hold(
      sim,
      3,
      () => controller.nudges === 1 && !controller.pushing,
      () => {
        if (!controller.nudgePaw) return;
        if (controller.audience && sim.cat.locomotion.lookAt === controller.audience) caught += 1;
        const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(sim.cat.rig.pose.headRotation);
        nearest = Math.min(nearest, facing.angleTo(to));
      },
    );
    expect(pushed).toBeGreaterThan(0.3);
    expect(caught).toBeGreaterThan(20);
    expect(nearest).toBeLessThan(ahead.angleTo(to) - 0.5);

    // One push, made before they had finished saying it: that is not held against it. And then it thinks better of it.
    expect(controller.nudges).toBe(1);
    const lines = seen.said.length;
    idle(sim, 3);
    expect(seen.said.length).toBe(lines + 1);
    expect(RELIEF).toContain(seen.said.at(-1));
    expect(seen.moments).toEqual(["warn"]);
    expect(human.body.gesture).not.toBe("warn");
    expect(human.body.sitting).toBeGreaterThan(0.9);
    expect(mug.position.y).toBeGreaterThan(TABLE_TOP);
  });

  it("is told twice, and then they come and take it away, if the cat gives them the time", async () => {
    const { sim, human, mug, seen } = await watched();
    const tasks = new Tasks(sim);
    const each = (): void => tasks.update(STEP);
    const up = hold(sim, 8, () => seen.moments.includes("rescue"), each);
    expect(up).toBeGreaterThan(2);
    // In that order, and each one for a push made after the last had been heard.
    expect(seen.said.length).toBe(3);
    expect(WARNINGS).toContain(seen.said[0]);
    expect(SECOND_WARNINGS).toContain(seen.said[1]);
    expect(LAST_STRAWS).toContain(seen.said[2]);
    expect(seen.nudged.length).toBeGreaterThanOrEqual(3);
    expect(human.activity.kind).toBe("rescue");
    expect(mug.position.y).toBeGreaterThan(TABLE_TOP);

    // The cat sits back to see what will happen. What happens is that it is seen off and the mug is picked up.
    let took = -1;
    for (let time = 0; time < 12 && took < 0; time += STEP) {
      sim.step(STEP, createCommand());
      each();
      if (human.held === mug) took = time;
    }
    expect(took).toBeGreaterThan(0.5);
    expect(seen.startled).toBe(1);
    expect(seen.moments).toContain("shoo");
    expect(seen.moments).not.toContain("defy");
    // And put back where it lives, which is not on the edge.
    let tidied = false;
    for (let time = 0; time < 10 && !tidied; time += STEP) {
      sim.step(STEP, createCommand());
      each();
      tidied = seen.moments.includes("tidy");
    }
    expect(tidied).toBe(true);
    idle(sim, 0.5);
    expect(mug.position.distanceTo(mug.home)).toBeLessThan(0.08);
    expect(mug.spilt).toBe(false);
    expect(tasks.get("dare").done).toBe(false);
  });

  it("does it anyway", async () => {
    const { sim, human, mug, seen } = await watched();
    const tasks = new Tasks(sim);
    const each = (): void => tasks.update(STEP);
    const over = hold(sim, 12, () => seen.moments.includes("defy"), each);
    expect(over).toBeGreaterThan(3);
    // They do not wait for it to land: it is over the edge and tipping, and that is enough.
    expect(mug.spilt || mug.position.y < 0.3).toBe(true);
    expect(seen.moments.slice(0, 2)).toEqual(["warn", "rescue"]);
    expect(FURY).toContain(seen.said.at(-1));
    for (let time = 0; time < 0.1; time += STEP) {
      sim.step(STEP, createCommand());
      each();
    }
    expect(tasks.get("dare").done).toBe(true);

    // They saw it go, so they are not left wondering what the crash was; and they do not talk over themselves.
    const lines = seen.said.length;
    let chased = -1;
    let lowest = Infinity;
    for (let time = 0; time < 6 && chased < 0; time += STEP) {
      sim.step(STEP, createCommand());
      lowest = Math.min(lowest, mug.position.y);
      if (seen.startled > 0) chased = time;
    }
    expect(lowest).toBeLessThan(0.15);
    expect(chased).toBeGreaterThan(0.5);
    expect(seen.said.slice(lines).filter((line) => SHOOS.includes(line))).toEqual([]);
    expect(seen.moments).not.toContain("alarm");
    expect(seen.moments).toContain("scold");
    expect(seen.moments).toContain("shoo");
    // Then it is picked up off the floor, and the day goes on.
    let back = false;
    for (let time = 0; time < 30 && !back; time += STEP) {
      sim.step(STEP, createCommand());
      back = seen.moments.includes("tidy") && human.activity.kind === "station";
    }
    expect(back).toBe(true);
    expect(mug.position.distanceTo(mug.home)).toBeLessThan(0.08);
  });

  it("is seen off and no more by somebody with their hands full", async () => {
    const sim = await Simulation.create({ fly: false });
    sim.controller.autoRest = false;
    const human = sim.human;
    if (!human) throw new Error("Nobody home.");
    const seen = watch(sim);
    const mug = theMug(sim);
    // The remote has got into the study somehow. They find it, and set off to take it back to the coffee table.
    sim.teleport(new THREE.Vector3(5.6, 0, -3.0), 0);
    const remote = sim.props.all.find((prop) => prop.kind === "remote")!;
    sim.props.place(remote, new THREE.Vector3(3.6, 0.02, 2.2), 0.4);
    let carrying = false;
    for (let time = 0; time < 120 && !carrying; time += STEP) {
      sim.step(STEP, createCommand());
      carrying = human.held === remote;
    }
    expect(carrying).toBe(true);
    // Which is where the cat is, with plans for the mug: as soon as there is somebody to see it.
    sim.teleport(BY_THE_MUG, 180 * DEGREES);
    let inSight = false;
    for (let time = 0; time < 20 && !inSight; time += STEP) {
      sim.step(STEP, createCommand());
      inSight = human.seesCat;
    }
    expect(inSight).toBe(true);
    const up = hold(sim, 9, () => seen.moments.includes("rescue"));
    expect(up).toBeGreaterThan(1.5);
    expect(human.held).toBe(remote);
    expect(mug.position.y).toBeGreaterThan(TABLE_TOP);
    const pushedTo = mug.position.clone();
    // They come and flap at it, remote in hand; and the remote goes back where it lives, which is all they have hands for.
    let tidied = false;
    for (let time = 0; time < 20 && !tidied; time += STEP) {
      sim.step(STEP, createCommand());
      expect(human.held === null || human.held === remote).toBe(true);
      tidied = seen.moments.includes("tidy");
    }
    expect(tidied).toBe(true);
    expect(seen.startled).toBe(1);
    expect(seen.moments).not.toContain("defy");
    idle(sim, 0.5);
    expect(human.held).toBeNull();
    expect(remote.position.distanceTo(remote.home)).toBeLessThan(0.08);
    expect(mug.held).toBe(false);
    expect(mug.position.distanceTo(pushedTo)).toBeLessThan(0.05);
  });

  it("is nobody's business when it is the cat's own toy, or when nobody is looking", async () => {
    // The ball of wool on the rug, in full view of the sofa.
    const { sim, human, seen } = await watched();
    const yarn = sim.props.all.find((prop) => prop.kind === "yarn")!;
    sim.teleport(new THREE.Vector3(yarn.position.x, 0, yarn.position.z + 0.3), 180 * DEGREES);
    idle(sim, 0.5);
    expect(human.seesCat).toBe(true);
    expect(sim.pushable).toBe(yarn);
    hold(sim, 4);
    expect(seen.nudged.length).toBeGreaterThan(0);
    expect(seen.nudged.every((prop) => prop === yarn)).toBe(true);
    expect(seen.moments).not.toContain("warn");

    // The mug, with them at the desk in the next room.
    const other = await Simulation.create({ fly: false });
    other.controller.autoRest = false;
    other.teleport(BY_THE_MUG, 180 * DEGREES);
    const heard = watch(other);
    const mug = theMug(other);
    const tasks = new Tasks(other);
    idle(other, 0.5);
    expect(other.human?.seesCat).toBe(false);
    // Nor does the cat look round for an audience it has not got: the back of a head through a doorway is not one.
    let audience = 0;
    hold(other, 9, () => mug.position.y < TABLE_TOP - 0.1, () => {
      tasks.update(STEP);
      if (other.controller.audience) audience += 1;
    });
    expect(audience).toBe(0);
    expect(mug.position.y).toBeLessThan(TABLE_TOP);
    expect(heard.moments).not.toContain("warn");
    expect(heard.moments).not.toContain("defy");
    expect(tasks.get("dare").done).toBe(false);
  });
});
