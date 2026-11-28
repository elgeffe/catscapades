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

describe("the walking network", () => {
  it("has clear lines between its points and from each to the places it serves", async () => {
    const sim = await Simulation.create({ human: false });
    const human = (await Simulation.create()).human;
    expect(human).not.toBeNull();
    const nav = human!.nav;
    for (const [a, b] of sim.level.nav.edges) {
      const from = sim.level.nav.nodes[a] as readonly [number, number];
      const to = sim.level.nav.nodes[b] as readonly [number, number];
      expect(nav.clear(from[0], from[1], to[0], to[1]), `${a} to ${b}`).toBeGreaterThan(0.999);
    }
    for (const [name, station] of Object.entries(sim.level.stations)) {
      const node = sim.level.nav.nodes[station.node] as readonly [number, number];
      const stand = station.entry ?? station.position;
      expect(nav.clear(node[0], node[1], stand.x, stand.z), `${station.node} to ${name}`).toBeGreaterThan(0.999);
    }
  });
});

describe("the human", () => {
  it("gets up from the desk and goes to make coffee", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    expect(human.body.sitting).toBeGreaterThan(0.9);
    const coffee = sim.level.stations.coffee;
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

  it("shoos the cat off the desk", async () => {
    const sim = await Simulation.create();
    const diary = watch(sim);
    sim.teleport(new THREE.Vector3(4.75, 0.7425, 3.95), -HALF);
    const took = until(sim, 8, () => diary.startled > 0);
    expect(took).toBeGreaterThan(0);
    expect(diary.moments).toContain("scold");
    expect(diary.moments).toContain("shoo");
    // The cat has gone, and not through the wall.
    until(sim, 2.5, () => false);
    const cat = sim.catCentre(new THREE.Vector3());
    expect(inZone(sim.level.zones.desk, cat)).toBe(false);
    expect(inZone(sim.level.bounds, cat)).toBe(true);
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

  it("fills the bowl for a cat that asks, and the cat eats", async () => {
    const sim = await Simulation.create();
    const diary = watch(sim);
    const bowl = sim.level.bowl;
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
});
