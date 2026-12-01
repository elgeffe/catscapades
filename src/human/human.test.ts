import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand, type CatCommand } from "../cat/controller";
import { Simulation } from "../game/simulation";
import { inZone } from "../world/level";
import type { HumanMoment } from "./human";

const STEP = 1 / 60;
const HALF = Math.PI / 2;

interface Diary {
  readonly moments: HumanMoment[];
  readonly said: string[];
  startled: number;
  eaten: number;
}

function watch(sim: Simulation): Diary {
  const diary: Diary = { moments: [], said: [], startled: 0, eaten: 0 };
  sim.listen({
    moment: (moment) => diary.moments.push(moment),
    says: (text) => diary.said.push(text),
    startle: () => (diary.startled += 1),
    eat: () => (diary.eaten += 1),
  });
  return diary;
}

/** Runs the game until `done` says so or `seconds` have gone by. Returns how long it took, or -1. */
function until(sim: Simulation, seconds: number, done: () => boolean, command: CatCommand = createCommand()): number {
  const start = sim.time;
  while (sim.time - start < seconds) {
    sim.step(STEP, command);
    if (done()) return sim.time - start;
  }
  return -1;
}

function press(sim: Simulation, button: "meow" | "grab" | "swipe" | "sit"): void {
  const command = createCommand();
  command[button] = true;
  sim.step(STEP, command);
}

/** Lets the day go by, cat out of sight in the kitchen, until they are on the sofa and have got as far as `stage`. */
function untilOnSofa(sim: Simulation, stage: "use" | "doze"): number {
  sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
  const human = sim.human!;
  return until(sim, 200, () => human.activity.kind === "station" && human.activity.name === "sofa" && human.activity.stage === stage);
}

/**
 * A cat that springs at the red dot whenever it could, for `seconds` or
 * until `done`. Calls `each` after every step.
 */
function chase(sim: Simulation, seconds: number, done: () => boolean, each?: () => void): number {
  const command = createCommand();
  const start = sim.time;
  let held = 0;
  let rest = 0;
  while (sim.time - start < seconds) {
    if (held <= 0 && rest <= 0 && !sim.controller.jump.active && sim.pounceTarget() === "dot") held = 0.9;
    command.jump = held > 0;
    if (held > 0) {
      held -= STEP;
      if (held <= 0) rest = 1.5;
    }
    rest -= STEP;
    sim.step(STEP, command);
    each?.();
    if (done()) return sim.time - start;
  }
  return -1;
}

const PLAY_LINES = ["What's this, then?", "Look! What's that?", "Ooh. What is it?"];
const POUNCE_LINES = ["So close!", "Nearly!", "Get it!", "Ha! Missed."];
const PLAYED_LINES = ["That's enough for now.", "All gone.", "Good hunting."];
const BORED_LINES = ["Suit yourself.", "No? All right."];
/** In front of the sofa, on the edge of the rug, looking at whoever is sitting on it. */
const BEFORE_SOFA = new THREE.Vector3(-1.2, 0, -0.4);

describe("the walking network", () => {
  it("has clear lines between its points and from each to the places it serves", async () => {
    const sim = await Simulation.create({ human: false });
    const human = (await Simulation.create()).human;
    expect(human).not.toBeNull();
    const nav = human!.nav;
    for (const [a, b] of sim.home.nav.edges) {
      const from = sim.home.nav.nodes[a] as readonly [number, number];
      const to = sim.home.nav.nodes[b] as readonly [number, number];
      expect(nav.clear(from[0], from[1], to[0], to[1]), `${a} to ${b}`).toBeGreaterThan(0.999);
    }
    for (const [name, station] of Object.entries(sim.home.stations)) {
      const node = sim.home.nav.nodes[station.node] as readonly [number, number];
      const stand = station.entry ?? station.position;
      expect(nav.clear(node[0], node[1], stand.x, stand.z), `${station.node} to ${name}`).toBeGreaterThan(0.999);
    }
  });

  it("gets them to within arm's length of every place a cat that has been lifted off something is put down", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const path: THREE.Vector3[] = [];
    expect(sim.home.setDowns.length).toBeGreaterThan(1);
    for (const spot of sim.home.setDowns) {
      // From the desk, where the day starts; from the far end of the kitchen; and from the sofa.
      for (const [x, z] of [[human.position.x, human.position.z], [-3.2, 3.0], [-1.6, -1.6]] as const) {
        const which = `${spot.x}, ${spot.z} from ${x.toFixed(1)}, ${z.toFixed(1)}`;
        const off = human.nav.approach(x, z, spot, 0.42, 1.08, path);
        expect(off, which).toBeLessThan(1.08);
        expect(path.length, which).toBeGreaterThan(0);
        const stand = path[path.length - 1]!;
        expect(Math.hypot(stand.x - spot.x, stand.z - spot.z), which).toBeCloseTo(off, 2);
      }
    }
  });
});

describe("the human", () => {
  it("gets up from the desk and goes to make coffee", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    expect(human.body.sitting).toBeGreaterThan(0.9);
    const coffee = sim.home.stations.coffee;
    const took = until(sim, 70, () => human.activity.kind === "station" && human.activity.name === "coffee" && human.activity.stage === "use");
    expect(took).toBeGreaterThan(0);
    expect(Math.hypot(human.position.x - coffee.position.x, human.position.z - coffee.position.z)).toBeLessThan(0.15);
    // And back again to sit down.
    const back = until(sim, 40, () => human.activity.kind === "station" && human.activity.name === "desk" && human.body.sitting > 0.95);
    expect(back).toBeGreaterThan(0);
  });

  it("comes running when something smashes", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    const vase = sim.props.byTag("tableVase")[0]!;
    sim.props.shatter(vase);
    sim.step(STEP, createCommand());
    expect(diary.moments).toContain("alarm");
    expect(human.alarmed).toBe(true);
    const took = until(sim, 20, () => Math.hypot(human.position.x - vase.home.x, human.position.z - vase.home.z) < 2.2 && human.body.speed < 0.05);
    expect(took).toBeGreaterThan(0);
    until(sim, 6, () => diary.moments.includes("dismay"));
    expect(diary.moments).toContain("dismay");
  });

  it("shoos a cat off the desk that is walking about on it", async () => {
    const sim = await Simulation.create();
    const diary = watch(sim);
    sim.teleport(new THREE.Vector3(5.05, 0.7425, 3.95), -HALF);
    // Strolling along it under their nose. One that stays where it is gets picked up instead: that is played in lift.test.ts.
    const stroll = createCommand();
    stroll.moveX = -0.35;
    const took = until(sim, 8, () => diary.startled > 0, stroll);
    expect(took).toBeGreaterThan(0);
    expect(diary.moments).toContain("scold");
    expect(diary.moments).toContain("shoo");
    expect(diary.moments).not.toContain("lift");
    // The cat has gone, and not through the wall.
    until(sim, 2.5, () => false);
    const cat = sim.catCentre(new THREE.Vector3());
    expect(inZone(sim.level.zones.desk, cat)).toBe(false);
    expect(inZone(sim.level.bounds, cat)).toBe(true);
    // And having glared after it for a moment, they get on with their day.
    const human = sim.human!;
    const over = until(sim, 6, () => human.activity.kind !== "shoo");
    expect(over).toBeGreaterThan(0);
    expect(over).toBeLessThan(3);
  });

  it("puts back what it finds on the floor", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    const remote = sim.props.all.find((prop) => prop.kind === "remote")!;
    // On the floor of the study, where they will see it as they get up.
    sim.props.place(remote, new THREE.Vector3(3.6, 0.02, 2.2), 0.4);
    const took = until(sim, 120, () => diary.moments.includes("tidy"));
    expect(took).toBeGreaterThan(0);
    until(sim, 1, () => false);
    expect(remote.position.distanceTo(remote.home)).toBeLessThan(0.08);
    expect(human.held).toBeNull();
  });

  it("still puts it back if something takes them away from it on the way", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    // Out of the way: this is not about the cat.
    sim.teleport(new THREE.Vector3(5.6, 0, -3.0), 0);
    const remote = sim.props.all.find((prop) => prop.kind === "remote")!;
    sim.props.place(remote, new THREE.Vector3(3.6, 0.02, 2.2), 0.4);
    const carrying = until(sim, 120, () => human.held === remote);
    expect(carrying).toBeGreaterThan(0);
    // A crash in the next room, with the thing in their hand.
    sim.props.shatter(sim.props.byTag("tableVase")[0]!);
    sim.step(STEP, createCommand());
    expect(human.activity.kind).toBe("investigate");
    expect(human.held).toBe(remote);
    // They go and look, and then it goes back where it lives all the same.
    const took = until(sim, 40, () => diary.moments.includes("tidy"));
    expect(took).toBeGreaterThan(0);
    until(sim, 1, () => false);
    expect(human.held).toBeNull();
    expect(remote.held).toBe(false);
    expect(remote.position.distanceTo(remote.home)).toBeLessThan(0.08);
  });

  it("fills the bowl for a cat that asks, and the cat eats", async () => {
    const sim = await Simulation.create();
    const diary = watch(sim);
    const bowl = sim.home.bowl;
    sim.teleport(new THREE.Vector3(bowl.x - 0.3, 0, bowl.z), HALF);
    for (let index = 0; index < 3; index += 1) {
      press(sim, "meow");
      until(sim, 1.2, () => false);
    }
    const took = until(sim, 30, () => sim.bowlFull);
    expect(took).toBeGreaterThan(0);
    expect(diary.moments).toContain("feed");
    // Once they have stood back, dinner.
    until(sim, 4, () => false);
    sim.teleport(new THREE.Vector3(bowl.x, 0, bowl.z - 0.3), 0);
    until(sim, 0.3, () => false);
    press(sim, "grab");
    until(sim, 1, () => diary.eaten > 0);
    expect(diary.eaten).toBe(1);
    until(sim, 5, () => !sim.bowlFull);
    expect(sim.bowlFull).toBe(false);
  });

  it("trips over a cat in the doorway", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    // Something goes in the kitchen; the cat is lying in wait at the study door.
    sim.teleport(new THREE.Vector3(2.95, 0, 1.95), 0);
    sim.noise(new THREE.Vector3(-0.9, 0.9, 3.6), 1, "crash");
    const took = until(sim, 12, () => diary.moments.includes("trip"));
    expect(took).toBeGreaterThan(0);
    expect(human.body.stumble).toBeGreaterThan(0);
  });

  it("gets the red dot out for a cat sitting in front of the sofa, and puts it away when the cat takes no notice", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    expect(untilOnSofa(sim, "use")).toBeGreaterThan(0);
    expect(sim.dot.on).toBe(false);
    sim.teleport(BEFORE_SOFA, -HALF);
    // A moment to notice it there.
    const noticed = until(sim, 4, () => sim.dot.on);
    expect(noticed).toBeGreaterThan(0.8);
    expect(diary.moments).toContain("play");
    expect(PLAY_LINES).toContain(diary.said.at(-1));
    expect(human.mood).toBe("fond");
    until(sim, 1.5, () => false);
    // Still sat where they were, with the hand it comes from held out over their knee; and it is out on the floor in front of them.
    expect(human.body.sitting).toBeGreaterThan(0.9);
    expect(human.body.gesture).toBe("point");
    // It comes from the pointer, which is pinched between the thumb and the first finger: out past the palm.
    const palm = human.body.palm("R", new THREE.Vector3());
    const pinch = human.body.pointerGrip(new THREE.Vector3());
    expect(sim.dot.hand.distanceTo(pinch)).toBeLessThan(0.01);
    expect(pinch.distanceTo(palm)).toBeLessThan(0.1);
    expect(palm.y).toBeGreaterThan(0.6);
    expect(palm.x - human.body.seat!.position.x).toBeGreaterThan(0.2);
    expect(sim.dot.position.x - human.position.x).toBeGreaterThan(0.6);
    expect(sim.dot.position.y).toBeLessThan(0.03);
    // They are watching the cat.
    expect(human.seesCat).toBe(true);

    // The cat sits and looks at it. So much for that.
    const lasted = until(sim, 30, () => !sim.dot.on);
    expect(lasted).toBeGreaterThan(12);
    expect(lasted).toBeLessThan(16);
    expect(BORED_LINES).toContain(diary.said.at(-1));
    expect(sim.dot.pounced).toBe(0);
    expect(human.activity.kind).toBe("station");
    until(sim, 0.5, () => false);
    expect(human.body.gesture).toBe("read");
    // And it stays away for a while, however the cat looks at them.
    expect(until(sim, 6, () => sim.dot.on)).toBe(-1);
  });

  it("keeps the game going for a cat that plays, and has something to say about it", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    expect(untilOnSofa(sim, "use")).toBeGreaterThan(0);
    sim.teleport(BEFORE_SOFA, -HALF);
    expect(until(sim, 4, () => sim.dot.on)).toBeGreaterThan(0);
    const said = diary.said.length;
    let cross = false;
    let stoodUp = false;
    const lasted = chase(sim, 80, () => !sim.dot.on, () => {
      cross ||= human.mood === "cross" || human.mood === "alarmed";
      stoodUp ||= human.body.sitting < 0.9;
    });
    // Well past where it would have ended for a cat that only sat there, and not for ever.
    expect(lasted).toBeGreaterThan(40);
    expect(lasted).toBeLessThan(52);
    expect(sim.dot.pounced).toBeGreaterThanOrEqual(10);
    expect(cross).toBe(false);
    expect(stoodUp).toBe(false);
    const remarks = diary.said.slice(said);
    expect(PLAYED_LINES).toContain(remarks.at(-1));
    const called = remarks.slice(0, -1);
    // Not a word for every spring, and never the same one twice running.
    expect(called.length).toBeGreaterThanOrEqual(4);
    expect(called.length).toBeLessThan(sim.dot.pounced);
    for (const line of called) expect(POUNCE_LINES).toContain(line);
    for (let index = 1; index < called.length; index += 1) expect(called[index]).not.toBe(called[index - 1]);
    for (const moment of ["scold", "shoo", "alarm"] as const) expect(diary.moments).not.toContain(moment);
    // Most of a minute and a half of play: it takes about as long to work out as a test is given unless it asks for more.
  }, 20000);

  it("can be asked for it: a meow in front of the sofa wakes them, and out it comes", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const diary = watch(sim);
    expect(untilOnSofa(sim, "doze")).toBeGreaterThan(0);
    expect(human.dozing).toBe(true);
    // Sitting looking at somebody who is asleep gets a cat nowhere.
    sim.teleport(BEFORE_SOFA, -HALF);
    expect(until(sim, 3, () => sim.dot.on)).toBe(-1);
    press(sim, "meow");
    expect(until(sim, 1, () => sim.dot.on)).toBeGreaterThan(0);
    expect(human.dozing).toBe(false);
    expect(diary.moments.slice(-2)).toEqual(["wake", "play"]);
  });

  it("moves their mouth for as long as it takes to say a thing, and snores with it shut", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    expect(untilOnSofa(sim, "use")).toBeGreaterThan(0);
    sim.teleport(BEFORE_SOFA, -HALF);
    expect(until(sim, 4, () => sim.dot.on)).toBeGreaterThan(0);
    expect(PLAY_LINES).toContain(human.speech?.text);
    expect(human.speaking).toBe(true);
    const said = until(sim, 5, () => !human.speaking);
    expect(said).toBeGreaterThan(0.8);
    expect(said).toBeLessThan(2.2);
    // What they said stays up to be read for a moment after the mouth has stopped.
    expect(human.speech).not.toBeNull();
    const read = until(sim, 5, () => human.speech === null);
    expect(read).toBeGreaterThan(0.9);
    expect(read).toBeLessThan(1.3);
    // Asleep, the snore goes up over their head and nobody is saying it.
    sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
    expect(until(sim, 90, () => human.dozing && human.speech !== null)).toBeGreaterThan(0);
    expect(human.speech?.text).toBe("z z z");
    expect(human.speaking).toBe(false);
  });

  it("puts the red dot away to go and see what a crash was", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    expect(untilOnSofa(sim, "use")).toBeGreaterThan(0);
    sim.teleport(BEFORE_SOFA, -HALF);
    expect(until(sim, 4, () => sim.dot.on)).toBeGreaterThan(0);
    until(sim, 2, () => false);
    sim.noise(new THREE.Vector3(4.6, 0.8, 3.4), 1, "crash");
    until(sim, 0.1, () => false);
    expect(sim.dot.on).toBe(false);
    expect(human.activity.kind).toBe("investigate");
    expect(human.body.gesture).not.toBe("point");
    expect(sim.controller.enthralled).toBe(false);
  });
});
