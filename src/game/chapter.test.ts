import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { LevelId } from "../world/levels";
import { Script } from "./script";
import { Simulation } from "./simulation";
import { Tasks, type TaskId } from "./tasks";

/**
 * The first chapter, played through by a scripted cat: the gym before
 * anybody is up, the garden, and the street. (The flat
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

describe("the cat gym", () => {
  it("shows one thing to do at a time, and the next when that is done", async () => {
    const { tasks } = await day("tutorial");
    expect(tasks.tally).toEqual({ done: 0, total: 1 });
    expect(tasks.current?.id).toBe("out");
    expect(tasks.current?.hints.length).toBeGreaterThan(0);
  });

  it("has nobody else in it and nothing buzzing about", async () => {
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

  it("asks for a held jump to cross the long gap: a tap will not do it", async () => {
    const today = await day("tutorial");
    const { sim } = today;
    const at = new THREE.Vector3();
    // On the red block, looking along the wall at the blue one.
    play(today, [4.2, 0.9, -3.4, -90], "idle:0.3,w+jump:0.12,idle:1.6");
    sim.cat.locomotion.centre(at);
    // Wherever a tap took it, it was not across.
    expect(at.x).toBeGreaterThan(2.2);
    play(today, [4.2, 0.9, -3.4, -90], "idle:0.3,w+jump:1.4,idle:1.6");
    sim.cat.locomotion.centre(at);
    expect(at.x).toBeLessThan(2.0);
    expect(at.x).toBeGreaterThan(0.9);
    expect(at.y).toBeCloseTo(0.8, 1);
  });

  it("can be got round, from getting out of bed to lying down again", async () => {
    const today = await day("tutorial");
    const { sim, tasks, ticked } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);

    play(today, null, "idle:0.3,e:1.8,idle:0.3");
    expect(ticked).toEqual(["out"]);
    // A trot is not a run.
    play(today, null, "e:0.8,idle:0.5");
    expect(ticked).not.toContain("run");
    play(today, [-3, 0, 3, 90], "idle:0.3,e+run:1.3,idle:0.6");
    expect(ticked).toContain("run");
    // Up the three steps, a tap for each.
    play(today, [4.2, 0, 3.5, 180], "idle:0.3,s+jump:0.3,idle:1.2,s+jump:0.3,idle:1.2,s+jump:0.3,idle:1.2");
    expect(ticked).toContain("steps");
    // From platform to platform, and onto the red block in the corner.
    play(today, null, "s+jump:0.7,idle:1.4,s+jump:0.7,idle:1.4");
    expect(ticked).not.toContain("hop");
    play(today, null, "s+jump:0.7,idle:1.4");
    expect(ticked).toContain("hop");
    // The long one.
    play(today, null, "w+jump:1.4,idle:1.6");
    expect(ticked).toContain("leap");
    // Up the wall, a shelf at a time.
    play(today, null, "w+jump:0.8,idle:1.5");
    expect(ticked).not.toContain("shelf");
    play(today, null, "w+jump:0.8,idle:1.5");
    expect(ticked).toContain("shelf");
    // Down, and along the beam.
    play(today, null, "n+jump:0.5,idle:1.5");
    expect(sim.cat.locomotion.centre(new THREE.Vector3()).y).toBeLessThan(0.1);
    play(today, [0.9, 0, 0.6, -90], "idle:0.3,w+jump:0.4,idle:1.2,w:0.8");
    expect(ticked).not.toContain("beam");
    play(today, null, "w:3.2,idle:0.3");
    expect(ticked).toContain("beam");
    play(today, [1.9, 0, 1.75, 180], "idle:0.4,scratch:2.5,idle:0.4");
    expect(ticked).toContain("claws");
    // Up on the end of the bench, and a paw for each tin.
    play(today, [-4.25, 0, 0.7, 180], "idle:0.3,s+jump:0.4,idle:1.3");
    for (let tin = 0; tin < 3 && !ticked.includes("swat"); tin += 1) play(today, null, "s:0.45,idle:0.3,swipe:0.6,swipe:0.6,swipe:0.6,idle:1");
    expect(ticked).toContain("swat");
    play(today, [-2.4, 0, -2.9, 0], "idle:0.3,jump:0.9,idle:2");
    expect(ticked).toContain("pounce");
    // The pounce that did that also sent the mouse flying, and that was not the picking up of it.
    expect(ticked).not.toContain("carry");
    const mouse = sim.props.byTag("toyMouse")[0]!;
    play(today, facing(mouse, 90, 0.32, 0), "idle:0.3,grab:0.8");
    expect(sim.carried?.kind).toBe("toyMouse");
    expect(ticked).toContain("carry");
    play(today, [-4.1, 0.05, 2.75, 0], "idle:0.4,grab:0.6,idle:1.2");
    expect(ticked).toContain("bed");
    play(today, null, "meow:0.6");
    expect(ticked).toContain("meow");
    expect(finished).toBe(false);
    play(today, null, "sit:1.5,sit:3");
    expect(ticked).toContain("lie");
    expect(finished).toBe(true);
    expect(tasks.tally).toEqual({ done: 14, total: 14 });
  });
});

describe("the garden", () => {
  it("has somebody in it, working at the garden table, and a bird", async () => {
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

  it("has a bird that sees a cat coming at a walk, and not one that creeps", async () => {
    const today = await day("garden");
    const bird = today.sim.fly!;
    expect(bird.kind).toBe("bird");
    const spot = new THREE.Vector3(1, 0.004, -2);
    bird.perchAt(spot, 60);
    play(today, [1, 0, 2, 180], "idle:0.3,s:2.5");
    // Long gone, and up out of reach.
    expect(bird.state).toBe("perched");
    expect(bird.position.y).toBeGreaterThan(1.5);
    expect(today.sim.pounceTarget()).toBeNull();

    bird.perchAt(spot, 60);
    play(today, [1, 0, 2, 180], "idle:0.3,s+sneak:6.2,idle:0.3");
    expect(bird.position.distanceTo(spot)).toBeLessThan(0.01);
    expect(today.sim.pounceTarget()).toBe("fly");
  });

  it("lets go of a bird it has caught, which is not seen again for a while", async () => {
    const today = await day("garden");
    const bird = today.sim.fly!;
    let caught = 0;
    today.sim.listen({ catch: () => (caught += 1) });
    bird.perchAt(new THREE.Vector3(1, 0.004, -2), 60);
    let eaten = false;
    play(today, [1, 0, -0.9, 180], "idle:0.5,jump:0.9,idle:1.2");
    expect(caught).toBe(1);
    for (let tenth = 0; tenth < 50; tenth += 1) {
      play(today, null, "idle:0.1");
      eaten ||= today.sim.controller.eating > 0;
    }
    // Nothing is eaten.
    expect(eaten).toBe(false);
    expect(bird.state).toBe("away");
    expect(bird.about).toBe(false);
  });

  it("has a bird that comes down to the lawn of its own accord, and goes up again", async () => {
    const today = await day("garden");
    const bird = today.sim.fly!;
    let down = false;
    let up = false;
    // The cat out of the way, round the side of the house.
    today.sim.teleport(new THREE.Vector3(-6, 0, 4.6), 0);
    for (let second = 0; second < 60 && !(down && up); second += 1) {
      play(today, null, "idle:1");
      if (bird.state !== "perched") continue;
      if (bird.position.y < 0.1) down = true;
      else if (down) up = true;
    }
    expect(down).toBe(true);
    expect(up).toBe(true);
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
    // Crept up on from the far side of the lawn, and sprung at from a cat's length off.
    sim.fly?.perchAt(new THREE.Vector3(1, 0.004, -2), 60);
    play(today, [1, 0, 0.5, 180], "idle:0.3,s+sneak:3,idle:0.2,jump:0.9,idle:2.5");
    expect(ticked).toContain("bird");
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
    // The gate is shut: over the fence instead, from the shed roof along the board on top of it, once next door's cat
    // has been stared off it, and down the far side of the gate.
    play(today, [-6.1, 2.05, -4.0, -90], "idle:0.4,w+jump:0.3,idle:1.5,to-6.94_-1.7:4,puff:9,idle:1");
    play(today, null, "to-6.94_4.65:8,idle:0.4,w:0.8,idle:0.3,w+jump:0.3,idle:1.5,w:1");
    expect(ticked).toContain("gate");
    expect(finished).toBe(true);
  });

  it("does not count being past the gate before there is any reason to, and has a way back", async () => {
    const today = await day("garden");
    // The gate is shut: walking at it gets nowhere.
    play(today, [-6.2, 0, 4.65, -90], "idle:0.3,w:1.2,idle:0.3");
    expect(today.sim.cat.centre(new THREE.Vector3()).x).toBeGreaterThan(-7);
    // In the passage beyond it, before it is on the list: nothing.
    play(today, [-7.7, 0, 4.65, 90], "idle:0.5");
    expect(today.tasks.get("gate").done).toBe(false);
    // And back up: onto the bin, onto the top of the gate, and down into the garden.
    play(today, null, "to-7.5_4.65:1.5,w:0.5,idle:0.3,w+jump:0.4,idle:1.5,e:1.4,idle:0.3,e+jump:0.4,idle:1.5");
    expect(today.sim.cat.locomotion.chest.y).toBeGreaterThan(1.9);
    play(today, null, "e:0.4,e+jump:0.4,idle:1.5");
    expect(today.sim.cat.centre(new THREE.Vector3()).x).toBeGreaterThan(-6.9);
    expect(today.sim.cat.locomotion.chest.y).toBeLessThan(0.5);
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
