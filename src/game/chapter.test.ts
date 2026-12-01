import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { LevelId } from "../world/levels";
import { Script } from "./script";
import { Simulation } from "./simulation";
import { Tasks, type TaskId } from "./tasks";

/**
 * The first chapter, played through by a scripted cat: finding its feet in
 * the flat before anybody is up, the garden, and the street. (The flat
 * itself, with its twenty things to do, is played in `tasks.test.ts`.)
 */

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;

interface Day {
  readonly sim: Simulation;
  readonly tasks: Tasks;
  readonly ticked: TaskId[];
}

async function day(level: LevelId): Promise<Day> {
  const sim = await Simulation.create({ human: false, level });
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

/** Stands the cat a little way off something, facing it from the side given (degrees: the way the cat will be looking). */
function facing(prop: { position: THREE.Vector3 }, heading: number, off: number, y: number): readonly [number, number, number, number] {
  const yaw = heading * DEGREES;
  return [prop.position.x - Math.sin(yaw) * off, y, prop.position.z - Math.cos(yaw) * off, heading];
}

describe("finding its feet", () => {
  it("shows one thing to do at a time, and the next when that is done", async () => {
    const { tasks } = await day("tutorial");
    expect(tasks.tally).toEqual({ done: 0, total: 1 });
    expect(tasks.current?.id).toBe("out");
    expect(tasks.current?.hints.length).toBeGreaterThan(0);
  });

  it("is in the flat, with nobody else up and nothing buzzing about", async () => {
    const sim = await Simulation.create({ level: "tutorial" });
    expect(sim.human).toBeNull();
    expect(sim.fly).toBeNull();
  });

  it("does not count what is done out of turn", async () => {
    const today = await day("tutorial");
    play(today, null, "meow:0.5,idle:0.5");
    expect(today.tasks.get("meow").count).toBe(0);
    expect(today.tasks.current?.id).toBe("out");
  });

  it("can be got through from getting out of bed to lying down again", async () => {
    const today = await day("tutorial");
    const { sim, tasks, ticked } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);

    play(today, null, "idle:0.3,n:1.6,idle:0.3");
    expect(ticked).toEqual(["out"]);
    // A trot is not a run.
    play(today, [0.5, 0, -1.8, 0], "idle:0.3,n:0.8,idle:0.5");
    expect(ticked).not.toContain("run");
    play(today, [0.5, 0, -1.8, 0], "idle:0.3,n+run:1.3,idle:0.6");
    expect(ticked).toContain("run");
    play(today, [-2.7, 0, -1.0, -90], "idle:0.3,w+jump:0.5,idle:1.8");
    expect(ticked).toContain("up");
    play(today, [-2.05, 0.41, -1.6, 180], "idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,idle:2");
    expect(ticked).toContain("table");
    play(today, [0.85, 0, -2.3, 180], "idle:0.3,s+jump:0.6,idle:1.5,s+jump:0.6,idle:1.5");
    expect(ticked).toContain("tree");
    play(today, [0.64, 0.06, -2.9, 180], "idle:0.4,scratch:2.5,idle:0.4");
    expect(ticked).toContain("claws");
    play(today, [-0.3, 0, -2.2, 0], "idle:0.3,jump:0.9,idle:2");
    expect(ticked).toContain("pounce");
    // The pounce that did that also sent the mouse flying, and that was not the picking up of it.
    expect(ticked).not.toContain("carry");
    const mouse = sim.props.byTag("toyMouse")[0]!;
    play(today, facing(mouse, 90, 0.32, 0), "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("toyMouse");
    expect(ticked).toContain("carry");
    play(today, [-0.55, 0.05, -2.95, 0], "idle:0.4,grab:0.6,idle:1.2");
    expect(ticked).toContain("bed");
    play(today, null, "meow:0.6");
    expect(ticked).toContain("meow");
    expect(finished).toBe(false);
    play(today, null, "sit:1.5,sit:3");
    expect(ticked).toContain("lie");
    expect(finished).toBe(true);
    expect(tasks.tally).toEqual({ done: 11, total: 11 });
  });
});

describe("the garden", () => {
  it("has somebody in it, working at the garden table, and a fly", async () => {
    const sim = await Simulation.create({ level: "garden" });
    expect(sim.human).not.toBeNull();
    expect(sim.fly).not.toBeNull();
    expect(sim.human?.activity.kind).toBe("station");
  });

  it("is in the sun out on the lawn and in the shade behind the shed", async () => {
    const { sim } = await day("garden");
    expect(sim.sunlit(new THREE.Vector3(0, 0.2, 0))).toBe(true);
    expect(sim.sunlit(new THREE.Vector3(-3.9, 0.2, -3.2))).toBe(false);
  });

  it("can be got through, and ends at the side gate", async () => {
    const today = await day("garden");
    const { sim, tasks, ticked } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    expect(tasks.tally).toEqual({ done: 0, total: 11 });

    // Up onto the potting bench, and from there onto the roof of the shed.
    play(today, [-5.3, 0, -2.2, 180], "idle:0.3,s+jump:0.5,idle:1.6,s+jump:0.9,idle:1.8");
    expect(ticked).toContain("shed");
    play(today, [-2.5, 0, -0.95, 180], "idle:0.4,scratch:3,idle:0.4");
    expect(ticked).toContain("tree");
    // Along the wall, with a paw for each pot.
    for (const pot of sim.props.byTag("wallPot").slice(0, 3)) {
      play(today, facing(pot, 90, 0.33, 0.5), "idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,idle:1.6");
    }
    expect(ticked).toContain("pots");
    play(today, [-2.6, 0.75, 4.31, 90], "idle:0.3,to-2.05_4.31+slow:2.5,sit:2.5");
    expect(ticked).toContain("laptop");
    // A sausage, off the table and away down the garden with it.
    play(today, [5.58, 0.82, 3.7, 90], "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("sausage");
    expect(ticked).not.toContain("sausage");
    play(today, [0, 0, 0, 180], "idle:0.4,grab:0.6");
    expect(ticked).toContain("sausage");
    const gnome = sim.props.byTag("gnome")[0]!;
    play(today, facing(gnome, 90, 0.36, 0), "idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,swipe:0.6,idle:2");
    expect(ticked).toContain("gnome");
    sim.fly?.perchAt(new THREE.Vector3(0, 0.004, 1.0), 30);
    play(today, [0, 0, 0, 0], "idle:0.3,jump:0.9,idle:2.5");
    expect(ticked).toContain("fly");
    const sock = sim.props.byTag("sock")[0]!;
    play(today, facing(sock, 90, 0.32, 0), "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("sock");
    play(today, [6.2, 0.05, 0.5, 0], "idle:0.4,grab:0.6,idle:1.2");
    expect(ticked).toContain("sock");
    const can = sim.props.byTag("wateringCan")[0]!;
    play(today, facing(can, 60, 0.4, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:1");
    expect(ticked).toContain("can");
    expect(can.spilt).toBe(true);
    // Two to go, and the gate is on the list. Going through it before it was would have done nothing.
    expect(tasks.get("gate").hidden).toBe(false);
    play(today, [3.1, 0, 0.25, 90], "idle:0.3,e+jump:0.5,idle:1.5,sit:2.5");
    expect(ticked).toContain("basket");
    sim.humanMoment("scold");
    sim.humanMoment("scold");
    expect(ticked).not.toContain("scold");
    sim.humanMoment("scold");
    expect(ticked).toContain("scold");
    expect(finished).toBe(false);
    play(today, [-6.2, 0, 4.65, -90], "idle:0.3,w:1.2,idle:0.3");
    expect(ticked).toContain("gate");
    expect(finished).toBe(true);
  });

  it("does not count going through the gate before there is any reason to", async () => {
    const today = await day("garden");
    play(today, [-6.2, 0, 4.65, -90], "idle:0.3,w:1.2,idle:0.3");
    expect(today.tasks.get("gate").done).toBe(false);
    // And there is a way back.
    play(today, null, "e:1.5");
    expect(today.sim.cat.centre(new THREE.Vector3()).x).toBeGreaterThan(-7);
  });
});

describe("the street", () => {
  it("has nobody in it", async () => {
    const sim = await Simulation.create({ level: "street" });
    expect(sim.human).toBeNull();
    expect(sim.fly).toBeNull();
    expect(sim.level.bowl).toBeNull();
  });

  it("can be got through, and ends asleep in the back of the van", async () => {
    const today = await day("street");
    const { sim, tasks, ticked } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    expect(tasks.tally).toEqual({ done: 0, total: 9 });

    for (const bin of sim.props.byTag("bin")) {
      play(today, facing(bin, 180, 0.5, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:1.2");
    }
    expect(ticked).toContain("bins");
    // Half the wall is not the wall.
    play(today, [-9.3, 0.6, -3.2, 90], "idle:0.3,e:2,idle:0.3");
    expect(ticked).not.toContain("wall");
    play(today, null, "e:4,idle:0.3");
    expect(ticked).toContain("wall");
    // Bonnet, then roof.
    play(today, [5.2, 0, -2.3, 180], "idle:0.3,s+jump:0.5,idle:1.6,s+jump:0.9,idle:1.8");
    expect(ticked).toContain("car");
    // Along the workbench at the back of the garage, with a paw for whatever is next.
    for (let round = 0; round < 8 && !tasks.get("shelves").done; round += 1) {
      const next = sim.props.byTag("shelf").filter((prop) => !prop.fallen).sort((p, q) => p.position.x - q.position.x)[0];
      if (!next) break;
      play(today, facing(next, 90, 0.34, 0.9), "idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,idle:1.6");
    }
    expect(ticked).toContain("shelves");
    const slipper = sim.props.byTag("slipper")[0]!;
    play(today, facing(slipper, 180, 0.34, 0), "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("slipper");
    play(today, [0.4, 0.012, 7.0, 0], "idle:0.4,grab:0.6,idle:1.2");
    expect(ticked).toContain("slipper");
    play(today, [-5.4, 0, 7.75, 180], "idle:0.3,s+jump:0.9,idle:2");
    expect(ticked).toContain("slide");
    // The ball, batted across the grass until it is in the sand.
    const ball = sim.props.byTag("ball")[0]!;
    const pit = new THREE.Vector3(0.4, 0, 7.2);
    for (let round = 0; round < 10 && !tasks.get("ball").done; round += 1) {
      const heading = Math.atan2(pit.x - ball.position.x, pit.z - ball.position.z) / DEGREES;
      play(today, facing(ball, heading, 0.36, 0), "idle:0.3,swipe:0.6,idle:2");
    }
    expect(ticked).toContain("ball");
    play(today, [-3.15, 0, 8.05, 90], "idle:0.4,scratch:3,idle:0.4");
    expect(ticked).toContain("bench");
    // The van is on the list by now, and not before.
    expect(tasks.get("van").hidden).toBe(false);
    const sandwich = sim.props.byTag("sandwich")[0]!;
    play(today, facing(sandwich, 0, 0.36, 0.48), "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("sandwich");
    play(today, [0, 0, 4.2, 0], "idle:0.4,grab:0.6");
    expect(ticked).toContain("sandwich");
    expect(finished).toBe(false);
    play(today, [-6.0, 1.09, -0.5, 90], "idle:0.3,sit:1.5,sit:4.5");
    expect(ticked).toContain("van");
    expect(finished).toBe(true);
  });

  it("can be got into the back of the van from the road, by way of the tail lift", async () => {
    const today = await day("street");
    play(today, [-1.6, 0, -0.75, -90], "idle:0.3,w+jump:0.5,idle:1.6,w+jump:0.6,idle:1.8,w:0.6");
    const at = today.sim.cat.centre(new THREE.Vector3());
    expect(at.x).toBeLessThan(-3.4);
    expect(today.sim.catGround).toBeGreaterThan(0.9);
  });
});
