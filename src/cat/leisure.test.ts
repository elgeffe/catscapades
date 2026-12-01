import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LEG_IDS } from "./anatomy";
import { Cat } from "./cat";
import { CatController, createCommand, type CatCommand, type Posture } from "./controller";
import { BoxEnvironment } from "./environment";
import type { LeisureAct } from "./leisure";

/**
 * What the cat does when nobody asks anything of it: that it gets round to
 * each thing in turn, that each is a thing a cat's body can do, and that it
 * drops all of it the moment it is wanted.
 */

const STEP = 1 / 60;

interface Moment {
  readonly time: number;
  readonly what: string;
}

class Watcher {
  readonly cat: Cat;
  readonly controller: CatController;
  readonly command: CatCommand = createCommand();
  readonly log: Moment[] = [];
  time = 0;
  private act: LeisureAct = "none";
  private posture: Posture = "stand";
  private asleep = false;

  constructor(environment = new BoxEnvironment()) {
    this.cat = new Cat(environment);
    this.controller = new CatController(this.cat);
  }

  /** Runs the cat for a while, calling `each` after every step. */
  run(seconds: number, each?: () => void): void {
    const end = this.time + seconds;
    while (this.time < end - 1e-9) {
      this.controller.update(STEP, this.command);
      this.command.sit = false;
      this.time += STEP;
      const leisure = this.controller.leisure;
      if (leisure.act !== this.act) {
        this.act = leisure.act;
        if (this.act !== "none") this.log.push({ time: this.time, what: this.act });
      }
      if (this.controller.posture !== this.posture) {
        this.posture = this.controller.posture;
        this.log.push({ time: this.time, what: this.posture });
      }
      if (leisure.asleep !== this.asleep) {
        this.asleep = leisure.asleep;
        this.log.push({ time: this.time, what: this.asleep ? "asleep" : "awake" });
      }
      each?.();
    }
  }

  /** Presses the button that sits the cat down, lays it down, and gets it up again. */
  pressSit(): void {
    this.command.sit = true;
    this.run(STEP);
    this.run(0.5);
  }

  get story(): string[] {
    return this.log.map((moment) => moment.what);
  }

  /** How far the pad of each paw is from where the locomotion has it planted. */
  pawsOff(): number {
    let worst = 0;
    for (const id of LEG_IDS) {
      const foot = this.cat.locomotion.feet[id];
      if (!foot.planted) continue;
      worst = Math.max(worst, this.cat.rig.pose.legs[id].position.distanceTo(foot.position));
    }
    return worst;
  }
}

describe("a cat left alone", () => {
  it("sits, washes, yawns, lies down and goes to sleep", () => {
    const watcher = new Watcher();
    let pawUp = 0;
    let widest = 0;
    let shutDuringYawn = 0;
    watcher.run(42, () => {
      const { leisure } = watcher.controller;
      const { pose } = watcher.cat.rig;
      if (leisure.act === "wash") pawUp = Math.max(pawUp, pose.legs.FL.position.y, pose.legs.FR.position.y);
      if (leisure.act === "yawn") {
        widest = Math.max(widest, watcher.cat.mouthOpen);
        shutDuringYawn = Math.max(shutDuringYawn, watcher.cat.eyesClosed);
      }
    });
    expect(watcher.story).toEqual(["sit", "wash", "yawn", "lie", "asleep"]);
    // The paw comes up to the face, well clear of the floor, and goes back down.
    expect(pawUp).toBeGreaterThan(0.15);
    expect(watcher.controller.leisure.paw).toBeNull();
    for (const id of LEG_IDS) expect(watcher.cat.locomotion.feet[id].held, id).toBe(false);
    expect(watcher.pawsOff()).toBeLessThan(1e-6);
    // A yawn is as wide as the jaw goes, with the eyes screwed shut.
    expect(widest).toBeGreaterThan(0.95);
    expect(shutDuringYawn).toBeGreaterThan(0.9);
    // Asleep: eyes shut, mouth shut, chin down.
    expect(watcher.cat.eyesClosed).toBeGreaterThan(0.9);
    expect(watcher.cat.mouthOpen).toBeLessThan(0.01);
  });

  it("wakes, yawns, gets up for a stretch, and settles down again", () => {
    const watcher = new Watcher();
    let lowestChest = Infinity;
    let rumpThen = 0;
    let worstReach = 0;
    let chinDown = Infinity;
    const start = watcher.cat.locomotion.chest.z;
    watcher.run(130, () => {
      const { leisure } = watcher.controller;
      const locomotion = watcher.cat.locomotion;
      if (leisure.asleep) chinDown = Math.min(chinDown, watcher.cat.rig.pose.headPosition.y - locomotion.chest.y);
      if (leisure.act !== "stretch") return;
      for (const id of LEG_IDS) worstReach = Math.max(worstReach, watcher.cat.rig.reachError[id]);
      // The stretch waits for the cat to get up first: only the bow itself is measured here.
      if (locomotion.bow < 0.9) return;
      if (locomotion.chest.y < lowestChest) {
        lowestChest = locomotion.chest.y;
        rumpThen = locomotion.pelvis.y;
      }
    });
    expect(watcher.story).toEqual([
      "sit", "wash", "yawn", "lie", "asleep",
      "awake", "yawn", "stretch", "stand",
      "sit", "wash", "lie", "asleep",
    ]);
    // Sleep takes the head down below the shoulders.
    expect(chinDown).toBeLessThan(-0.01);
    // The bottom of the bow: chest nearly on the floor, rump still up where it stands.
    expect(lowestChest).toBeLessThan(0.14);
    expect(rumpThen).toBeGreaterThan(0.19);
    // No leg was asked to reach further than it can.
    expect(worstReach).toBeLessThan(0.002);
    // It came up out of the bow forwards, over its paws.
    const travelled = watcher.cat.locomotion.chest.z - start;
    expect(travelled).toBeGreaterThan(0.08);
    expect(travelled).toBeLessThan(0.2);
  });

  it("keeps its forepaws where it put them all through a bow", () => {
    const watcher = new Watcher();
    watcher.run(0.5);
    watcher.controller.leisure.begin("stretch");
    const planted = new Map<string, THREE.Vector3>();
    let worstSlide = 0;
    let watched = 0;
    watcher.run(4.5, () => {
      const locomotion = watcher.cat.locomotion;
      // Only while the chest is down: on the way there and back the paws are being walked.
      if (locomotion.bow < 0.999) {
        planted.clear();
        return;
      }
      for (const id of ["FL", "FR"] as const) {
        const toes = new THREE.Vector3().setFromMatrixPosition(watcher.cat.skeleton.bone(`toesF.${id[1]}`).matrixWorld);
        const anchor = planted.get(id);
        if (anchor) worstSlide = Math.max(worstSlide, Math.hypot(toes.x - anchor.x, toes.z - anchor.z));
        else planted.set(id, toes);
      }
      watched += 1;
    });
    // The bottom of the bow is held for most of a second and a half.
    expect(watched).toBeGreaterThan(60);
    expect(worstSlide).toBeLessThan(0.0005);
    expect(watcher.controller.leisure.act).toBe("none");
  });

  it("has a stretch when it is told to get up from lying down", () => {
    const watcher = new Watcher();
    watcher.pressSit();
    watcher.pressSit();
    expect(watcher.controller.posture).toBe("lie");
    watcher.pressSit();
    expect(watcher.controller.posture).toBe("stand");
    let bowed = 0;
    watcher.run(3, () => {
      bowed = Math.max(bowed, watcher.cat.locomotion.bow);
    });
    expect(watcher.story).toContain("stretch");
    expect(bowed).toBeGreaterThan(0.99);
  });

  it("does not bow where there is no floor for its paws, or a wall in the way", () => {
    // On a table, nose to the edge.
    const table = new BoxEnvironment().addBox(-0.5, 0, -0.6, 0.5, 0.5, 0.3);
    const high = new Watcher(table);
    high.cat.place(new THREE.Vector3(0, 0.5, 0.06), 0);
    high.run(0.5);
    high.controller.leisure.begin("stretch");
    let bowed = 0;
    high.run(2, () => {
      bowed = Math.max(bowed, high.cat.locomotion.bow);
    });
    expect(bowed).toBe(0);
    expect(high.cat.locomotion.chest.y).toBeGreaterThan(0.65);

    // On the floor, nose to a wall.
    const walled = new Watcher(new BoxEnvironment().addBox(-1, 0, 0.42, 1, 1, 0.6));
    walled.run(0.5);
    walled.controller.leisure.begin("stretch");
    walled.run(2, () => {
      bowed = Math.max(bowed, walled.cat.locomotion.bow);
    });
    expect(bowed).toBe(0);
  });

  it("drops what it is doing the moment it is asked for something", () => {
    // Half-way through a wash, with a paw at its face.
    const washing = new Watcher();
    washing.pressSit();
    washing.controller.leisure.begin("wash");
    washing.run(2.2);
    expect(washing.controller.leisure.paw).not.toBeNull();
    washing.command.moveZ = 1;
    washing.run(0.4);
    expect(washing.controller.leisure.act).toBe("none");
    expect(washing.controller.leisure.paw).toBeNull();
    expect(washing.controller.posture).toBe("stand");
    const from = washing.cat.locomotion.chest.z;
    washing.run(1.5);
    expect(washing.cat.locomotion.chest.z - from).toBeGreaterThan(0.8);
    expect(washing.cat.mouthOpen).toBeLessThan(0.01);

    // At the bottom of a bow.
    const bowing = new Watcher();
    bowing.run(0.5);
    bowing.controller.leisure.begin("stretch");
    bowing.run(1.8);
    expect(bowing.cat.locomotion.chest.y).toBeLessThan(0.14);
    bowing.command.moveX = 1;
    bowing.run(1.2);
    expect(bowing.controller.leisure.act).toBe("none");
    expect(bowing.cat.locomotion.bow).toBeLessThan(0.02);
    expect(bowing.cat.locomotion.chest.y).toBeGreaterThan(0.19);
    expect(bowing.cat.locomotion.chest.x).toBeGreaterThan(0.3);

    // In the middle of a yawn.
    const yawning = new Watcher();
    yawning.pressSit();
    yawning.controller.leisure.begin("yawn");
    yawning.run(1.3);
    expect(yawning.cat.mouthOpen).toBeGreaterThan(0.9);
    yawning.command.meow = true;
    yawning.run(STEP);
    yawning.command.meow = false;
    yawning.run(1.2);
    expect(yawning.controller.leisure.act).toBe("none");
    expect(yawning.cat.mouthOpen).toBeLessThan(0.05);
    expect(yawning.cat.eyesClosed).toBeLessThan(0.05);
  });

  it("lets the world know what it has started on", () => {
    const heard: string[] = [];
    const controller = new CatController(new Cat(new BoxEnvironment()), { onLeisure: (act) => heard.push(act) });
    const command = createCommand();
    for (let time = 0; time < 30; time += STEP) controller.update(STEP, command);
    // Each once, as it begins.
    expect(heard).toEqual(["wash", "yawn"]);
  });

  it("stays as it was put when it has been told not to please itself", () => {
    const watcher = new Watcher();
    watcher.controller.autoRest = false;
    watcher.run(45);
    expect(watcher.story).toEqual([]);
    expect(watcher.cat.eyesClosed).toBe(0);
  });

  it("sits where it was sat, and still washes and yawns there", () => {
    const watcher = new Watcher();
    watcher.pressSit();
    watcher.run(60);
    // Sat down by hand it does not lie down of its own accord.
    expect(watcher.story).toEqual(["sit", "wash", "yawn"]);
  });
});
