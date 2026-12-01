import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { LevelId } from "../world/levels";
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

async function day(level: LevelId): Promise<Day> {
  const sim = await Simulation.create({ human: false, level });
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
    if (sim.carried === fish) {
      expect(beats).toContain("fish:seen");
      sim.listen({ says: (t) => console.log("says", sim.time.toFixed(1), t) });
      for (let i = 0; i < 12; i += 1) { play(today, i === 0 ? [-4, 0, -0.6, 0] : null, "idle:0.5"); console.log(sim.time.toFixed(1), fishmonger.position.toArray().map((v) => v.toFixed(2)).join(","), fishmonger.busy, sim.carried?.kind, beats.join(" ")); }
      expect(beats).toContain("fish:lost");
    }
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
