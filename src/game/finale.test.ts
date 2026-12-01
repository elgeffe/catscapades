import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Prop } from "../world/props";
import { emptyRecord, type StoryRecord } from "./record";
import { Script } from "./script";
import { Simulation } from "./simulation";
import { Tasks, type TaskId } from "./tasks";

/**
 * The finale, played through by a scripted cat: things left poised, the
 * person and the robot vacuum undoing them, and one swat at the mug that
 * sets off whatever is left ready, down whichever way to the food was
 * joined up, to the food in the bowl and the blanket in the sun.
 */

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;
/** Where the cat stands, and which way, to swat the coffee mug off the coffee table. */
const AT_MUG = [-2.05, 0.41, -1.72, 180] as const;

interface Evening {
  readonly sim: Simulation;
  readonly tasks: Tasks;
  readonly ticked: TaskId[];
  readonly beats: string[];
  readonly found: string[];
}

async function evening(keepsake: NonNullable<StoryRecord["choices"]["keepsake"]> = "ribbon"): Promise<Evening> {
  const sim = await Simulation.create({ human: false, level: "home", record: { ...emptyRecord(), choices: { keepsake } } });
  sim.controller.autoRest = false;
  const tasks = new Tasks(sim);
  const ticked: TaskId[] = [];
  const beats: string[] = [];
  const found: string[] = [];
  tasks.onProgress = (task) => {
    if (task.done) ticked.push(task.id);
  };
  tasks.onFind = (find) => found.push(find.id);
  sim.listen({ story: (beat) => beats.push(beat) });
  return { sim, tasks, ticked, beats, found };
}

function play({ sim, tasks }: Evening, at: readonly [number, number, number, number] | null, source: string): void {
  if (at) sim.teleport(new THREE.Vector3(at[0], at[1], at[2]), at[3] * DEGREES);
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
    tasks.update(STEP);
  }
}

function wait(today: Evening, until: () => boolean, most = 60): boolean {
  for (let waited = 0; waited < most; waited += 0.25) {
    if (until()) return true;
    play(today, null, "idle:0.25");
  }
  return until();
}

const sample = { y: 0, normal: new THREE.Vector3() };

/** Slides a thing along what it stands on, one way, to just short of where that runs out. */
function toEdge({ sim }: Evening, prop: Prop, dx: number, dz: number): void {
  const y = prop.home.y;
  let x = prop.home.x;
  let z = prop.home.z;
  for (let step = 0; step < 200; step += 1) {
    if (!sim.physics.groundBelow(x + dx * 0.01, z + dz * 0.01, y + 0.05, y - 0.3, sample)) break;
    x += dx * 0.01;
    z += dz * 0.01;
  }
  sim.props.place(prop, new THREE.Vector3(x - dx * prop.spec.radius * 0.3, y, z - dz * prop.spec.radius * 0.3), prop.homeYaw);
}

function nearestHome({ sim }: Evening, kind: string, x: number, z: number): Prop {
  return sim.props.all.filter((prop) => prop.kind === kind).sort((p, q) => Math.hypot(p.home.x - x, p.home.z - z) - Math.hypot(q.home.x - x, q.home.z - z))[0]!;
}

/**
 * Five things made ready by hand: three of the four along the shelves, which is not a way yet, and
 * the vase on the bookcase and the yarn on the tree, which is.
 */
function poiseFive(today: Evening): void {
  const { sim } = today;
  toEdge(today, nearestHome(today, "book", -2.3, -3.42), 0, 1);
  toEdge(today, sim.props.byTag("sideLamp")[0]!, 1, 0);
  toEdge(today, sim.props.byTag("bookcaseVase")[0]!, 0, 1);
  toEdge(today, sim.props.byTag("tableVase")[0]!, 1, 0);
  sim.props.place(nearestHome(today, "yarn", -1.4, -0.4), new THREE.Vector3(0.88, 1.2, -3.16), 0);
  play(today, null, "idle:1");
}

describe("the finale", () => {
  it("is the house, with the person asleep on the sofa, the vacuum going round and only what was brought home", async () => {
    const today = await evening("feather");
    const { sim, tasks } = today;
    expect(sim.cast.strangers.map((stranger) => stranger.id)).toEqual(["person"]);
    expect(sim.level.movers!.vacuum).toBeDefined();
    const kept = sim.props.byTag("keepsake");
    expect(kept.filter((prop) => prop.position.y > -1).map((prop) => prop.kind)).toEqual(["feather"]);
    expect(sim.bowlFull).toBe(false);
    // Everything, three ways and the bed to begin with; the nap is hidden until the end.
    expect(tasks.tally).toEqual({ done: 0, total: 5 });
    expect(tasks.list.find((task) => task.id === "shelves")?.steps.map((step) => step.id)).toEqual(["books", "lamp", "table", "fruit"]);

    const vacuum = sim.level.movers!.vacuum!;
    const start = vacuum.position.clone();
    play(today, null, "idle:3");
    expect(vacuum.position.distanceTo(start)).toBeGreaterThan(0.5);
  }, 30000);

  it("needs nothing in the bed when nothing came down the mountain", async () => {
    const today = await evening("nothing");
    expect(today.sim.props.byTag("keepsake").every((prop) => prop.position.y < -1)).toBe(true);
    expect(today.tasks.list.find((task) => task.id === "keepsake")?.done).toBe(true);
  }, 30000);

  it("ticks a step for each thing left at the edge, a way when it joins up, and draws dotted lines along each way", async () => {
    const today = await evening();
    const { sim, beats, ticked, tasks } = today;
    play(today, null, "idle:1");
    // Nothing is ready: one faint line from the mug to the first thing on each way, and that is all.
    expect(sim.guides).toHaveLength(3);
    expect(sim.guides.every((guide) => !guide.lit)).toBe(true);

    poiseFive(today);
    expect(beats.filter((beat) => beat.startsWith("poised:")).sort()).toEqual(["poised:books", "poised:lamp", "poised:table", "poised:vase", "poised:yarn"]);
    const shelves = tasks.list.find((task) => task.id === "shelves")!;
    expect(shelves.steps.filter((step) => step.done).map((step) => step.id)).toEqual(["books", "lamp", "table"]);
    expect(shelves.done).toBe(false);
    // The way down the cat tree is joined: its line is ticked and told.
    expect(ticked).toContain("ball");
    expect(beats).toContain("way:joined:ball");
    // Along the shelves as far as the fruit bowl, faint to it; down the tree to the food, all bright; a faint start to the study.
    expect(sim.guides.map((guide) => guide.lit)).toEqual([true, true, true, false, true, true, true, false]);
  }, 30000);

  it("lets a thing pushed up to the edge teeter there, rather than go over", async () => {
    const today = await evening();
    const { beats } = today;
    // On the dining table, behind the vase, pushing it along until it gets to the edge.
    play(today, [-1.3, 0.8, 1.75, 90], "idle:0.6,fwd+slow:0.3,push:3,idle:0.4");
    for (let tries = 0; tries < 6 && !beats.includes("poised:table"); tries += 1) play(today, null, "fwd+slow:0.2,push:0.4,idle:1.2");
    expect(beats).toContain("teeter:table");
    expect(beats).toContain("poised:table");
    expect(today.tasks.list.find((task) => task.id === "shelves")!.steps.find((step) => step.id === "table")!.done).toBe(true);
    expect(today.sim.props.byTag("tableVase")[0]!.position.y).toBeGreaterThan(0.7);
  }, 30000);

  it("is put straight again, one thing at a time, by the person getting up for water", async () => {
    const today = await evening();
    const { sim, beats } = today;
    poiseFive(today);
    const lit = sim.guides.filter((guide) => guide.lit).length;
    expect(wait(today, () => beats.some((beat) => beat.startsWith("tidied:")), 45)).toBe(true);
    const which = beats.find((beat) => beat.startsWith("tidied:"))!.split(":")[1];
    expect(beats).toContain("person:water");
    expect(wait(today, () => !sim.cast.strangers[0]!.busy, 30)).toBe(true);
    // What they put back is not poised any more, and there is one line fewer.
    play(today, null, "idle:0.5");
    expect(sim.guides.filter((guide) => guide.lit).length).toBeLessThan(lit);
    expect(which).toMatch(/books|lamp|vase|yarn|table/);
  }, 60000);

  it("wakes the person with a crash, and they put back more than one thing", async () => {
    const today = await evening();
    const { sim, beats, found } = today;
    poiseFive(today);
    sim.noise(new THREE.Vector3(0, 0.5, 0), 1, "crash");
    play(today, null, "idle:0.5");
    expect(beats).toContain("person:woke");
    expect(found).toContain("woke");
    expect(wait(today, () => beats.filter((beat) => beat.startsWith("tidied:")).length >= 2, 30)).toBe(true);
  }, 60000);

  it("sends the vacuum the other way with a swat", async () => {
    const today = await evening();
    const { sim, beats, found } = today;
    const vacuum = sim.level.movers!.vacuum!;
    play(today, null, "idle:1");
    const heading = vacuum.position.clone();
    play(today, null, "idle:0.2");
    const going = vacuum.position.clone().sub(heading).normalize();
    // Stand just ahead of it, facing it, and swat.
    const at = vacuum.position.clone().addScaledVector(going, 0.35);
    const yaw = Math.atan2(-going.x, -going.z) / DEGREES;
    play(today, [at.x, 0.05, at.z, yaw], "idle:0.3,swipe:0.4,idle:0.4");
    expect(beats).toContain("vacuum:turned");
    expect(found).toContain("turned");
    const before = vacuum.position.clone();
    play(today, null, "idle:0.5");
    expect(vacuum.position.clone().sub(before).normalize().dot(going)).toBeLessThan(0);
  }, 30000);

  it("does not go off, and the mug does not go over, until a way is joined", async () => {
    const today = await evening();
    const { sim, beats } = today;
    // Everything but the last thing on each way.
    toEdge(today, nearestHome(today, "book", -2.3, -3.42), 0, 1);
    toEdge(today, sim.props.byTag("sideLamp")[0]!, 1, 0);
    toEdge(today, sim.props.byTag("tableVase")[0]!, 1, 0);
    toEdge(today, sim.props.byTag("bookcaseVase")[0]!, 0, 1);
    toEdge(today, sim.props.byTag("deskLamp")[0]!, 1, 0);
    play(today, null, "idle:1");
    expect(beats.filter((beat) => beat.startsWith("way:joined"))).toEqual([]);
    const mug = sim.props.byTag("coffeeMug")[0]!;
    play(today, AT_MUG, "idle:0.5,swipe:0.5,idle:0.5,swipe:0.5,idle:2");
    expect(beats).not.toContain("chain:start");
    expect(mug.broken).toBe(false);
    expect(mug.position.y).toBeGreaterThan(0.4);
  }, 30000);

  it("goes all the way through the study, on its own", async () => {
    const today = await evening("nothing");
    const { sim, beats } = today;
    toEdge(today, sim.props.byTag("deskLamp")[0]!, 1, 0);
    toEdge(today, sim.props.byTag("deskMug")[0]!, 0, -1);
    play(today, null, "idle:1");
    expect(beats).toContain("way:joined:study");
    play(today, AT_MUG, "idle:0.5,swipe:0.5,idle:0.5");
    expect(beats).toContain("chain:start");
    expect(wait(today, () => beats.some((beat) => beat.startsWith("chain:done:")), 60)).toBe(true);
    const order = beats.filter((beat) => /^(chain:link|chain:skip|way:short):/.test(beat));
    expect(order).toEqual([
      "way:short:shelves", "chain:skip:books", "chain:skip:lamp", "chain:skip:table", "chain:skip:fruit",
      "way:short:ball", "chain:skip:vase", "chain:skip:yarn",
      "chain:link:deskLamp", "chain:link:desk", "chain:link:food", "chain:link:blanket",
    ]);
    // The mug, the two on the desk, the food and the blanket.
    expect(beats).toContain("chain:done:5");
    expect(sim.bowlFull).toBe(true);
  }, 90000);

  it("goes off with one swat, skips what is not ready, and ends with food in the bowl and the blanket in the sun", async () => {
    const today = await evening("ribbon");
    const { sim, beats, ticked, tasks } = today;
    poiseFive(today);
    // The ribbon goes in the bed, to ride out into the sun with the blanket.
    const ribbon = sim.props.byTag("keepsake").find((prop) => prop.kind === "ribbon")!;
    sim.props.place(ribbon, new THREE.Vector3(-0.55, 0.1, -2.7), 0);
    play(today, null, "idle:0.6");
    expect(ticked).toContain("keepsake");

    play(today, AT_MUG, "idle:0.5,swipe:0.5,idle:0.5");
    expect(beats).toContain("chain:start");
    expect(sim.watching).not.toBeNull();
    expect(wait(today, () => beats.some((beat) => beat.startsWith("chain:done:")), 60)).toBe(true);

    const order = beats.filter((beat) => /^(chain:link|chain:skip|way:short):/.test(beat)).map((beat) => beat.split(":").slice(1).join(":"));
    // Along the shelves as far as it goes, down the tree all the way, and the study never started.
    expect(order.slice(0, 5)).toEqual(["link:books", "link:lamp", "link:table", "short:shelves", "skip:fruit"]);
    expect(order.slice(5, 7)).toEqual(["link:vase", "link:yarn"]);
    expect(order).toEqual(expect.arrayContaining(["short:study", "skip:deskLamp", "skip:desk", "link:keepsake", "link:food", "link:blanket"]));
    expect(beats.some((beat) => beat.startsWith("ball:gathered:"))).toBe(true);
    expect(sim.bowlFull).toBe(true);
    expect(sim.watching).toBeNull();

    // The blanket went into the sun, and the ribbon with it.
    const blanket = sim.props.byTag("blanket")[0]!;
    const sun = sim.level.spots!.sun!;
    expect(Math.hypot(blanket.position.x - sun.x, blanket.position.z - sun.z)).toBeLessThan(0.2);
    expect(ribbon.position.distanceTo(blanket.position)).toBeLessThan(0.4);
    expect(ticked).toContain("everything");
    expect(tasks.list.find((task) => task.id === "nap")?.hidden).toBe(false);

    // And then the last thing on the list: lie down on it, in the sun.
    play(today, [blanket.position.x, 0.1, blanket.position.z, 0], "sit:1.5,sit:4");
    expect(ticked).toContain("nap");
  }, 90000);
});
