import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCommand } from "../cat/controller";
import { currentBasket, loadSaves, newBasket, storeSaves, ticked, type Checkpoint } from "./saves";
import { Simulation } from "./simulation";
import { Tasks, type ListState } from "./tasks";

/** A browser's storage, as far as the game uses it. */
class Shelf {
  readonly items = new Map<string, string>();
  full = false;
  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.full) throw new Error("QuotaExceededError");
    this.items.set(key, value);
  }
}

let shelf: Shelf;
const global = globalThis as unknown as { window?: { localStorage: Shelf } };

function state(done: readonly string[], tasks: Tasks): ListState {
  return { tasks: tasks.list.map(({ id, goal }) => ({ id, count: done.includes(id) ? goal : 0, done: done.includes(id), hidden: true })), kept: [] };
}

describe("carrying on from a tick", () => {
  it("puts a one-at-a-time list back, with the next step showing", async () => {
    const sim = await Simulation.create({ level: "tutorial", human: false });
    const tasks = new Tasks(sim);
    const told: string[] = [];
    tasks.onProgress = (task) => told.push(task.id);
    tasks.restore(state(["out", "run"], tasks));
    expect(tasks.tally).toEqual({ done: 2, total: 3 });
    expect(tasks.current?.id).toBe("steps");
    expect(tasks.get("hop").hidden).toBe(true);
    // Nothing is announced: it was always so.
    expect(told).toEqual([]);
  });

  it("brings the last line of a day on once few enough are left", async () => {
    const sim = await Simulation.create({ human: false });
    const tasks = new Tasks(sim);
    const all = tasks.list.map((task) => task.id).filter((id) => id !== "nap");
    tasks.restore(state(all.slice(0, all.length - 3), tasks));
    expect(tasks.get("nap").hidden).toBe(true);
    tasks.restore(state(all.slice(0, all.length - 2), tasks));
    expect(tasks.get("nap").hidden).toBe(false);
    expect(tasks.finished).toBe(false);
  });

  it("keeps counts, and ignores lines it has never heard of", async () => {
    const sim = await Simulation.create({ human: false });
    const tasks = new Tasks(sim);
    tasks.restore({ tasks: [{ id: "sofa", count: 4, done: false, hidden: false }, { id: "no-such-thing", count: 1, done: true, hidden: false }], kept: [] });
    expect(tasks.get("sofa").count).toBe(4);
    expect(tasks.get("sofa").done).toBe(false);
    expect(tasks.tally.done).toBe(0);
    // And snapshots come back as they went.
    const again = new Tasks(sim);
    again.restore(tasks.snapshot());
    expect(again.snapshot()).toEqual(tasks.snapshot());
  });

  it("puts back in the cat's mouth what it was carrying", async () => {
    const sim = await Simulation.create({ level: "tutorial", human: false });
    const mouse = sim.props.all.find((prop) => prop.spec.carry !== undefined);
    expect(mouse).toBeDefined();
    if (!mouse) return;
    sim.giveToCat(mouse);
    const idle = createCommand();
    for (let time = 0; time < 1; time += 1 / 60) sim.step(1 / 60, idle);
    expect(sim.carried).toBe(mouse);
    expect(mouse.held).toBe(true);
    const mouth = sim.controller.mouth(new THREE.Vector3());
    expect(mouse.position.distanceTo(mouth)).toBeLessThan(0.12);
  });
});

describe("the baskets", () => {
  // Only here: the physics looks for a window to decide what it is running in.
  beforeEach(() => {
    shelf = new Shelf();
    global.window = { localStorage: shelf };
  });
  afterEach(() => {
    delete global.window;
  });

  const checkpoint: Checkpoint = {
    list: { tasks: [{ id: "mug", count: 1, done: true, hidden: false }, { id: "nap", count: 0, done: false, hidden: true }], kept: [{ chose: "fox" }] },
    at: [1, 0.05, -2],
    yaw: 0.5,
    carrying: 3,
    seconds: 120,
    stats: { knocked: 4, broken: 1, shooed: 2, meows: 9 },
  };

  it("are three, and empty, when nothing has been kept", () => {
    const saves = loadSaves();
    expect(saves.baskets).toEqual([null, null, null]);
    expect(currentBasket(saves).level).toBe("tutorial");
  });

  it("come back as they were put away", () => {
    const saves = loadSaves();
    const basket = currentBasket(saves);
    basket.cat.name = "Biscuit";
    basket.level = "garden";
    basket.reached = 2;
    basket.checkpoints.garden = checkpoint;
    saves.current = 0;
    saves.baskets[2] = newBasket({ name: "Pickle", coat: "ginger" });
    expect(storeSaves(saves)).toBe(true);
    const back = loadSaves();
    expect(back).toEqual(saves);
    expect(ticked(checkpoint)).toEqual({ done: 1, total: 1 });
  });

  it("take in what there was before there were baskets", () => {
    shelf.setItem("catscapades.progress.v1", JSON.stringify({ level: "flat", reached: 2 }));
    shelf.setItem("catscapades.settings.v2", JSON.stringify({ name: "Mog", coat: "tuxedo", chonk: 0.8, volume: 0.2 }));
    const saves = loadSaves();
    expect(saves.baskets[0]).toMatchObject({ level: "flat", reached: 2, cat: { name: "Mog", coat: "tuxedo", chonk: 0.8 } });
    expect(saves.baskets[1]).toBeNull();
  });

  it("make the best of nonsense, and of having nowhere to go", () => {
    shelf.setItem(
      "catscapades.baskets.v1",
      JSON.stringify({ current: 7, baskets: [{ level: "street", reached: 1, checkpoints: { street: { at: "here" }, moon: checkpoint } }, "a cat", { level: "flat" }] }),
    );
    const saves = loadSaves();
    expect(saves.current).toBe(2);
    // Not reached, so not where it plays next.
    expect(saves.baskets[0]?.level).toBe("tutorial");
    expect(saves.baskets[0]?.checkpoints).toEqual({});
    expect(saves.baskets[1]).toBeNull();
    shelf.full = true;
    expect(storeSaves(saves)).toBe(false);
    shelf.setItem = () => {
      throw new Error("no");
    };
    shelf.getItem = () => {
      throw new Error("no");
    };
    expect(loadSaves().baskets).toEqual([null, null, null]);
  });
});
