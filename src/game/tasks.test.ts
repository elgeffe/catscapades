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
}

async function day(): Promise<Day> {
  const sim = await Simulation.create({ human: false });
  sim.controller.autoRest = false;
  const tasks = new Tasks(sim);
  const ticked: TaskId[] = [];
  tasks.onProgress = (task) => {
    if (task.done) ticked.push(task.id);
  };
  return { sim, tasks, ticked };
}

/** Puts the cat somewhere and plays a script from there. */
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

/**
 * Somebody on the sofa shining the red dot about the floor, and a cat that
 * springs at it whenever it could: until it has done so `times`, or
 * `seconds` are up.
 */
function chase({ sim, tasks }: Day, times: number, seconds: number): void {
  sim.shineDot(new THREE.Vector3(-2.74, 0.79, -1.13), Math.PI / 2);
  const command = createCommand();
  const from = sim.dot.pounced;
  let held = 0;
  let rest = 0;
  for (let time = 0; time < seconds && (sim.dot.pounced - from < times || sim.controller.jump.active); time += STEP) {
    if (held <= 0 && rest <= 0 && !sim.controller.jump.active && sim.pounceTarget() === "dot") held = 0.9;
    command.jump = held > 0;
    if (held > 0) {
      held -= STEP;
      if (held <= 0) rest = 1.5;
    }
    rest -= STEP;
    sim.step(STEP, command);
    tasks.update(STEP);
  }
  sim.shineDot(null);
}

describe("the to-do list", () => {
  it("starts with everything to do and the last task out of sight", async () => {
    const { tasks } = await day();
    expect(tasks.tally).toEqual({ done: 0, total: 19 });
    expect(tasks.get("nap").hidden).toBe(true);
    expect(tasks.finished).toBe(false);
  });

  it("ticks off the mug when it is knocked off the desk", async () => {
    const today = await day();
    play(today, [4.52, 0.7425, 3.8, 90], "idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,swipe:0.6,idle:2");
    expect(today.tasks.get("mug").done).toBe(true);
    expect(today.tasks.get("five").count).toBeGreaterThanOrEqual(1);
  });

  it("can be reached: the top of the fridge by way of the worktop", async () => {
    const today = await day();
    play(today, [0.15, 0, 3.2, 0], "idle:0.3,jump:0.5,idle:1.6,e+jump:0.9,idle:1.8");
    expect(today.tasks.get("fridge").done).toBe(true);
  });

  it("can be reached: the vase on the bookcase by way of the cat tree", async () => {
    const today = await day();
    play(today, [0.85, 0, -2.3, 180], "idle:0.3,s+jump:0.6,idle:1.5,s+jump:0.6,idle:1.5,e+jump:0.8,idle:2.5,swipe:0.6,swipe:0.6,idle:2");
    expect(today.tasks.get("vase").done).toBe(true);
  });

  it("catches the fly it has sprung on", async () => {
    const today = await day();
    // Out on the open floor, a metre in front of the cat's nose.
    today.sim.fly?.perchAt(new THREE.Vector3(0.6, 0.004, 0.6), 30);
    play(today, [0.6, 0, -0.4, 0], "idle:0.3,jump:0.9,idle:2.5");
    expect(today.tasks.get("fly").done).toBe(true);
  });

  it("chases the red dot, and it takes three good springs to have chased it enough", async () => {
    const today = await day();
    const { sim, tasks } = today;
    sim.fly?.perchAt(new THREE.Vector3(6.2, 2.2, 4.4), 600, new THREE.Vector3(-1, 0, 0));
    sim.teleport(new THREE.Vector3(-0.6, 0, -1.0), -90 * DEGREES);
    // Walking after it is not chasing it.
    sim.shineDot(new THREE.Vector3(-2.74, 0.79, -1.13), Math.PI / 2);
    play(today, null, "idle:1.5,fwd:3,idle:1");
    expect(tasks.get("dot").count).toBe(0);
    chase(today, 2, 20);
    expect(tasks.get("dot").count).toBe(2);
    expect(tasks.get("dot").done).toBe(false);
    chase(today, 1, 20);
    expect(tasks.get("dot").done).toBe(true);
    expect(sim.dot.on).toBe(false);
  });

  it("tips the bin with a paw", async () => {
    const today = await day();
    play(today, [1.3, 0, 3.6, 50], "idle:0.3,to1.6_3.85:1.2,swipe:0.7,swipe:0.7,swipe:0.7,idle:1");
    expect(today.tasks.get("bin").done).toBe(true);
  });

  it("gets through the whole day and ends with a nap in the sun", async () => {
    const today = await day();
    const { sim, tasks, ticked } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);

    play(today, [4.52, 0.7425, 3.8, 90], "idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,swipe:0.6,idle:2");
    expect(ticked).toContain("mug");
    // The laptop is warm.
    play(today, [3.3, 0, 3.9, 90], "idle:0.3,e+jump:0.5,idle:1.4,to4.2_3.9+slow:2.5,sit:2.5");
    expect(ticked).toContain("laptop");
    play(today, [0.15, 0, 3.2, 0], "idle:0.3,jump:0.5,idle:1.6,e+jump:0.9,idle:1.8");
    expect(ticked).toContain("fridge");
    play(today, [1.3, 0, 3.6, 50], "idle:0.3,to1.6_3.85:1.2,swipe:0.7,swipe:0.7,swipe:0.7,idle:1");
    expect(ticked).toContain("bin");
    // The fish, out of the kitchen in its teeth.
    play(today, [-0.03, 0.9, 3.86, 72], "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("fish");
    play(today, [0.5, 0, 0, 180], "idle:0.4,grab:0.6");
    expect(ticked).toContain("fish");
    // A sock for the bed.
    play(today, [2.98, 0, -2.95, 90], "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("sock");
    play(today, [-0.55, 0.05, -2.95, 0], "idle:0.4,grab:0.6,idle:1.2");
    expect(ticked).toContain("sock");
    // The mouse for the pillow.
    play(today, [-0.62, 0, -1.3, 90], "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("toyMouse");
    play(today, [5.6, 0.6, -1.7, 90], "idle:0.5,grab:0.6,idle:1.2");
    expect(ticked).toContain("mouse");
    play(today, [-2.62, 0, -1.6, -90], "idle:0.4,scratch:5,idle:0.4");
    expect(ticked).toContain("sofa");
    play(today, [0.85, 0, -2.3, 180], "idle:0.3,s+jump:0.6,idle:1.5,s+jump:0.6,idle:1.5,e+jump:0.8,idle:2.5,swipe:0.6,swipe:0.6,idle:2");
    expect(ticked).toContain("vase");
    // The fly, come down on the floor in the middle of the room.
    sim.fly?.perchAt(new THREE.Vector3(0.6, 0.004, 0.6), 30);
    play(today, [0.6, 0, -0.4, 0], "idle:0.3,jump:0.9,idle:2.5");
    expect(ticked).toContain("fly");
    // The red dot, while somebody on the sofa has the patience to point it.
    sim.teleport(new THREE.Vector3(-0.6, 0, -1.0), -90 * DEGREES);
    chase(today, 3, 30);
    expect(ticked).toContain("dot");
    // What the human makes of it all. (Being told not to, with them there to do the telling, is played in nudge.test.ts;
    // and being stroked on their lap, and biting the hand that does it, in fuss.test.ts.)
    sim.humanMoment("alarm");
    sim.humanMoment("trip");
    sim.humanMoment("defy");
    expect(ticked).toContain("alarm");
    expect(ticked).toContain("trip");
    expect(ticked).toContain("dare");
    // One hand down its back is not a fuss. Three are.
    sim.humanMoment("stroke");
    sim.humanMoment("stroke");
    expect(tasks.get("fuss").count).toBe(2);
    expect(ticked).not.toContain("fuss");
    sim.humanMoment("stroke");
    sim.humanMoment("nip");
    expect(ticked).toContain("fuss");
    expect(ticked).toContain("nip");
    // Being put down where they meant to put it is not getting away. Getting away is. (Played, with them there to do the picking up, in lift.test.ts.)
    sim.humanMoment("lift");
    sim.humanMoment("putdown");
    expect(ticked).not.toContain("escape");
    sim.humanMoment("lift");
    sim.humanMoment("slip");
    expect(ticked).toContain("escape");

    // Two to go, and the nap is on the list already; it cannot be had before it is.
    expect(tasks.get("nap").hidden).toBe(false);
    expect(tasks.tally.total).toBe(20);
    play(today, [-0.55, 0.05, -2.7, 30], "idle:0.3,sit:1.5,sit:4.5");
    expect(tasks.get("nap").done).toBe(true);
    expect(finished).toBe(true);
    expect(tasks.finished).toBe(true);
  });

  it("does not count a nap in the shade", async () => {
    const today = await day();
    const { tasks } = today;
    tasks.get("nap").hidden = false;
    play(today, [1.0, 0, 1.5, 0], "idle:0.3,sit:1.5,sit:4.5");
    expect(tasks.get("nap").done).toBe(false);
  });
});
