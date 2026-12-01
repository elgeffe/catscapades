import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { LevelId } from "../world/levels";
import { emptyRecord, type StoryRecord } from "./record";
import { Script } from "./script";
import { Simulation } from "./simulation";
import { Tasks, type TaskId } from "./tasks";

/**
 * Chapter 3, played through by a scripted cat: the pound, the campsite
 * and the high country, each one every way its choice can go.
 */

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

/** Lets time go by, with the cat doing nothing, until something is so; false if it never was. */
function wait(today: Day, until: () => boolean, most = 60): boolean {
  for (let waited = 0; waited < most; waited += 0.25) {
    if (until()) return true;
    play(today, null, "idle:0.25");
  }
  return until();
}

function where(sim: Simulation): THREE.Vector3 {
  return sim.cat.centre(new THREE.Vector3());
}

const record = (choices: StoryRecord["choices"]): StoryRecord => ({ ...emptyRecord(), choices });

describe("the pound", () => {
  /** Stands the cat in the corridor facing the bolt of pen `index`, and works it out. */
  function unbolt(today: Day, index: number): void {
    const bolt = today.sim.props.byTag(`latch${index}`)[0]!;
    const north = index < 5;
    play(today, [bolt.position.x, 0, bolt.position.z + (north ? -0.5 : 0.5), north ? 0 : 180], "fwd+slow:0.15,idle:0.4,push:4,idle:0.6");
  }

  it("has a warden, two cats, a dog, a parrot, four rabbits and a tortoise in it", async () => {
    const { sim, tasks } = await day("pound");
    expect(sim.cast.strangers.map((stranger) => stranger.id)).toEqual(["warden"]);
    expect(sim.cast.cats.map((cat) => cat.id)).toEqual(["oldhand", "feral"]);
    expect(sim.cast.critters.map((critter) => critter.kind)).toEqual(["dog", "parrot", "rabbit", "rabbit", "rabbit", "rabbit", "tortoise"]);
    expect(sim.level.night).toBe(true);
    expect(tasks.tally).toEqual({ done: 0, total: 6 });
    expect(tasks.get("leave").hidden).toBe(true);
    expect(tasks.found).toEqual({ found: 0, total: 7 });
  });

  it("has bolts that a blow only rattles, and a patient paw works out", async () => {
    const today = await day("pound");
    const { sim, beats, ticked } = today;
    const bolt = sim.props.byTag("latch0")[0]!;
    play(today, [bolt.position.x, 0, bolt.position.z + 0.42, 180], "idle:0.4,swipe:0.7,swipe:0.7,idle:1");
    expect(beats).toContain("bolt:rattled:0");
    expect(bolt.position.distanceTo(bolt.home)).toBeLessThan(0.02);
    expect(ticked).toEqual([]);
    play(today, [bolt.position.x, 0, bolt.position.z + 0.42, 180], "idle:0.4,push:4,idle:0.6");
    expect(beats).toContain("pen:bolt:0");
    play(today, null, "s:2,idle:0.3");
    expect(ticked).toEqual(["unpen"]);
  }, 30000);

  it("can be got out of with the dog: barked at, the office, the button, and the gate held", async () => {
    const today = await day("pound", record({ warden: "keys" }));
    const { sim, tasks, ticked, beats } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    const warden = sim.cast.wardens[0]!;
    const desk = sim.level.spots!.desk!;
    const atDesk = (): boolean => warden.state === "beat" && !warden.away && warden.stranger.position.distanceTo(desk) < 0.3;

    // Out of the pen.
    const bolt = sim.props.byTag("latch0")[0]!;
    play(today, [bolt.position.x, 0, bolt.position.z + 0.42, 180], "idle:0.4,push:4,idle:0.6,s:1.5,idle:0.3");
    expect(ticked).toEqual(["unpen"]);

    // Shown to the dog, which tells the whole building; and then up on the shelf, out of the torchlight, while the warden comes to see.
    expect(wait(today, atDesk, 60)).toBe(true);
    play(today, [-3.8, 0, -0.3, 0], "idle:1.2");
    expect(beats).toContain("dog:bark");
    expect(warden.state).toBe("look");
    expect(ticked).toEqual(["unpen", "lure"]);
    play(today, [-9.5, 1.47, -0.8, 90], "idle:0.5");
    expect(wait(today, atDesk, 90)).toBe(true);
    expect(beats).not.toContain("warden:netted");

    // The dog's bolt. The first one out is the one that sticks to the cat.
    unbolt(today, 2);
    expect(beats).toContain("companion:dog");
    expect(ticked).toContain("letOut");
    play(today, null, "idle:4");
    const dog = sim.cast.critter("dog");
    expect(dog.mode).toBe("follow");
    expect(dog.position.distanceTo(where(sim))).toBeLessThan(1.6);

    // The parrot answers a meow in the warden's voice, and the warden goes to see who said it.
    expect(wait(today, atDesk, 90)).toBe(true);
    play(today, [-2.2, 0, 0.3, 0], "idle:0.3,meow:1,idle:1.5");
    expect(beats).toContain("parrot:said");
    expect(warden.state).toBe("look");
    // While they are looking, into the office by the door that would not lock, and onto the desk.
    // Up out of the way while they come down the corridor, and in behind them once they are past.
    play(today, [-0.4, 1.47, -0.8, 90], "idle:0.3");
    expect(wait(today, () => warden.stranger.position.x < -1, 20)).toBe(true);
    play(today, [1.4, 0, 0, 90], "to3.2_0+run:1.2,to4.95_2.2:2,idle:0.2");
    expect(ticked).toContain("office");
    const card = sim.level.zones.card!;
    play(today, [(card.min.x + card.max.x) / 2, card.min.y + 0.06, (card.min.z + card.max.z) / 2, 180], "idle:0.3,sit:1.8");
    expect(ticked).toContain("card");
    // The button, from the top of the filing cabinet.
    const panel = sim.level.zones.panel!;
    play(today, [(panel.min.x + panel.max.x) / 2, 0.97, (panel.min.z + panel.max.z) / 2, 0], "idle:0.4,swipe:0.6,idle:0.5");
    expect(beats).toContain("panel:pressed");
    expect(ticked).toContain("release");
    expect(tasks.get("leave").hidden).toBe(false);
    expect(warden.away).toBe(true);

    // Out the back way, with the dog, and sat in the gateway until it is through.
    for (const leg of ["to1.2_0:1.5", "to-3.7_-0.2:3", "to-3.7_-1.8:1.2", "to-1.2_-2.9:2", "to2.4_-3.5:2", "to6.4_-3.5:2.5", "to7.8_-3.9:1", "to7.8_0.6:2.5", "to13.6_1:3", "idle:1"]) {
      play(today, leg === "to1.2_0:1.5" ? [3.0, 0, 0.2, -90] : null, leg);
    }
    expect(sim.cast.critter("dog").position.x).toBeGreaterThan(7);
    play(today, null, "to14.95_1:1.2,idle:0.2,sit:1,idle:4.5");
    expect(beats).toContain("held:dog");
    expect(sim.record.choices.pound).toBe("dog");
    expect(tasks.get("leave").text).toBe("Held the gate for the dog, and left");
    expect(sim.cast.critter("dog").position.x).toBeGreaterThan(15.5);
    play(today, null, "e:2.5,idle:0.5");
    expect(ticked).toContain("leave");
    expect(finished).toBe(true);
  }, 180000);

  it("opens a different way into the office for each thing the warden lost", async () => {
    const shut = (sim: Simulation, name: string): boolean => {
      const mover = sim.level.movers![name]!;
      return mover.present && Math.abs(mover.yaw - (name === "backDoor" ? 0 : -Math.PI / 2)) < 0.05;
    };
    const keys = await day("pound", record({ warden: "keys" }));
    play(keys, null, "idle:0.5");
    expect([shut(keys.sim, "officeDoor"), shut(keys.sim, "backDoor"), keys.sim.level.movers!.window!.present]).toEqual([false, true, true]);
    expect(keys.sim.cast.wardens[0]!.hasTorch).toBe(true);
    const torch = await day("pound", record({ warden: "torch" }));
    play(torch, null, "idle:0.5");
    expect([shut(torch.sim, "officeDoor"), shut(torch.sim, "backDoor"), torch.sim.level.movers!.window!.present]).toEqual([true, false, true]);
    expect(torch.sim.cast.wardens[0]!.hasTorch).toBe(false);
    expect([...torch.sim.unlit]).toEqual(["laundry", "passage"]);
    const net = await day("pound", record({ warden: "net" }));
    play(net, null, "idle:0.5");
    expect([shut(net.sim, "officeDoor"), shut(net.sim, "backDoor"), net.sim.level.movers!.window!.present]).toEqual([true, true, false]);
    expect(net.sim.cast.wardens[0]!.hasNet).toBe(false);
    // In by the window, from the yard: up on the sill and down onto the counter.
    play(net, [8.2, 0, 2.2, -90], "idle:0.3,w+jump:0.25,idle:1.2,w:0.6,idle:0.5");
    expect(net.ticked).toContain("office");
  }, 60000);

  it("puts a netted cat back in its pen with the bolt down", async () => {
    const today = await day("pound", record({ warden: "keys" }));
    const { sim, beats } = today;
    const warden = sim.cast.wardens[0]!;
    // Sat on the card while the warden is sat at the desk, which is in the torchlight.
    const card = sim.level.zones.card!;
    play(today, [(card.min.x + card.max.x) / 2, card.min.y + 0.06, (card.min.z + card.max.z) / 2, 180], "idle:0.3,sit:1");
    expect(wait(today, () => beats.includes("warden:netted"), 30)).toBe(true);
    expect(where(sim).x).toBeLessThan(-9.5);
    expect(where(sim).z).toBeGreaterThan(1.3);
    expect(sim.level.movers!.pen0!.yaw).toBeLessThan(1);
    expect(warden.state).toBe("beat");
  }, 60000);

  it("has a feral that goes for the warden, and a tortoise that gets there in the end", async () => {
    const today = await day("pound", record({ warden: "keys" }));
    const { sim, beats } = today;
    const warden = sim.cast.wardens[0]!;
    // Up on the shelf, out of the way, and the button pressed from a distance: everybody out at once.
    play(today, [0.5, 1.47, -0.8, 90], "idle:0.3");
    sim.tell("test:noop");
    unbolt(today, 4);
    play(today, [0.5, 1.47, -0.8, 90], "idle:0.3");
    expect(beats).toContain("feral:out");
    expect(wait(today, () => beats.includes("feral:warden"), 40)).toBe(true);
    expect(warden.away).toBe(true);
    unbolt(today, 6);
    play(today, [0.5, 1.47, -0.8, 90], "idle:0.3");
    expect(wait(today, () => beats.includes("tortoise:yard"), 400)).toBe(true);
    expect(today.found).toContain("tortoise");
  }, 240000);

  it("has things in it that are on no list", async () => {
    const today = await day("pound", record({ warden: "keys" }));
    const { sim, found } = today;
    const zones = sim.level.zones;
    const middle = (zone: { min: THREE.Vector3; max: THREE.Vector3 }, lift: number): readonly [number, number, number] => [(zone.min.x + zone.max.x) / 2, zone.min.y + lift, (zone.min.z + zone.max.z) / 2];
    // Watching the old hand: sat in the corridor in front of his pen until he does it.
    play(today, [-7.5, 0, -0.2, 0], "idle:0.3,sit:1");
    expect(wait(today, () => found.includes("watched"), 40)).toBe(true);
    const towels = middle(zones.towels!, 0.15);
    play(today, [towels[0], 0.22, towels[2], 90], "fwd+slow:0.1,idle:0.3,sit:1.5,sit:4");
    expect(found).toContain("towels");
    const mouse = sim.props.byTag("lostMouse")[0]!;
    play(today, [mouse.position.x, 0.02, mouse.position.z + 0.35, 180], "idle:0.3,grab:0.8,grab:0.5");
    expect(found).toContain("mouse");
  }, 120000);
});

describe("the campsite", () => {
  const cookAway = (sim: Simulation): (() => boolean) => {
    const cook = sim.cast.stranger("cook");
    const coolBox = sim.level.spots!.coolBox!;
    return () => cook.position.distanceTo(coolBox) < 0.3;
  };
  /** Up on the cook's table, at the plate, and a sausage taken. */
  const steal = (today: Day): void => play(today, [-1.5, 0.74, -0.4, -90], "idle:0.3,grab:0.5,idle:0.3");
  /** Hops from the near bank to the far one by the stepping stones. */
  const stones = (today: Day): void => play(today, [5.5, 0, 1.75, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:1.1,n+jump:0.2,idle:1.1,n+jump:0.2,idle:1.2");

  it("has a cook, a fox, ducks, a hedgehog, the dog from the pound, and three ways over the river", async () => {
    const { sim } = await day("campsite", record({ pound: "dog" }));
    expect(sim.cast.strangers.map((stranger) => stranger.id)).toEqual(["cook", "fisher", "watcher", "dad"]);
    expect(sim.cast.critters.map((critter) => critter.kind)).toEqual(["fox", "hedgehog", "duck", "duckling", "duckling", "duckling", "dog"]);
    expect(sim.props.byTag("sausage")).toHaveLength(2);
  });

  it("puts a cat that goes in the river out on the shingle, soaked, and the sun dries it", async () => {
    const today = await day("campsite");
    const { sim, ticked, beats } = today;
    play(today, [2, 0, 1.75, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:2");
    expect(beats).toContain("river:wet");
    expect(sim.controller.sodden).toBeGreaterThan(0.9);
    expect(where(sim).distanceTo(sim.level.spots!.shingle!)).toBeLessThan(0.6);
    expect(sim.player.carrying).toBe(null);
    // Soaked, it cannot make the hop to the first stone.
    stones(today);
    expect(beats.filter((beat) => beat === "river:wet").length).toBe(2);
    expect(ticked).not.toContain("river");
    // Lying in the sun, it dries.
    play(today, [-3.2, 0, -2.6, 90], "fwd+slow:0.1,sit:1.5,sit:4");
    expect(sim.sunlit(sim.cat.locomotion.chest.clone())).toBe(true);
    expect(wait(today, () => beats.includes("river:dried"), 12)).toBe(true);
    expect(ticked).toContain("dry");
  }, 60000);

  it("is crossed dry by the stones, and by the log, but not by walking off the bank", async () => {
    const today = await day("campsite");
    const { ticked, beats } = today;
    play(today, [2, 0, 1.2, 0], "fwd+slow:0.1,n:2.5,idle:0.5");
    expect(beats).not.toContain("river:wet");
    stones(today);
    expect(beats).not.toContain("river:wet");
    expect(ticked).toContain("river");
    const log = await day("campsite");
    play(log, [-8.2, 0, 1.4, 0], "fwd+slow:0.1,idle:0.3,n:2.2,idle:0.5,n+jump:0.3,idle:1.2");
    expect(log.ticked).toContain("river");
    expect(log.sim.controller.sodden).toBe(0);
  }, 60000);

  it("is breakfast, stolen and lost to the fox and taken back, and the fox left a share, which shows the way over", async () => {
    const today = await day("campsite", record({ pound: "parrot" }));
    const { sim, tasks, ticked, beats, found } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    const fox = sim.cast.critter("fox");
    // Seen at it, and seen off.
    steal(today);
    expect(beats).toContain("shoo:cook");
    expect(sim.player.carrying).toBe(null);
    play(today, null, "idle:2.5");
    // The parrot calls the cook over to the tree, and that is the moment.
    play(today, [3.4, 0, -1.6, -60], "fwd+slow:0.1,idle:0.3,meow:1,idle:3.5");
    expect(beats).toContain("parrot:said");
    steal(today);
    expect(sim.player.carrying?.kind).toBe("sausage");
    expect(tasks.get("breakfast").steps!.map((step) => step.done)).toEqual([true, true, false]);
    // Along the ground in the open with it, and the fox has it, and is off home with it.
    play(today, [fox.position.x - 1.6, 0, fox.position.z, 90], "fwd+slow:0.1,idle:2");
    expect(beats).toContain("fox:took");
    expect(ticked).toContain("lose");
    expect(wait(today, () => fox.mode === "stay" && fox.carrying === null, 20)).toBe(true);
    const stash = sim.props.byTag("sausage").find((prop) => prop.position.distanceTo(sim.level.spots!.hut!) < 1)!;
    expect(stash).toBeDefined();
    // Puffed up at, it lets go of it, and it is picked up again.
    play(today, [fox.position.x, 0, fox.position.z + 1.3, 180], "fwd+slow:0.1,idle:0.2,puff:1.5,idle:1");
    expect(beats).toContain("fox:dropped");
    play(today, [stash.position.x, 0.02, stash.position.z + 0.4, 180], "idle:0.3,grab:0.6,idle:0.3");
    expect(sim.player.carrying).toBe(stash);
    expect(ticked).toContain("takeBack");
    // And put down for it, on purpose, once it has come back.
    expect(wait(today, () => fox.mode === "wander", 20)).toBe(true);
    play(today, [fox.position.x - 1.1, 0, fox.position.z, 90], "fwd+slow:0.1,grab:0.4,idle:5");
    expect(beats).toContain("fox:fed");
    expect(sim.record.choices.fox).toBe("fed");
    expect(found).toContain("share");
    expect(wait(today, () => fox.position.distanceTo(sim.level.spots!.stonesNear!) < 0.4, 30)).toBe(true);
    // The other sausage, at the next trip to the cool box, and over the river with it. The fox lets it go by.
    expect(wait(today, cookAway(sim), 40)).toBe(true);
    steal(today);
    expect(sim.player.carrying?.kind).toBe("sausage");
    play(today, [5.5, 0, 0.6, 0], "fwd+slow:0.1,idle:1.5");
    stones(today);
    expect(beats).not.toContain("river:wet");
    expect(ticked).toContain("breakfast");
    expect(ticked).toContain("river");
    // Four lines out of six, and the last one shows: up the trail.
    expect(tasks.get("upward").hidden).toBe(false);
    play(today, [10.5, 0, 8.6, 0], "fwd+slow:0.1,n:2.5,idle:0.5");
    expect(ticked).toContain("upward");
    expect(finished).toBe(true);
  }, 120000);

  it("shuts the fox in the rubbish hut, for a cat that knocks the stick away while it is inside", async () => {
    const today = await day("campsite", record({ pound: "rabbits" }));
    const { sim, beats } = today;
    const fox = sim.cast.critter("fox");
    // The rabbits send the cook off to the tent.
    const rabbit = sim.cast.critter("rabbit0");
    play(today, [rabbit.position.x, 0, rabbit.position.z + 1.6, 180], "fwd+slow:0.1,s+slow:1.2,idle:3");
    expect(beats).toContain("rabbits:tent");
    steal(today);
    expect(sim.player.carrying?.kind).toBe("sausage");
    play(today, [fox.position.x - 1.6, 0, fox.position.z, 90], "fwd+slow:0.1,idle:2");
    expect(beats).toContain("fox:took");
    expect(wait(today, () => fox.mode === "stay", 20)).toBe(true);
    const stick = sim.props.byTag("stick")[0]!;
    play(today, [stick.position.x + 0.45, 0, stick.position.z, -90], "fwd+slow:0.1,idle:0.3,swipe:0.5,idle:2");
    expect(beats).toContain("fox:shut");
    expect(sim.record.choices.fox).toBe("shut");
    // It stays shut, and the fox in.
    play(today, null, "idle:8");
    expect(sim.level.zones.hut!.min.x).toBeLessThan(fox.position.x);
  }, 120000);

  it("has the dog beg breakfast off the cook, and see off the fox", async () => {
    const today = await day("campsite", record({ pound: "dog" }));
    const { sim, beats } = today;
    const dog = sim.cast.critter("dog");
    play(today, [dog.position.x + 0.8, 0, dog.position.z, -90], "fwd+slow:0.1,sit:1,idle:3");
    expect(beats).toContain("dog:begged");
    steal(today);
    expect(beats).toContain("breakfast:taken");
    expect(beats).not.toContain("cook:caught");
  }, 60000);

  it("has things in it that are on no list", async () => {
    const today = await day("campsite");
    const { sim, found } = today;
    const spots = sim.level.spots!;
    play(today, [spots.dome!.x, 0.92, spots.dome!.z, 0], "idle:0.6");
    expect(found).toContain("dents");
    play(today, [spots.bucket!.x - 0.45, 0, spots.bucket!.z, 90], "fwd+slow:0.1,idle:0.3,grab:0.6,idle:0.3");
    expect(found).toContain("bucket");
    play(today, [spots.watcher!.x + 2.2, 0, spots.watcher!.z, -90], "fwd+slow:0.1,sit:2.4");
    expect(found).toContain("birdwatcher");
    const map = sim.level.zones.map!;
    play(today, [(map.min.x + map.max.x) / 2, map.min.y + 0.06, (map.min.z + map.max.z) / 2, 0], "fwd+slow:0.1,sit:2");
    expect(found).toContain("map");
    const hedgehog = sim.cast.critter("hedgehog");
    play(today, [hedgehog.position.x, 0, hedgehog.position.z - 0.45, 0], "fwd+slow:0.1,swipe:0.6,idle:0.3");
    expect(found).toContain("hedgehog");
    const duckling = sim.cast.critter("duckling0");
    play(today, [duckling.position.x + 0.9, 0, duckling.position.z, 90], "fwd+slow:0.1,e+slow:9");
    expect(found).toContain("ducklings");
    play(today, [-5.6, 0, -2.2, 180], "fwd+slow:0.1,s:1.5,to-5.8_-4.4:2,sit:1.5,sit:4");
    expect(today.tasks.get("tent").done).toBe(true);
  }, 120000);
});

describe("the high country", () => {
  it("has the bird, marmots, goats, deer and the lynx, and the fed fox only for a cat that fed it", async () => {
    const { sim } = await day("high", record({ fox: "fed" }));
    expect(sim.cast.raptors).toHaveLength(1);
    expect(sim.cast.critters.map((critter) => critter.kind)).toEqual(["marmot", "marmot", "marmot", "goat", "goat", "deer", "deer", "deer", "lynx", "fox"]);
    const shut = await day("high", record({ fox: "shut" }));
    expect(shut.sim.cast.critters.some((critter) => critter.kind === "fox")).toBe(false);
  });

  it("is climbed shelf by shelf, with the bird picking up a cat caught in the open and putting it back under a bush", async () => {
    const today = await day("high");
    const { sim, tasks, ticked, beats } = today;
    let finished = false;
    tasks.onFinished = () => (finished = true);
    // A drink, at the stream.
    play(today, [0.6, 0, -5.0, 0], "fwd+slow:0.1,sit:1.8");
    expect(ticked).toContain("drink");
    // Over by the stone, and up under the first bush.
    play(today, [-0.4, 0, -5.0, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:1.1,n+jump:0.2,idle:1.2");
    expect(beats).not.toContain("river:wet");
    play(today, null, "to1.2_-2.2:2,idle:0.5");
    // Out in the open when the bird comes over: picked up, and put back.
    const bird = sim.cast.raptors[0]!;
    play(today, null, "to4_0.2:2");
    expect(wait(today, () => beats.includes("raptor:up:bird"), 30)).toBe(true);
    expect(beats).toContain("marmots:whistle");
    expect(wait(today, () => beats.includes("raptor:took:bird") || bird.phase === "circle", 12)).toBe(true);
    expect(beats).toContain("raptor:took:bird");
    expect(where(sim).distanceTo(new THREE.Vector3(1.2, where(sim).y, -2.2))).toBeLessThan(0.8);
    // Up the boulders, shelf by shelf, to above the trees.
    play(today, [-2.0, 0, 2.6, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:1.2,n+jump:0.2,idle:1.2");
    expect(sim.player.ground).toBeGreaterThan(0.9);
    play(today, [1.8, 1.0, 6.6, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:1.2,n+jump:0.2,idle:1.2");
    expect(ticked).toContain("trees");
    play(today, [-2.6, 2.0, 9.4, 0], "fwd+slow:0.1,sit:1.8");
    expect(ticked).toContain("snow");
    play(today, [-4.6, 2.0, 9.6, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:1.2,n+jump:0.2,idle:1.2");
    expect(sim.player.ground).toBeGreaterThan(2.7);
    // The view, from the edge.
    play(today, [0.6, 2.8, 11.5, 180], "fwd+slow:0.1,sit:3");
    expect(ticked).toContain("far");
    // And found, sat on the paperwork, with nothing.
    expect(tasks.get("found").hidden).toBe(false);
    const desk = sim.level.spots!.deskTop!;
    play(today, [desk.x, desk.y, desk.z, 180], "fwd+slow:0.1,sit:1.5,idle:4");
    expect(beats).toContain("found:nothing");
    expect(sim.record.choices.keepsake).toBe("nothing");
    expect(finished).toBe(true);
  }, 120000);

  it("has a lynx that blinks back, and walks alongside, and under it the bird does not come", async () => {
    const today = await day("high");
    const { sim, beats, found } = today;
    const lynx = sim.cast.critter("lynx");
    play(today, [-1.0, 0, -1.0, 180], "fwd+slow:0.1,idle:6");
    expect(beats).toContain("lynx:near");
    expect(wait(today, () => lynx.mode === "stay", 10)).toBe(true);
    // Wherever the bird has put the cat down in the meantime, back to the lynx, and a slow blink.
    play(today, [lynx.position.x, 0, lynx.position.z + 1.6, 180], "fwd+slow:0.1,blink:1.5,idle:2");
    expect(beats).toContain("lynx:blinked");
    expect(lynx.mode).toBe("follow");
    // Walked about the open meadow with it, and the bird does nothing.
    const bird = sim.cast.raptors[0]!;
    const before = bird.takes;
    for (const leg of ["to3_0:2.5", "to-3_1:3", "to2_2:3", "to-2_0:3", "to3_1:3", "to-2_2.6:3", "idle:4"]) play(today, null, leg);
    expect(bird.takes).toBe(before);
    expect(lynx.position.distanceTo(where(sim))).toBeLessThan(2.5);
    play(today, [-2.0, 0, 2.6, 0], "fwd+slow:0.1,idle:0.3,n+jump:0.2,idle:1.2,n+jump:0.2,idle:1.2,idle:1");
    expect(beats).toContain("lynx:walked");
    expect(found).toContain("lynx");
  }, 120000);

  it("lets the fed fox go first across the open, and the cat home with a keepsake", async () => {
    const today = await day("high", record({ fox: "fed" }));
    const { sim, beats } = today;
    play(today, [-6.0, 0, -3.0, 0], "fwd+slow:0.1,idle:1");
    expect(beats).toContain("fox:leads");
    expect(sim.cast.raptors[0]!.kept).toBe(true);
    // The ribbon, carried to the desk.
    const ribbon = sim.props.byTag("keepsake").find((prop) => prop.kind === "ribbon")!;
    play(today, [ribbon.position.x - 0.45, 2.0, ribbon.position.z, 90], "fwd+slow:0.1,idle:0.3,grab:0.6,idle:0.3");
    expect(sim.player.carrying).toBe(ribbon);
    const desk = sim.level.spots!.deskTop!;
    play(today, [desk.x, desk.y, desk.z, 180], "fwd+slow:0.1,idle:5");
    expect(beats).toContain("found:ribbon");
    expect(sim.record.choices.keepsake).toBe("ribbon");
  }, 120000);

  it("has things in it that are on no list", async () => {
    const today = await day("high");
    const { sim, found } = today;
    play(today, [-5.6, 2.0, 9.5, -90], "fwd+slow:0.1,idle:0.3,meow:1,idle:1.5");
    expect(found).toContain("echo");
    const cairn = sim.level.zones.cairn!;
    play(today, [(cairn.min.x + cairn.max.x) / 2, cairn.min.y + 0.02, (cairn.min.z + cairn.max.z) / 2, 0], "fwd+slow:0.1,idle:1.6");
    expect(found).toContain("cairn");
    const book = sim.level.spots!.book!;
    play(today, [book.x, book.y + 0.71, book.z, 0], "fwd+slow:0.1,idle:0.5");
    expect(found).toContain("book");
    const deer = sim.cast.critter("deer0");
    play(today, [deer.position.x - 1.5, 0, deer.position.z, -90], "fwd+slow:0.1,w+slow:8");
    expect(found).toContain("deer");
  }, 120000);
});
