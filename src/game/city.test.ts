import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { LevelId } from "../world/levels";
import { emptyRecord, type StoryRecord } from "./record";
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
  readonly found: string[];
}

async function day(level: LevelId, record?: StoryRecord): Promise<Day> {
  const sim = await Simulation.create({ human: false, level, record });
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

function facing(prop: { position: THREE.Vector3 }, heading: number, off: number, y: number): readonly [number, number, number, number] {
  const yaw = heading * DEGREES;
  return [prop.position.x - Math.sin(yaw) * off, y, prop.position.z - Math.cos(yaw) * off, heading];
}

/** Lets time go by, with the cat doing nothing, until something is so; false if it never was. */
function wait(today: Day, until: () => boolean, most = 60): boolean {
  for (let waited = 0; waited < most; waited += 0.25) {
    if (until()) return true;
    play(today, null, "idle:0.25");
  }
  return until();
}

describe("the market", () => {
  it("has people in it, none of whom is the cat's", async () => {
    const { sim, tasks } = await day("market");
    expect(sim.human).toBeNull();
    expect(sim.cast.strangers.map((stranger) => stranger.id)).toEqual(["fishmonger", "customer", "greengrocer", "florist", "regular", "tourist", "busker"]);
    expect(sim.cast.cats).toHaveLength(1);
    expect(sim.cast.flocks[0]?.birds).toHaveLength(7);
    // The way up and out is not on the list to begin with.
    expect(tasks.tally).toEqual({ done: 0, total: 8 });
    expect(tasks.get("up").hidden).toBe(true);
    expect(tasks.found).toEqual({ found: 0, total: 6 });
  });

  it("can be got through by a cat that steals the fish", async () => {
    const today = await day("market");
    const { sim, tasks, ticked, beats } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    const fishmonger = sim.cast.stranger("fishmonger");
    const greengrocer = sim.cast.stranger("greengrocer");
    const regular = sim.cast.stranger("regular");

    // Out from behind the van and into the street, through the pigeons.
    play(today, null, "idle:0.5,n+slow:0.6,idle:0.3");
    expect(ticked).toEqual([]);
    // Round by the bench and into the pigeons from the far side.
    play(today, [1.5, 0, 0.6, -90], "idle:0.5,w:1.6,idle:0.2");
    expect(ticked).toEqual(["where", "pigeons"]);
    // They went up from under a cat that came from the east, so they went west, over the fish: and he is looking at them.
    expect(fishmonger.distracted).toBeGreaterThan(3);

    // The fish. Nothing is written under the line until the cat has been to look.
    const line = tasks.get("bigFish");
    const ice = sim.props.byTag("ice")[0]!;
    const fish = sim.props.byTag("bigFish")[0]!;
    play(today, facing(ice, 180, 0.5, 0), "idle:0.3");
    expect(line.near).toBe(true);
    // His bucket goes over, and he comes round the end of the table to see to it.
    wait(today, () => fishmonger.distracted === 0);
    play(today, facing(ice, 180, 0.5, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:0.3");
    expect(fishmonger.busy).toBe(true);
    play(today, facing(fish, 90, 0.45, 0.83), "idle:0.3,grab:0.8");
    expect(sim.carried).toBe(fish);
    expect(line.steps.map((step) => step.done)).toEqual([true, false]);
    expect(line.done).toBe(false);
    // Down, along under the canopies, and into the alley.
    play(today, null, "n+jump:0.5,idle:1.2,to1_-3.4+run:3,to1_-6.5+run:2.5,idle:0.5");
    expect(sim.carried).toBe(fish);
    expect(ticked).toContain("bigFish");
    expect(line.text).toBe("Stole the big fish");
    expect(line.way).toBe("stolen");
    expect(sim.record.choices.fish).toBe("stolen");
    // Word goes down the row.
    expect(greengrocer.wary).toBeGreaterThan(1);
    play(today, null, "grab:0.6,idle:0.4");

    // Breakfast, from somebody who thinks it has not had any for a week.
    expect(wait(today, () => regular.seated)).toBe(true);
    play(today, [5.7, 0, 2.1, 0], "idle:0.3,sit:1.2,meow:1,meow:1,idle:1.5");
    expect(beats).toContain("fed:regular");
    expect(ticked).toContain("fedBy");

    // The lettuce crate.
    play(today, [-3.6, 0.3, 3.7, 90], "fwd+slow:0.1,idle:0.3,sit:1.5,sit:4.5");
    expect(ticked).toContain("crate");

    // The oranges, while the man whose oranges they are is over the way with his crates.
    expect(wait(today, () => greengrocer.position.z > 1.5)).toBe(true);
    for (let round = 0; round < 12 && !tasks.get("oranges").done; round += 1) {
      const next = sim.props.byTag("tower").filter((prop) => !prop.fallen && prop.position.y > 0.8).sort((p, q) => p.position.x - q.position.x)[0];
      if (!next) break;
      expect(wait(today, () => greengrocer.position.z > 1.5 && !greengrocer.busy)).toBe(true);
      play(today, [next.position.x - 0.36, 0.83, next.position.z, 90], "idle:0.2,swipe:0.5,swipe:0.5,idle:0.8");
    }
    expect(ticked).toContain("oranges");

    // In front of the flowers, where somebody is taking a photograph of them.
    play(today, [7.6, 0, -1.3, 0], "idle:0.3,sit:1");
    expect(wait(today, () => beats.includes("photo"), 20)).toBe(true);
    expect(ticked).toContain("photo");

    // That is six: the way out is on the list now.
    expect(tasks.get("up").hidden).toBe(false);
    expect(finished).toBe(false);

    // The awning, with somebody under it.
    const awning = tasks.get("awning");
    expect(wait(today, () => regular.seated)).toBe(true);
    const hook = sim.level.spots!.hook!;
    play(today, [hook.x - 0.42, 0, hook.z, 90], "idle:0.3,scratch:3.5,idle:0.4");
    expect(beats).toContain("awning:down:on");
    expect(awning.steps.every((step) => step.done)).toBe(true);
    expect(ticked).toContain("awning");
    // It is wound up again before long.
    const sheet = sim.level.movers!.awning!;
    expect(sheet.position.y).toBeLessThan(-0.5);
    expect(wait(today, () => sheet.position.y === 0, 30)).toBe(true);

    // Up the fire escape.
    play(today, [10.3, 0, -2.9, 0], "idle:0.3,n+jump:0.5,idle:1.4,n+jump:0.7,idle:1.6,n+jump:0.9,idle:1.8,n+jump:0.9,idle:1.8,n+jump:0.9,idle:1.8,n:0.5");
    expect(sim.catGround).toBeGreaterThan(3);
    expect(ticked).toContain("up");
    expect(finished).toBe(true);
  }, 40000);

  it("goes another way for a cat that asks nicely", async () => {
    const today = await day("market");
    const { sim, tasks, ticked, beats } = today;
    const fish = sim.props.byTag("bigFish")[0]!;
    const customer = sim.cast.stranger("customer");
    const greengrocer = sim.cast.stranger("greengrocer");
    // Sat at the feet of the fishmonger's best customer, looking up.
    play(today, [customer.position.x + 0.75, 0, customer.position.z, -90], "idle:0.3,sit:5.5,idle:0.5");
    expect(beats).toContain("fish:given");
    expect(ticked).toContain("bigFish");
    const line = tasks.get("bigFish");
    expect(line.text).toBe("Was given the big fish. Naturally.");
    expect(line.steps.every((step) => step.done)).toBe(true);
    expect(sim.record.choices.fish).toBe("given");
    // It is on the cobbles in front of the cat.
    expect(fish.position.y).toBeLessThan(0.3);
    expect(fish.position.distanceTo(sim.cat.centre(new THREE.Vector3()))).toBeLessThan(1);
    // And nobody along the row minds it on their stall after that.
    expect(greengrocer.friendly).toBe(true);
    expect(wait(today, () => greengrocer.position.z < -3 && !greengrocer.busy)).toBe(true);
    play(today, [-3.6, 0.83, -2.9, 90], "fwd+slow:0.1,idle:2.5");
    expect(beats.filter((beat) => beat === "shoo:greengrocer")).toEqual([]);
    // Having been given it, it cannot also be stolen.
    play(today, facing(fish, 0, 0.4, 0), "idle:0.3,grab:0.8,to1_-3.4+run:4,to1_-6.5+run:2.5");
    expect(sim.record.choices.fish).toBe("given");
    expect(line.way).toBe("given");
  }, 40000);

  it("has a fishmonger who wants his fish back, if he sees it go", async () => {
    const today = await day("market");
    const { sim, tasks, beats } = today;
    const fish = sim.props.byTag("bigFish")[0]!;
    const fishmonger = sim.cast.stranger("fishmonger");
    // Up on his table under his nose: seen off, and nothing taken.
    play(today, facing(fish, 90, 0.45, 0.83), "idle:0.6");
    expect(beats).toContain("shoo:fishmonger");
    // Taken from the front of the stall while he watches, and then sat on in the middle of the street.
    wait(today, () => !fishmonger.busy && fishmonger.distracted === 0 && sim.controller.spooked <= 0, 10);
    play(today, [fish.home.x, 0, fish.home.z + 0.9, 180], "idle:0.2");
    sim.teleport(new THREE.Vector3(fish.home.x - 0.45, 0.83, fish.home.z), Math.PI / 2);
    play(today, null, "grab:0.5");
    expect(sim.carried).toBe(fish);
    expect(beats).toContain("fish:seen");
    // Sat under his own canopy with it, where no gull will come: he comes round the end of the table for it.
    play(today, [-5.2, 0, -1.85, 0], "idle:6");
    expect(beats).toContain("fish:lost");
    expect(beats).not.toContain("fish:taken");
    expect(sim.carried).toBeNull();
    expect(wait(today, () => fish.position.distanceTo(fish.home) < 0.1, 10)).toBe(true);
    expect(tasks.get("bigFish").steps.some((step) => step.done)).toBe(false);
    expect(wait(today, () => !fishmonger.busy && fishmonger.position.distanceTo(fishmonger.post.position) < 0.1, 20)).toBe(true);
  }, 40000);

  it("has a gull that takes a fish carried across open ground, and not one carried under cover", async () => {
    const today = await day("market");
    const { sim, beats } = today;
    const fish = sim.props.byTag("bigFish")[0]!;
    const fishmonger = sim.cast.stranger("fishmonger");
    const gull = sim.cast.gulls[0]!;
    fishmonger.distracted = 60;
    play(today, facing(fish, 90, 0.45, 0.83), "idle:0.3,grab:0.8");
    expect(sim.carried).toBe(fish);
    // Under the canopy with it, for as long as it likes.
    play(today, [-6, 0, -2.0, 90], "idle:4");
    expect(gull.taken).toBe(0);
    expect(sim.carried).toBe(fish);
    // Out in the middle of the street.
    play(today, [-6, 0, 0.6, 90], "idle:4");
    expect(beats).toContain("gull:took:gull");
    expect(sim.carried).toBeNull();
    expect(wait(today, () => beats.includes("gull:dropped:gull"), 12)).toBe(true);
    expect(fish.position.distanceTo(fish.home)).toBeLessThan(0.1);
  }, 40000);

  it("only counts the awning when there is somebody under it", async () => {
    const today = await day("market");
    const { sim, tasks, ticked, beats } = today;
    const regular = sim.cast.stranger("regular");
    const sheet = sim.level.movers!.awning!;
    const hook = sim.level.spots!.hook!;
    const line = tasks.get("awning");
    expect(line.near).toBe(false);
    expect(wait(today, () => !regular.seated && !regular.busy && regular.position.x > 8)).toBe(true);
    play(today, [hook.x - 0.42, 0, hook.z, 90], "idle:0.3,scratch:3.5,idle:0.4");
    expect(beats).toContain("awning:down:empty");
    expect(line.near).toBe(true);
    expect(line.steps.map((step) => [step.id, step.done])).toEqual([["under", false], ["hook", true]]);
    expect(ticked).not.toContain("awning");
    // Wound up again, and sat under again: this time it counts.
    expect(wait(today, () => sheet.position.y === 0 && regular.seated)).toBe(true);
    play(today, [hook.x - 0.42, 0, hook.z, 90], "idle:0.3,scratch:3.5,idle:0.4");
    expect(ticked).toContain("awning");
  }, 40000);

  it("has things in it that are on no list", async () => {
    const today = await day("market");
    const { sim, tasks, found, beats } = today;
    const greengrocer = sim.cast.stranger("greengrocer");
    const florist = sim.cast.stranger("florist");
    const busker = sim.cast.stranger("busker");
    const spots = sim.level.spots!;
    const zones = sim.level.zones;
    const middle = (name: string): THREE.Vector3 => zones[name]!.min.clone().add(zones[name]!.max).multiplyScalar(0.5);

    const box = middle("box");
    play(today, [box.x, 0.02, box.z, 90], "idle:0.3,sit:2");
    expect(found).toEqual(["box"]);

    // The scales, while he is over the way.
    expect(wait(today, () => greengrocer.position.z > 1.5 && !greengrocer.busy)).toBe(true);
    const scales = middle("scales");
    play(today, [scales.x, zones.scales!.min.y + 0.08, scales.z, 0], "fwd+slow:0.05,idle:0.3,sit:2");
    expect(found).toContain("scales");

    play(today, [busker.position.x, 0, busker.position.z - 1.4, 0], "fwd+slow:0.05,idle:0.3,meow:1.2,meow:1.2,meow:1.2,idle:0.3");
    expect(found).toContain("busker");

    // Just outside what the dog's rope will reach, sat down.
    const anchor = spots.dogAnchor!;
    play(today, [anchor.x, 0, anchor.z - 1.9, 0], "idle:0.5,sit:3.5");
    expect(found).toContain("terrier");

    // The flowers, three times.
    for (let round = 0; round < 3; round += 1) {
      expect(wait(today, () => !florist.busy)).toBe(true);
      const bucket = sim.props.byTag("flowers")[round]!;
      play(today, facing(bucket, 180, 0.5, 0), "fwd+slow:0.05,idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:1.5");
      expect(wait(today, () => florist.busy, 6)).toBe(true);
    }
    expect(wait(today, () => beats.includes("florist:gave"), 15)).toBe(true);
    expect(found).toContain("flowers");
    // Every bucket is stood up again.
    expect(wait(today, () => !florist.busy)).toBe(true);
    for (const bucket of sim.props.byTag("flowers")) expect(bucket.position.distanceTo(bucket.home)).toBeLessThan(0.1);

    // The old cat by the cheese: woken, blinked at, and followed.
    const tabby = sim.cast.cat("tabby");
    expect(tabby.awake).toBe(false);
    play(today, [spots.tabby!.x - 1.6, 0, spots.tabby!.z + 0.9, 110], "idle:0.3,meow:1");
    expect(tabby.awake).toBe(true);
    expect(wait(today, () => tabby.standing, 8)).toBe(true);
    play(today, null, "sit:1,blink:3.5");
    expect(beats).toContain("standoff:friends:tabby");
    expect(sim.record.friends).toEqual(["tabby"]);
    expect(sim.record.name).toBe(1);
    expect(wait(today, () => tabby.state === "lead", 5)).toBe(true);
    play(today, null, "to2.2_-3.2:5,to1_-5.2:4,to1.2_-6:3");
    expect(wait(today, () => found.includes("backdoor"), 25)).toBe(true);

    // None of it was needed for anything.
    expect(tasks.found).toEqual({ found: 6, total: 6 });
    expect(tasks.get("up").hidden).toBe(true);
  }, 60000);
});

/** The heading from the cat to a point, in the degrees `play` takes. */
function towards(sim: Simulation, point: THREE.Vector3): number {
  const centre = sim.cat.centre(new THREE.Vector3());
  return Math.atan2(point.x - centre.x, point.z - centre.z) / DEGREES;
}

/** Turns the cat where it stands to look at something. */
function turnTo(today: Day, point: THREE.Vector3): void {
  const centre = today.sim.cat.centre(new THREE.Vector3());
  play(today, [centre.x, today.sim.player.ground, centre.z, towards(today.sim, point)], "idle:0.2");
}

/** Over the street and over the line, as far as the third roof. */
function overTheLine(today: Day): void {
  const { sim, beats } = today;
  play(today, null, "idle:0.5,e:3.4,idle:0.2,e+jump:0.7,idle:1.5");
  expect(beats).not.toContain("line:clear");
  for (const peg of sim.props.byTag("peg")) play(today, [peg.position.x - 0.36, 0, 0, 90], "idle:0.3,swipe:0.5,swipe:0.5,idle:0.8");
  play(today, [0.6, 0, 0, 90], "idle:0.3,e+slow:9,idle:0.5");
}

describe("the rooftops", () => {
  it("have two people, some pigeons and a tom on them", async () => {
    const { sim, tasks } = await day("rooftops");
    expect(sim.cast.strangers.map((stranger) => stranger.id)).toEqual(["trumpeter", "sunbather"]);
    expect(sim.cast.cats.map((cat) => cat.id)).toEqual(["tom"]);
    expect(tasks.tally).toEqual({ done: 0, total: 7 });
    expect(tasks.get("hills").hidden).toBe(true);
    expect(tasks.found).toEqual({ found: 0, total: 6 });
  });

  it("can be got across by a cat that stares the tom down", async () => {
    const today = await day("rooftops");
    const { sim, tasks, ticked, beats } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    const tom = sim.cast.cats[0]!;
    const spots = sim.level.spots!;

    // The street first: a run at it, and a long jump.
    play(today, null, "idle:0.5,e:3.4,idle:0.2,e+jump:0.7,idle:1.5");
    expect(ticked).toEqual(["cross"]);

    // The line cannot be walked with a duvet on it.
    const line = tasks.get("line");
    play(today, [0.6, 0, 0, 90], "idle:0.3,e+slow:5,idle:0.3");
    expect(sim.cat.centre(new THREE.Vector3()).x).toBeLessThan(2.4);
    expect(line.near).toBe(true);
    expect(line.steps.map((step) => step.done)).toEqual([false, false]);
    // The pegs come off, and it goes.
    for (const peg of sim.props.byTag("peg")) play(today, [peg.position.x - 0.36, 0, 0, 90], "idle:0.3,swipe:0.5,swipe:0.5,idle:0.8");
    expect(beats).toContain("line:clear");
    expect(line.steps.map((step) => step.done)).toEqual([true, false]);
    expect(sim.level.movers!.duvet!.present).toBe(false);
    // The hatch of the loft is still tied.
    expect(sim.level.movers!.hatch!.present).toBe(true);
    play(today, [0.6, 0, 0, 90], "idle:0.3,e+slow:9,idle:0.5");
    expect(ticked).toEqual(["cross", "line"]);
    expect(sim.level.movers!.hatch!.present).toBe(false);
    expect(tasks.get("loft").steps.map((step) => step.done)).toEqual([true, false]);

    // In at the pigeons' front door.
    const loft = spots.loftFront!;
    play(today, [loft.x, 0, loft.z, 90], "idle:0.3,e+slow:3,idle:0.3");
    expect(ticked).toContain("loft");

    // Dinner: seen, then heard, then patient.
    const dinner = tasks.get("dinner");
    const glass = spots.skylight!;
    play(today, [glass.x, glass.y + 0.02, glass.z, 0], "fwd+slow:0.1,idle:0.3,sit:1.8");
    expect(dinner.steps.map((step) => step.done)).toEqual([true, false, false]);
    play(today, null, "meow:1.2");
    expect(dinner.steps.map((step) => step.done)).toEqual([true, true, false]);
    // Nobody can open a skylight with a cat sat on it.
    play(today, null, "idle:6");
    expect(dinner.done).toBe(false);
    play(today, null, "n:1.1,idle:5.5");
    expect(beats).toContain("dinner:invited");
    expect(ticked).toContain("dinner");

    // His place in the sun cannot be had while he still wants it.
    const sun = spots.sun!;
    play(today, [7.1, 0, 5.2, 0], "idle:0.5");
    expect(wait(today, () => tom.standing, 30)).toBe(true);
    // Nose to nose, and bigger than him for as long as it takes.
    turnTo(today, tom.position);
    play(today, null, "puff:9,idle:0.5");
    expect(beats).toContain("standoff:faced:tom");
    expect(beats).toContain("tom:beaten");
    expect(tasks.get("tom").text).toBe("Stared the ginger tom off his own roof");
    expect(sim.record.choices.tom).toBe("beaten");
    expect(ticked).toContain("tom");
    play(today, [sun.x, 0, sun.z, 180], "fwd+slow:0.1,idle:0.3,sit:1.2,sit:5.5");
    expect(ticked).toContain("sun");

    // Six done: there is one more thing on the list than there was.
    expect(tasks.get("hills").hidden).toBe(false);
    expect(finished).toBe(false);

    // Up the crate, the staging and the tank.
    play(today, [7.3, 0, 9.4, 90], "idle:0.3,e+jump:0.3,idle:1,e+jump:0.3,idle:1.2,e:0.5,e+jump:0.3,idle:1.5");
    expect(ticked).toContain("high");
    // And off the top of it, along the back of the hoarding, towards the hills.
    play(today, null, "to9.9_9.75:1.5,idle:0.3,n+jump:0.5,idle:1.5");
    play(today, null, "n:1.6,idle:0.5");
    expect(ticked).toContain("hills");
    expect(finished).toBe(true);
  }, 90000);

  it("go another way for a cat that brings the tom somebody's lunch", async () => {
    const today = await day("rooftops");
    const { sim, tasks, ticked, beats } = today;
    const tom = sim.cast.cats[0]!;
    const spots = sim.level.spots!;
    overTheLine(today);
    expect(ticked).toEqual(["cross", "line"]);

    // His place in the sun, while he still thinks it is his: he comes to say so, and it is not kept.
    const sun = spots.sun!;
    play(today, [sun.x + 0.3, 0, sun.z + 0.3, 180], "fwd+slow:0.1,idle:0.3,sit:1.2,sit:6");
    expect(ticked).not.toContain("sun");
    expect(beats).toContain("standoff:begin:tom");
    // Blinking at him is cheek.
    turnTo(today, tom.position);
    play(today, null, "sit:1,blink:3");
    expect(tom.warmth).toBe(0);
    // Away, then, and back with the sandwich off the table in the garden.
    const lunch = sim.props.byTag("lunch")[0]!;
    play(today, [7, 0, 1, 90], "idle:5");
    // (He saw it off, and it took a moment to get its nerve back.)
    expect(beats).toContain("standoff:fled:tom");
    play(today, [lunch.position.x - 0.42, lunch.position.y - 0.03, lunch.position.z, 90], "fwd+slow:0.1,idle:0.3,grab:0.8");
    expect(sim.carried).toBe(lunch);
    play(today, null, "n+jump:0.5,idle:1.2,to7.1_3.2:3,to7.1_5.6:3,idle:0.5");
    expect(sim.carried).toBe(lunch);
    wait(today, () => tom.standing || Math.hypot(tom.position.x - sim.player.centre.x, tom.position.z - sim.player.centre.z) < 2.2, 30);
    // Put down in front of him.
    play(today, null, "grab:0.6,idle:1");
    expect(beats).toContain("tom:fed");
    expect(beats).not.toContain("tom:beaten");
    expect(tom.outcome).toBe("friends");
    expect(tasks.get("tom").text).toBe("Paid the ginger tom in sandwich");
    expect(sim.record.choices.tom).toBe("fed");
    expect(sim.record.friends).toContain("tom");
    // And now there is room in the sun for two.
    play(today, [sun.x, 0, sun.z, 180], "fwd+slow:0.1,idle:0.3,sit:1.2,sit:5.5");
    expect(ticked).toContain("sun");
  }, 90000);

  it("have things on them that are on no list", async () => {
    const today = await day("rooftops");
    const { sim, tasks, found, beats } = today;
    const spots = sim.level.spots!;
    const trumpeter = sim.cast.stranger("trumpeter");
    // Three wrong notes.
    play(today, [trumpeter.position.x + 1.3, 0, trumpeter.position.z - 0.6, -60], "idle:0.3,meow:1.5,meow:1.5");
    expect(found).toEqual([]);
    play(today, null, "meow:1.5");
    expect(found).toEqual(["trumpet"]);
    // The aerial is as good as a scratching post, and somebody a floor down was watching the football.
    play(today, [spots.aerial!.x - 0.42, 0, spots.aerial!.z, 90], "idle:0.3,scratch:1.5,idle:1.2");
    expect(beats).toContain("aerial:leant");
    expect(found).toEqual(["trumpet", "aerial"]);
    // Over the street: the towel, and the chimney.
    play(today, [spots.towel!.x, 0.03, spots.towel!.z, 180], "fwd+slow:0.1,idle:0.3,sit:1.2,sit:3.2");
    expect(found).toEqual(["trumpet", "aerial", "towel"]);
    const stack = sim.level.zones.stack!;
    play(today, [(stack.min.x + stack.max.x) / 2, stack.min.y + 0.1, (stack.min.z + stack.max.z) / 2, 90], "fwd+slow:0.1,idle:1.8");
    expect(found).toEqual(["trumpet", "aerial", "towel", "soot"]);
    // And up on the loft, where the pigeons were going to sit.
    const roost = sim.level.zones.loftTop!;
    play(today, [(roost.min.x + roost.max.x) / 2, roost.min.y + 0.08, (roost.min.z + roost.max.z) / 2, 90], "fwd+slow:0.1,idle:0.3,sit:1.8");
    expect(found).toEqual(["trumpet", "aerial", "towel", "soot", "roost"]);
    // None of it is needed to get on.
    expect(tasks.tally.done).toBeLessThan(2);
  }, 60000);

  it("can be fallen off, by running at an edge or jumping at nothing, and never by walking", async () => {
    const today = await day("rooftops");
    const { sim, found, beats } = today;
    const rescued: string[] = [];
    sim.listen({ rescue: (why) => rescued.push(why) });
    const centre = (): THREE.Vector3 => sim.cat.centre(new THREE.Vector3());
    // Walked at the edge of the street, and crept at it: it stops.
    play(today, [-8.6, 0, 0, 90], "idle:0.6,e:3,e+sneak:1.5,idle:0.3");
    expect(rescued).toEqual([]);
    expect(centre().x).toBeLessThan(-7);
    expect(centre().y).toBeGreaterThan(0);
    // A proper jump from there gets over, as it did before.
    play(today, null, "e+jump:0.7,idle:1.5");
    expect(centre().x).toBeGreaterThan(-5.5);
    expect(rescued).toEqual([]);
    // Run flat out at a low wall: that is what the wall is for.
    play(today, [-3, 0, 0, 180], "idle:0.6,s:0.4,s+run:2.2,idle:1");
    expect(rescued).toEqual([]);
    // Run flat out back at the street, where there is no wall: over it goes, and back it is put.
    play(today, [-3, 0, 0, -90], "idle:0.6");
    const safe = centre();
    play(today, null, "w:0.4,w+run:2.2,idle:2.5");
    expect(beats).toContain("fell");
    expect(rescued).toEqual(["fell"]);
    expect(found).toEqual(["drop"]);
    // Where it last had its feet under it: on this roof, and not at the start of the place.
    expect(centre().y).toBeGreaterThan(0);
    expect(centre().distanceTo(safe)).toBeLessThan(4.5);
    // And a jump off the top of the low wall, out over the street behind, at nothing at all.
    play(today, [-3, 0.3, -3.89, 180], "idle:0.8");
    expect(rescued).toEqual(["fell"]);
    play(today, null, "s+jump:0.6,idle:3");
    expect(rescued).toEqual(["fell", "fell"]);
    expect(centre().y).toBeGreaterThan(0);
  }, 60000);
});

describe("the night shift", () => {
  /** Stands the cat in the torchlight, three metres down the beam, once the warden is out in the street with room in front of them. */
  function intoTheBeam(today: Day): void {
    const warden = today.sim.cast.wardens[0]!;
    const from = warden.stranger.position;
    today.sim.teleport(new THREE.Vector3(-13, 0, 8.8), 0);
    expect(wait(today, () => warden.state === "beat" && from.x > -8 && from.x < 5 && Math.abs(from.z) < 0.6, 120)).toBe(true);
    today.sim.teleport(new THREE.Vector3(from.x + Math.sin(warden.beamYaw) * 3, 0, from.z + Math.cos(warden.beamYaw) * 3), warden.beamYaw + Math.PI);
  }

  it("has a warden, a cook, a man waiting for a tram, and no tom unless he was asked", async () => {
    const { sim, tasks } = await day("night");
    expect(sim.cast.strangers.map((stranger) => stranger.id)).toEqual(["warden", "cook", "umbrella"]);
    expect(sim.cast.wardens).toHaveLength(1);
    expect(sim.cast.cats).toHaveLength(0);
    expect(sim.level.night).toBe(true);
    expect(tasks.tally).toEqual({ done: 0, total: 5 });
    expect(tasks.get("box").hidden).toBe(true);
    expect(tasks.found).toEqual({ found: 0, total: 4 });
  });

  it("can be got through: three dinners, the tram, the torch, and a box", async () => {
    const today = await day("night");
    const { sim, tasks, ticked, beats } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    const warden = sim.cast.wardens[0]!;
    const cook = sim.cast.stranger("cook");
    const tram = sim.level.movers!.tram!;
    const dinners = tasks.get("dinners");

    // The first kitchen: the bins go over, and something comes out of the door after them.
    const bin = sim.props.byTag("bins")[0]!;
    const scrap = sim.props.byTag("dinner:bins")[0]!;
    expect(scrap.position.y).toBeGreaterThan(2);
    play(today, facing(bin, 180, 0.5, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:2.5");
    expect(beats).toContain("kitchen:bins");
    expect(scrap.position.y).toBeLessThan(0.5);
    // A bin going over is a noise, and the warden comes to see about noises. By then the cat has eaten and gone.
    expect(warden.state).toBe("look");
    play(today, facing(scrap, 180, 0.4, 0), "idle:0.3,grab:0.8,grab:0.6");
    expect(dinners.count).toBe(1);

    // The third: nobody comes out, there is a dog under the window, and there is a ledge the dog cannot get up on.
    play(today, [9.25, 1.0, 6.92, -90], "idle:0.4,w+jump:0.3,idle:1.2,to6.85_6.72+slow:6,idle:0.3,grab:0.8");
    expect(sim.carried?.tag).toBe("dinner:window");
    expect(dinners.count).toBe(2);
    expect(sim.cast.dogs[0]!.rushes).toBe(0);
    play(today, null, "grab:0.6");

    // The second: sat politely in front of a man on his break.
    // (Not until the warden, who came to see about the bins, has gone back round to the street. Up on the ledge is as
    // good a place to wait as any: the torch does not find a cat that is higher than a head.)
    expect(wait(today, () => warden.state === "beat" && warden.stranger.position.z < 2 && !cook.busy && cook.position.x < 0.6, 120)).toBe(true);
    play(today, [cook.position.x, 0, cook.position.z + 1.0, 180], "idle:0.3,sit:1.2,idle:4");
    play(today, null, "grab:0.8,grab:0.6");
    expect(dinners.count).toBe(3);
    expect(ticked).toEqual(["dinners"]);

    // The lamp post on the corner. The cat does not look up.
    expect(beats).not.toContain("warden:netted");
    const corner = sim.level.spots!.corner!;
    // It is on the warden's beat, so it is passed while the warden is up at the other end.
    play(today, [-2, 0, 8.8, 90], "idle:0.5");
    expect(wait(today, () => warden.state === "beat" && warden.stranger.position.x > 6, 120)).toBe(true);
    play(today, [corner.x + 0.5, 0, corner.z + 0.6, 180], "idle:0.5");
    expect(ticked).toEqual(["dinners", "poster"]);
    expect(beats).not.toContain("warden:netted");

    // Into the torchlight, and out of it again before anybody gets there.
    intoTheBeam(today);
    expect(wait(today, () => warden.state === "look", 6)).toBe(true);
    play(today, [-2, 0, 8.8, 90], "idle:0.5");
    expect(wait(today, () => beats.includes("beam:slipped"), 40)).toBe(true);
    expect(beats).not.toContain("warden:netted");
    expect(ticked).toEqual(["dinners", "poster", "beam"]);

    // Something of the warden's. A noise in the alley first, to get them away from the van. (A bin would do it. This is one.)
    const line = tasks.get("warden");
    wait(today, () => warden.state === "beat");
    sim.noise(new THREE.Vector3(-6, 0, 8), 0.9, "crash");
    expect(warden.state).toBe("look");
    const torch = sim.props.byTag("torch")[0]!;
    play(today, facing(torch, 90, 0.42, torch.position.y - 0.02), "fwd+slow:0.1,idle:0.3");
    expect(line.near).toBe(true);
    play(today, null, "grab:0.8");
    expect(sim.carried).toBe(torch);
    expect(line.steps.map((step) => step.done)).toEqual([true, false]);
    // And onto the tram with it, wherever the tram has got to.
    const rides = beats.filter((beat) => beat === "tram:rode").length;
    expect(wait(today, () => beats[beats.length - 1]?.startsWith("tram:in") === true, 40)).toBe(true);
    play(today, [tram.position.x, 0.36, tram.position.z + 0.2, 90], "fwd+slow:0.1,idle:0.3,sit:1");
    expect(sim.carried).toBe(torch);
    const from = tram.position.x;
    expect(wait(today, () => beats.filter((beat) => beat === "tram:rode").length > rides, 40)).toBe(true);
    // It went the whole way, and so did the cat, sat down.
    expect(Math.abs(tram.position.x - from)).toBeCloseTo(16, 1);
    expect(Math.abs(sim.cat.centre(new THREE.Vector3()).x - tram.position.x)).toBeLessThan(1);
    expect(sim.controller.posture).toBe("sit");
    expect(sim.record.choices.warden).toBe("torch");
    expect(line.text).toBe("Took the warden's torch for a ride on the tram");
    expect(line.way).toBe("torch");
    expect(ticked).toEqual(["dinners", "poster", "beam", "tram", "warden"]);
    // A warden whose torch has gone for a ride sees no further than the end of an arm.
    play(today, null, "idle:0.5");
    expect(warden.hasTorch).toBe(false);
    expect(warden.hasNet).toBe(true);

    // One more thing has turned up on the list.
    expect(tasks.get("box").hidden).toBe(false);
    expect(finished).toBe(false);
    const box = sim.level.zones.box!;
    play(today, [(box.min.x + box.max.x) / 2, 0.02, (box.min.z + box.max.z) / 2, -90], "grab:0.5,fwd+slow:0.1,idle:0.3,sit:2");
    expect(ticked).toContain("box");
    expect(finished).toBe(true);
  }, 120000);

  it("has a warden who nets a cat that sits and waits, and it is only put back at the start", async () => {
    const today = await day("night");
    const { sim, beats, ticked } = today;
    const rescued: string[] = [];
    sim.listen({ rescue: (why) => rescued.push(why) });
    const corner = sim.level.spots!.corner!;
    play(today, [corner.x + 0.5, 0, corner.z + 0.6, 180], "idle:0.5");
    expect(ticked).toEqual(["poster"]);
    intoTheBeam(today);
    expect(wait(today, () => beats.includes("warden:netted"), 30)).toBe(true);
    expect(rescued).toEqual(["netted"]);
    expect(sim.cat.centre(new THREE.Vector3()).distanceTo(sim.level.catStart.position)).toBeLessThan(1);
    // Nothing that was ticked is unticked.
    expect(ticked).toEqual(["poster"]);
  }, 60000);

  it("remembers the tom: beaten, he has had the first dinner; fed, he walks through the torchlight once", async () => {
    const beaten = await day("night", { ...emptyRecord(), choices: { tom: "beaten" } });
    const bin = beaten.sim.props.byTag("bins")[0]!;
    const scrap = beaten.sim.props.byTag("dinner:bins")[0]!;
    play(beaten, facing(bin, 180, 0.5, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:2.5");
    expect(beaten.beats).toContain("dinner:stolen");
    expect(scrap.position.y).toBeGreaterThan(2);
    expect(beaten.sim.cast.cats).toHaveLength(0);
    // The bins are stood up again, and go over again.
    play(beaten, [-13, 0, 8.6, 0], "idle:4");
    play(beaten, facing(bin, 180, 0.5, 0), "idle:0.3,swipe:0.7,swipe:0.7,swipe:0.7,idle:2.5");
    expect(beaten.beats).toContain("kitchen:bins");
    expect(scrap.position.y).toBeLessThan(0.5);

    const fed = await day("night", { ...emptyRecord(), choices: { tom: "fed" }, friends: ["tom"], name: 1 });
    expect(fed.sim.cast.cats.map((cat) => cat.id)).toEqual(["tom"]);
    expect(fed.sim.cast.cat("tom").state).toBe("friend");
    const warden = fed.sim.cast.wardens[0]!;
    intoTheBeam(fed);
    expect(wait(fed, () => fed.beats.includes("warden:chase"), 20)).toBe(true);
    play(fed, null, "idle:1.5");
    expect(fed.beats).toContain("tom:beam");
    expect(fed.beats).not.toContain("warden:netted");
    expect(warden.state).toBe("beat");
    // Once. The second time there is nobody to walk through it.
    intoTheBeam(fed);
    expect(wait(fed, () => fed.beats.includes("warden:netted"), 30)).toBe(true);
  }, 90000);

  it("has things in it that are on no list", async () => {
    const today = await day("night");
    const { sim, found, beats } = today;
    const zones = sim.level.zones;
    const warden = sim.cast.wardens[0]!;
    const middle = (zone: { min: THREE.Vector3; max: THREE.Vector3 }, lift: number): readonly [number, number, number] => [(zone.min.x + zone.max.x) / 2, zone.min.y + lift, (zone.min.z + zone.max.z) / 2];
    // On the sill, looking in.
    const sill = middle(zones.date!, 0.1);
    play(today, [sill[0], sill[1], sill[2], 90], "fwd+slow:0.1,idle:0.3,sit:1.8");
    expect(found).toEqual(["date"]);
    // Under the lamp post with the poster on it.
    const corner = sim.level.spots!.corner!;
    play(today, [corner.x + 0.4, 0, corner.z + 0.5, 180], "fwd+slow:0.1,idle:0.3,sit:2.4");
    expect(found).toEqual(["date", "lamp"]);
    // At the feet of the man with the umbrella, until he moves.
    const umbrella = sim.cast.stranger("umbrella");
    const stood = umbrella.position.clone();
    play(today, [stood.x + 0.3, 0, stood.z + 0.8, 180], "fwd+slow:0.1,idle:0.3,sit:1.2,idle:3");
    expect(found).toEqual(["date", "lamp", "umbrella"]);
    play(today, [-13, 0, 8.6, 0], "idle:4");
    expect(umbrella.position.distanceTo(stood)).toBeGreaterThan(1.5);
    // On the taxi. The horn is a noise like any other.
    const taxi = middle(zones.taxi!, 0.12);
    play(today, [taxi[0] + 1.2, taxi[1], taxi[2], 90], "fwd+slow:0.1,idle:0.8");
    expect(beats).toContain("taxi:horn");
    expect(found).toEqual(["date", "lamp", "umbrella", "taxi"]);
    expect(warden.state).toBe("look");
  }, 60000);
});
