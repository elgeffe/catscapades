/**
 * The garden's two puzzles, each played through by a scripted cat in the
 * headless simulation: the sausages (had back when seen, got while the
 * person is looking the other way, or handed down to a cat that sits and
 * stares), and the way past the shut side gate (along the fence, past next
 * door's cat).
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand } from "../cat/controller";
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

async function day(human = true): Promise<Day> {
  const sim = await Simulation.create({ human, level: "garden" });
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

/** Lets time go by with the cat sat out of the way until something is so; false if it never was. */
function until({ sim, tasks }: Day, seconds: number, test: () => boolean): boolean {
  const idle = createCommand();
  for (let waited = 0; waited < seconds; waited += STEP) {
    if (test()) return true;
    sim.step(STEP, idle);
    tasks.update(STEP);
  }
  return test();
}

const cooking = (sim: Simulation): boolean => {
  const activity = sim.human?.activity;
  return activity?.kind === "station" && activity.name === "coffee" && activity.stage === "use";
};

describe("the garden's sausages", () => {
  it("are had straight back from a cat they can see with one", async () => {
    const today = await day();
    const { sim, beats, ticked } = today;
    // Out of the way on the far side of the lawn until they are at the barbecue.
    sim.teleport(new THREE.Vector3(-3, 0, -3), 0);
    expect(until(today, 90, () => cooking(sim))).toBe(true);
    // Up on the table by the plate, with them a pace away and looking at it.
    play(today, [5.62, 0.82, 3.72, 90], "idle:0.3,grab:0.6,idle:1.5");
    expect(beats).toContain("sausage:seen");
    expect(sim.carried).toBeNull();
    expect(ticked).not.toContain("sausage");
  });

  it("are handed down to a cat that sits at their feet while they cook, and looks at them", async () => {
    const today = await day();
    const { sim, beats, ticked, tasks } = today;
    sim.teleport(new THREE.Vector3(-3, 0, -3), 0);
    expect(until(today, 90, () => cooking(sim))).toBe(true);
    const human = sim.human!;
    play(today, [human.position.x + 0.1, 0, human.position.z - 0.75, 0], "idle:0.3,sit:0.2,idle:6");
    expect(beats).toContain("sausage:given");
    expect(ticked).toContain("sausage");
    expect(tasks.get("sausage").way).toBe("given");
    expect(sim.record.choices.sausage).toBe("given");
  });

  it("can be got while they have gone to see what that crash was", async () => {
    const today = await day();
    const { sim, beats, ticked, tasks } = today;
    sim.teleport(new THREE.Vector3(-3, 0, -3), 0);
    expect(until(today, 90, () => cooking(sim))).toBe(true);
    // A flowerpot off the far end of the wall: they go to look.
    const pot = sim.props.byTag("wallPot")[0]!;
    sim.props.shatter(pot);
    expect(until(today, 3, () => beats.includes("sausage:away"))).toBe(true);
    // Give them time to get over to it: a cat that turns up on the table under their nose is seen first.
    until(today, 3, () => false);
    play(today, [5.62, 0.82, 3.72, 90], "idle:0.2,grab:0.6,idle:0.3,s+jump:0.3,idle:1,s+run:2.5,idle:0.5");
    expect(beats).not.toContain("sausage:seen");
    expect(beats).toContain("sausage:stolen");
    expect(ticked).toContain("sausage");
    expect(tasks.get("sausage").way).toBe("stolen");
  });
});

describe("the side gate", () => {
  /** A day in the garden with everything else on the page done, so that the last line is showing. */
  async function lastLine(): Promise<Day> {
    const today = await day(false);
    const snapshot = today.tasks.snapshot();
    today.tasks.restore({ ...snapshot, tasks: snapshot.tasks.map((task) => (task.id === "gate" ? task : { ...task, done: true, hidden: false })) });
    expect(today.tasks.get("gate").hidden).toBe(false);
    return today;
  }

  it("has next door's cat on the board along the fence, who will not be walked past", async () => {
    const today = await lastLine();
    const { sim, beats, tasks } = today;
    // Off the shed roof onto the board along the top of the west fence.
    play(today, [-6.1, 2.05, -4.0, -90], "idle:0.4,w+jump:0.3,idle:1.5");
    expect(tasks.get("gate").steps.find((step) => step.id === "board")?.done).toBe(true);
    // Straight at her: she will not have it, and a cat that pushes on past ends up off the fence.
    const her = sim.cast.cats.find((cat) => cat.id === "neighbour")!;
    play(today, null, "n:4,idle:1");
    expect(beats).toContain("neighbour:lashed");
    const after = sim.cat.locomotion.chest;
    expect(after.y < 1.5 || after.z < her.position.z).toBe(true);
    expect(sim.record.choices.neighbour).toBeUndefined();
  });

  it("is got past along the fence, once next door's cat has been stared off it", async () => {
    const today = await lastLine();
    const { sim, beats, ticked, tasks } = today;
    play(today, [-6.1, 2.05, -4.0, -90], "idle:0.4,w+jump:0.3,idle:1.5");
    // Up to her, stopping short, and made big at her until she goes.
    play(today, null, "to-6.94_-1.7:4,puff:9,idle:1");
    expect(beats).toContain("neighbour:faced");
    expect(sim.record.choices.neighbour).toBe("faced");
    // On to the gate, round on the top of it, and down into the passage.
    play(today, null, "to-6.94_4.65:8,idle:0.4,w:0.8,idle:0.3,w+jump:0.3,idle:1.5,w:1");
    expect(ticked).toContain("gate");
    expect(tasks.get("gate").way).toBe("faced");
  });

  it("is shown the way by next door's cat once she has been brought a sausage", async () => {
    const today = await lastLine();
    const { sim, beats, ticked, tasks } = today;
    play(today, [-6.1, 2.05, -4.0, -90], "idle:0.4,w+jump:0.3,idle:1.5");
    // A sausage, put down on the board in front of her (as if carried up and dropped there).
    const her = sim.cast.cats.find((cat) => cat.id === "neighbour")!;
    const sausage = sim.props.byTag("sausage")[0]!;
    sim.props.place(sausage, new THREE.Vector3(-6.94, 1.87, her.position.z - 0.35), 1.6);
    play(today, null, "idle:1");
    expect(beats).toContain("neighbour:friends");
    expect(sim.record.choices.neighbour).toBe("friends");
    // She goes on ahead along the board, and the cat after her.
    play(today, null, "to-6.94_4.65:10,idle:0.4,w:0.8,idle:0.3,w+jump:0.3,idle:1.5,w:1");
    expect(ticked).toContain("gate");
    expect(tasks.get("gate").way).toBe("friends");
  });
});
