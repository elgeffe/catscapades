/**
 * The street's three puzzles, each played through by a scripted cat in the
 * headless simulation: the removal men's sandwich (had back when he is
 * minding it, got once the bins have sent him to look), the van (whose
 * floor is out of reach but for the tail lift), and the dog tied up at the
 * gap into the playground (bought off with the sandwich, or run at until it
 * lies down).
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand } from "../cat/controller";
import type { Dog } from "../cast/dog";
import { Script } from "./script";
import { Simulation } from "./simulation";
import { Tasks, type TaskId } from "./tasks";

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;

interface Day {
  readonly sim: Simulation;
  readonly tasks: Tasks;
  readonly ticked: TaskId[];
  readonly beats: string[];
}

async function day(): Promise<Day> {
  const sim = await Simulation.create({ human: false, level: "street" });
  sim.controller.autoRest = false;
  const tasks = new Tasks(sim);
  const ticked: TaskId[] = [];
  const beats: string[] = [];
  tasks.onProgress = (task) => {
    if (task.done && !ticked.includes(task.id)) ticked.push(task.id);
  };
  sim.listen({ story: (beat) => beats.push(beat) });
  return { sim, tasks, ticked, beats };
}

function play({ sim, tasks }: Day, at: readonly [number, number, number, number] | null, source: string): void {
  if (at) sim.teleport(new THREE.Vector3(at[0], at[1], at[2]), at[3] * DEGREES);
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
    tasks.update(STEP);
  }
}

/** Lets time go by with the cat doing nothing until something is so; false if it never was. */
function until({ sim, tasks }: Day, seconds: number, test: () => boolean): boolean {
  const idle = createCommand();
  for (let waited = 0; waited < seconds; waited += STEP) {
    if (test()) return true;
    sim.step(STEP, idle);
    tasks.update(STEP);
  }
  return test();
}

/** Stands the cat a little way off something, facing it from the side given (degrees: the way the cat will be looking). */
function facing(prop: { position: THREE.Vector3 }, heading: number, off: number, y: number): readonly [number, number, number, number] {
  const yaw = heading * DEGREES;
  return [prop.position.x - Math.sin(yaw) * off, y, prop.position.z - Math.cos(yaw) * off, heading];
}

const dogOf = (sim: Simulation): Dog => sim.cast.dogs.find((one) => one.id === "dog")!;

/** A bin knocked over in the front garden, for the noise. */
function tipABin(today: Day): void {
  const bin = today.sim.props.byTag("bin")[0]!;
  play(today, facing(bin, 180, 0.5, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:0.6");
}

describe("the removal men's sandwich", () => {
  it("is not to be had from under his nose", async () => {
    const today = await day();
    const { sim, beats, ticked } = today;
    const sandwich = sim.props.byTag("sandwich")[0]!;
    play(today, facing(sandwich, 0, 0.36, 0.48), "idle:0.3,grab:0.8,idle:1");
    // Shooed off before it gets there, or had back after.
    expect(beats.some((beat) => beat === "shoo:eater" || beat === "sandwich:seen")).toBe(true);
    expect(sim.carried).toBeNull();
    expect(ticked).not.toContain("sandwich");
  });

  it("can be got while he has gone to see what knocked the bins over", async () => {
    const today = await day();
    const { sim, beats, ticked, tasks } = today;
    tipABin(today);
    expect(until(today, 2, () => beats.includes("sandwich:away"))).toBe(true);
    expect(tasks.get("sandwich").steps.find((step) => step.id === "away")?.done).toBe(true);
    const sandwich = sim.props.byTag("sandwich")[0]!;
    play(today, facing(sandwich, 0, 0.36, 0.48), "idle:0.3,grab:0.8,idle:0.3,n+run:2,idle:0.5");
    expect(beats).not.toContain("sandwich:seen");
    expect(beats).toContain("sandwich:stolen");
    expect(ticked).toContain("sandwich");
  });
});

describe("the removal van", () => {
  it("is too high to jump into from the road", async () => {
    const today = await day();
    play(today, [-1.6, 0, -0.75, -90], "idle:0.3,w+jump:0.5,idle:1.6,w+jump:0.6,idle:1.8,w:0.6");
    expect(today.sim.catGround).toBeLessThan(1.3);
  });

  it("is got into by riding the tail lift up, and slept in", async () => {
    const today = await day();
    const { sim, tasks, ticked } = today;
    // Everything else done, so that the nap is on the list.
    const snapshot = tasks.snapshot();
    tasks.restore({ ...snapshot, tasks: snapshot.tasks.map((task) => (task.id === "van" ? task : { ...task, done: true, hidden: false })) });
    play(today, [-1.4, 0, -0.75, -90], "idle:0.3,w:1.2,idle:0.3");
    expect(sim.catGround).toBeLessThan(0.2);
    expect(until(today, 16, () => sim.catGround > 1.4)).toBe(true);
    // Off the lift into the back of the van, and right down the far end of it.
    play(today, null, "w:2.6,idle:0.4,sit:1.5,sit:4.5");
    expect(sim.catGround).toBeGreaterThan(1.4);
    expect(ticked).toContain("van");
  });
});

describe("the dog at the gap into the playground", () => {
  it("will not let a cat walk in past it", async () => {
    const today = await day();
    const { sim, beats } = today;
    play(today, [-2.1, 0, 2.7, 0], "idle:0.3,n:3,idle:1");
    expect(beats).toContain("bark:dog");
    expect(sim.catGround).toBeLessThan(0.1);
    expect(sim.cat.locomotion.chest.z).toBeLessThan(3.8);
  });

  it("can be bought off with the sandwich, after which the cat walks in", async () => {
    const today = await day();
    const { sim, beats, ticked, tasks } = today;
    tipABin(today);
    expect(until(today, 2, () => beats.includes("sandwich:away"))).toBe(true);
    const sandwich = sim.props.byTag("sandwich")[0]!;
    play(today, facing(sandwich, 0, 0.36, 0.48), "idle:0.3,grab:0.8");
    expect(sim.carried).toBe(sandwich);
    // Across the road with it to the dog, and put down in front of it.
    play(today, [-2.1, 0, 1.9, 0], "idle:0.3,n:0.6,idle:0.3,grab:0.5,idle:1");
    expect(beats).toContain("dog:fed");
    expect(ticked).toContain("sandwich");
    expect(tasks.get("ball").steps.find((step) => step.id === "dog")?.done).toBe(true);
    play(today, [-2.1, 0, 2.7, 0], "idle:0.3,n:3,idle:1");
    expect(sim.cat.locomotion.chest.z).toBeGreaterThan(4.5);
    // The ball, batted across the grass until it is in the sand.
    const ball = sim.props.byTag("ball")[0]!;
    const pit = new THREE.Vector3(0.4, 0, 7.2);
    for (let round = 0; round < 10 && !tasks.get("ball").done; round += 1) {
      const heading = Math.atan2(pit.x - ball.position.x, pit.z - ball.position.z) / DEGREES;
      play(today, facing(ball, heading, 0.36, 0), "idle:0.3,swipe:0.6,idle:2");
    }
    expect(ticked).toContain("ball");
    expect(tasks.get("ball").way).toBe("fed");
  });

  it("lies down for a while once it has gone for the cat enough times", async () => {
    const today = await day();
    const { sim, beats } = today;
    const dog = dogOf(sim);
    for (let round = 0; round < 8 && !beats.includes("dog:tired"); round += 1) {
      play(today, [-2.1, 0, 1.6, 0], "idle:0.3,n:1.5,idle:2.5");
    }
    expect(beats).toContain("dog:tired");
    expect(dog.busy).toBe(true);
    play(today, [-2.1, 0, 2.7, 0], "idle:0.3,n:3,idle:1");
    expect(sim.cat.locomotion.chest.z).toBeGreaterThan(4.5);
    // And gets up again later.
    expect(until(today, 20, () => beats.includes("dog:up"))).toBe(true);
  });
});
