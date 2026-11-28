import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LEG_IDS, type LegId } from "./anatomy";
import { Cat } from "./cat";
import { CatController, createCommand, type CatCommand, type CatSenses } from "./controller";
import { BoxEnvironment } from "./environment";

/**
 * The hunt, as far as the cat alone is concerned: how it gathers itself
 * before a spring and wiggles, how it comes down on what it sprang at, what
 * it does with it then, and what it does about prey it cannot reach.
 */

const STEP = 1 / 60;
const HIND = ["HL", "HR"] as const;
const FORE = ["FL", "FR"] as const;

class Hunter {
  readonly cat: Cat;
  readonly controller: CatController;
  readonly command: CatCommand = createCommand();
  time = 0;
  /** Where the forepaws came down each time the cat sprang. */
  readonly pounces: THREE.Vector3[] = [];
  chatters = 0;
  /** What the cat finds under its paws when it lands. */
  caught = false;

  constructor(environment = new BoxEnvironment(), senses: CatSenses = {}) {
    this.cat = new Cat(environment);
    this.controller = new CatController(this.cat, {
      ...senses,
      onPounce: (paws) => {
        this.pounces.push(paws.clone());
        return this.caught;
      },
      onChatter: () => {
        this.chatters += 1;
      },
    });
    // Nothing but what it is told to do: no sitting down half-way through a test.
    this.controller.autoRest = false;
  }

  run(seconds: number, each?: () => void): void {
    const end = this.time + seconds;
    while (this.time < end - 1e-9) {
      this.controller.update(STEP, this.command);
      this.time += STEP;
      each?.();
    }
  }

  /** Holds the jump button for a while without letting go of it. */
  aim(seconds: number, each?: () => void): void {
    this.command.jump = true;
    this.run(seconds, each);
  }

  /** Lets go of the jump button and runs until the cat is back on the ground, and then for `after` seconds more. */
  release(after = 0, each?: () => void): void {
    this.command.jump = false;
    this.run(STEP, each);
    let guard = 0;
    while (this.controller.jump.active && guard < 600) {
      this.run(STEP, each);
      guard += 1;
    }
    if (after > 0) this.run(after, each);
  }

  paw(id: LegId): THREE.Vector3 {
    return this.cat.rig.pose.legs[id].position;
  }

  reach(): number {
    let worst = 0;
    for (const id of LEG_IDS) worst = Math.max(worst, this.cat.rig.reachError[id]);
    return worst;
  }
}

/** Counts the times a series crosses its own middle going up. */
function swings(samples: readonly number[]): number {
  const middle = (Math.min(...samples) + Math.max(...samples)) / 2;
  let count = 0;
  for (let index = 1; index < samples.length; index += 1) {
    if ((samples[index - 1] as number) < middle && (samples[index] as number) >= middle) count += 1;
  }
  return count;
}

describe("a cat about to spring", () => {
  it("gathers itself: chest down, rump up, hind paws drawn under it", () => {
    const hunter = new Hunter();
    hunter.run(0.4);
    const stood = Object.fromEntries(LEG_IDS.map((id) => [id, hunter.paw(id).clone()])) as Record<LegId, THREE.Vector3>;
    const tall = hunter.cat.locomotion.chest.y;
    const tail = hunter.cat.tail.points;
    const tip = tail[tail.length - 1] as THREE.Vector3;
    const carried = tip.y;
    let worstReach = 0;
    hunter.aim(1.1, () => {
      worstReach = Math.max(worstReach, hunter.reach());
    });
    const locomotion = hunter.cat.locomotion;
    // Brisket nearly on the floor, and the rump left higher than the shoulders.
    expect(locomotion.chest.y).toBeLessThan(tall - 0.06);
    expect(locomotion.chest.y).toBeGreaterThan(0.125);
    expect(locomotion.pelvis.y).toBeGreaterThan(locomotion.chest.y + 0.015);
    // The hind paws have been stepped forward under the hips, and the hips have come forward
    // with them as the back bunched up; the forepaws have not moved.
    for (const id of HIND) {
      const forward = locomotion.feet[id].position.z - stood[id].z;
      expect(forward, id).toBeGreaterThan(0.04);
      expect(forward, id).toBeLessThan(0.1);
    }
    expect(locomotion.stretch).toBeLessThan(0.92);
    expect(locomotion.stretch).toBeGreaterThan(0.8);
    for (const id of FORE) expect(locomotion.feet[id].position.distanceTo(stood[id]), id).toBeLessThan(1e-9);
    expect(worstReach).toBeLessThan(0.002);
    // Tail out low and level behind it, not carried up as it was.
    expect(tip.y).toBeLessThan(carried - 0.08);
    expect(Math.abs(tip.y - (tail[0] as THREE.Vector3).y)).toBeLessThan(0.06);
  });

  it("wiggles its hips and treads its hind paws, with its head dead still", () => {
    const hunter = new Hunter();
    hunter.run(0.4);
    hunter.aim(1.3);
    expect(hunter.controller.wiggling).toBe(true);
    const cat = hunter.cat;
    const locomotion = cat.locomotion;
    const hips: number[] = [];
    const tailTip: number[] = [];
    const head = cat.rig.pose.headPosition.clone();
    const fore = Object.fromEntries(FORE.map((id) => [id, hunter.paw(id).clone()])) as Record<"FL" | "FR", THREE.Vector3>;
    const lifted = { HL: 0, HR: 0 };
    const treads = { HL: 0, HR: 0 };
    const down = { HL: true, HR: true };
    const planted = { HL: locomotion.feet.HL.position.clone(), HR: locomotion.feet.HR.position.clone() };
    let bothUp = 0;
    let worstSlide = 0;
    let worstHead = 0;
    let worstFore = 0;
    let worstReach = 0;
    let rump = 0;
    let thigh = 0;
    const offset = new THREE.Vector3();
    const duration = 1.5;
    hunter.aim(duration, () => {
      hips.push(locomotion.pelvis.x);
      tailTip.push((cat.tail.points[cat.tail.points.length - 1] as THREE.Vector3).x);
      worstHead = Math.max(worstHead, cat.rig.pose.headPosition.distanceTo(head));
      for (const id of FORE) worstFore = Math.max(worstFore, hunter.paw(id).distanceTo(fore[id]));
      worstReach = Math.max(worstReach, hunter.reach());
      if (!locomotion.feet.HL.planted && !locomotion.feet.HR.planted) bothUp += 1;
      for (const id of HIND) {
        const foot = locomotion.feet[id];
        if (foot.planted) {
          if (!down[id]) {
            // Back down: where it was, near enough.
            treads[id] += 1;
            worstSlide = Math.max(worstSlide, Math.hypot(foot.position.x - planted[id].x, foot.position.z - planted[id].z));
            planted[id].copy(foot.position);
          } else {
            // A paw on the ground does not move.
            expect(foot.position.distanceTo(planted[id])).toBeLessThan(1e-9);
          }
        } else {
          lifted[id] = Math.max(lifted[id], foot.position.y - planted[id].y);
        }
        down[id] = foot.planted;
      }
      rump = Math.max(rump, cat.flesh.displacement("rump.L", offset).length());
      thigh = Math.max(thigh, cat.flesh.displacement("bicepsFemoris.L", offset).length());
    });
    // The hips go a centimetre and more to either side, three to five times a second.
    expect(Math.min(...hips)).toBeLessThan(-0.012);
    expect(Math.max(...hips)).toBeGreaterThan(0.012);
    const rate = swings(hips) / duration;
    expect(rate).toBeGreaterThan(3);
    expect(rate).toBeLessThan(5);
    // Each hind paw is picked up and put down again in turn, where it was.
    for (const id of HIND) {
      expect(treads[id], id).toBeGreaterThanOrEqual(4);
      expect(lifted[id], id).toBeGreaterThan(0.008);
      expect(lifted[id], id).toBeLessThan(0.03);
    }
    expect(Math.abs(treads.HL - treads.HR)).toBeLessThanOrEqual(1);
    expect(bothUp).toBe(0);
    expect(worstSlide).toBeLessThan(0.006);
    // None of which reaches the front of the cat: forepaws planted, head where it was.
    expect(worstFore).toBeLessThan(1e-9);
    expect(worstHead).toBeLessThan(0.0015);
    expect(worstReach).toBeLessThan(0.002);
    // What is loose on the haunches is thrown about by it, as far as its slack and no further; and the tail is carried along.
    const slack = cat.anatomy.softMasses.find((mass) => mass.name === "rump.L")?.travel ?? 0;
    expect(rump).toBeGreaterThan(0.005);
    expect(rump).toBeLessThanOrEqual(slack + 1e-9);
    expect(thigh).toBeGreaterThan(0.002);
    expect(Math.max(...tailTip) - Math.min(...tailTip)).toBeGreaterThan(0.05);
  });

  it("springs from wherever in the wiggle it is let go, and comes down uncoiled", () => {
    // Let go at four different moments of the wiggle: paw up or paw down, it goes.
    for (const extra of [0, 0.05, 0.11, 0.17]) {
      const hunter = new Hunter();
      hunter.run(0.4);
      hunter.aim(1.4 + extra);
      const from = hunter.cat.locomotion.chest.z;
      let worstReach = 0;
      hunter.release(0.8, () => {
        // In the air the forelegs strain for the landing, and are meant to; on the ground nothing is asked to over-reach.
        if (!hunter.controller.jump.airborne) worstReach = Math.max(worstReach, hunter.reach());
      });
      const locomotion = hunter.cat.locomotion;
      expect(locomotion.chest.z - from, `after ${extra}`).toBeGreaterThan(0.5);
      expect(locomotion.coil).toBe(0);
      expect(locomotion.hipSway).toBe(0);
      expect(hunter.controller.wiggling).toBe(false);
      for (const id of LEG_IDS) {
        expect(locomotion.feet[id].planted, id).toBe(true);
        expect(locomotion.feet[id].held, id).toBe(false);
      }
      expect(worstReach).toBeLessThan(0.002);
      expect(locomotion.chest.y).toBeGreaterThan(0.2);
    }
  });
});

describe("a pounce", () => {
  const prey = new THREE.Vector3(0.12, 0.005, 0.95);

  function spring(hunter: Hunter, each?: () => void): void {
    hunter.controller.prey = prey;
    hunter.run(0.4);
    hunter.aim(0.9);
    expect(hunter.controller.aimValid).toBe(true);
    expect(hunter.controller.aim.kind).toBe("pounce");
    hunter.command.jump = false;
    hunter.run(STEP);
    let guard = 0;
    // Up to the moment the forepaws come down.
    while (hunter.pounces.length === 0 && guard < 300) {
      hunter.run(STEP, each);
      guard += 1;
    }
  }

  it("turns to face what it is after and comes down with both forepaws on it", () => {
    const hunter = new Hunter();
    let apex = 0;
    const centre = new THREE.Vector3();
    spring(hunter, () => {
      apex = Math.max(apex, hunter.cat.centre(centre).y);
    });
    expect(hunter.pounces).toHaveLength(1);
    const paws = hunter.pounces[0] as THREE.Vector3;
    expect(Math.hypot(paws.x - prey.x, paws.z - prey.z)).toBeLessThan(0.005);
    // Side by side, closer together than they stand, and each within a paw's width of the mark.
    const left = hunter.paw("FL");
    const right = hunter.paw("FR");
    expect(left.distanceTo(right)).toBeLessThan(0.05);
    for (const paw of [left, right]) {
      expect(Math.hypot(paw.x - prey.x, paw.z - prey.z)).toBeLessThan(0.03);
      expect(paw.y).toBeLessThan(0.002);
    }
    // It came down on it from above, rump still in the air.
    expect(apex).toBeGreaterThan(0.3);
    expect(apex).toBeLessThan(0.6);
    const pose = hunter.cat.rig.pose;
    expect(pose.pelvisPosition.y).toBeGreaterThan(pose.chestPosition.y + 0.04);
    // And facing it: the line of the body runs through the mark.
    const heading = Math.atan2(pose.chestPosition.x - pose.pelvisPosition.x, pose.chestPosition.z - pose.pelvisPosition.z);
    expect(Math.abs(heading - Math.atan2(prey.x - pose.pelvisPosition.x, prey.z - pose.pelvisPosition.z))).toBeLessThan(0.03);
  });

  it("holds what it has caught down, eats it where it lies, and gets up", () => {
    const hunter = new Hunter();
    hunter.caught = true;
    spring(hunter);
    const cat = hunter.cat;
    const controller = hunter.controller;
    const held = { FL: hunter.paw("FL").clone(), FR: hunter.paw("FR").clone() };
    const mouth = new THREE.Vector3();
    let nearest = Infinity;
    let widest = 0;
    let ate = 0;
    let worstSlide = 0;
    let worstReach = 0;
    // Through the landing, the pause over it, and the eating of it.
    hunter.run(0.2);
    let guard = 0;
    while ((controller.jump.active || controller.pinning > 0 || controller.eating > 0) && guard < 600) {
      hunter.run(STEP);
      guard += 1;
      for (const id of FORE) worstSlide = Math.max(worstSlide, hunter.paw(id).distanceTo(held[id]));
      worstReach = Math.max(worstReach, hunter.reach());
      if (controller.eating > 0) {
        ate += STEP;
        controller.mouth(mouth);
        nearest = Math.min(nearest, mouth.distanceTo(prey));
        widest = Math.max(widest, cat.mouthOpen);
      }
    }
    // The paws never left it, the mouth went down to it and worked at it.
    expect(worstSlide).toBeLessThan(1e-9);
    expect(ate).toBeGreaterThan(0.6);
    expect(nearest).toBeLessThan(0.04);
    expect(widest).toBeGreaterThan(0.2);
    expect(worstReach).toBeLessThan(0.002);
    // Then up, paws back under it, mouth shut.
    hunter.run(1.4);
    const locomotion = cat.locomotion;
    expect(locomotion.chest.y).toBeGreaterThan(0.205);
    expect(cat.mouthOpen).toBeLessThan(0.02);
    for (const id of LEG_IDS) {
      const foot = locomotion.feet[id];
      expect(foot.held, id).toBe(false);
      expect(foot.planted, id).toBe(true);
      expect(Math.hypot(foot.position.x - foot.home.x, foot.position.z - foot.home.z), id).toBeLessThan(0.035);
    }
  });

  it("looks at its empty paws when it has missed, and does not eat thin air", () => {
    const hunter = new Hunter();
    spring(hunter);
    let ate = false;
    let pinned = 0;
    hunter.run(1.6, () => {
      if (hunter.controller.eating > 0) ate = true;
      if (hunter.controller.pinning > 0 && !hunter.controller.jump.active) pinned += STEP;
    });
    expect(ate).toBe(false);
    expect(pinned).toBeGreaterThan(0.3);
    expect(pinned).toBeLessThan(0.6);
    expect(hunter.cat.locomotion.chest.y).toBeGreaterThan(0.205);
  });

  it("takes its paws off it the moment it is wanted elsewhere", () => {
    const hunter = new Hunter();
    hunter.caught = true;
    spring(hunter);
    hunter.run(0.35);
    expect(hunter.controller.pinning).toBeGreaterThan(0);
    const from = hunter.cat.locomotion.chest.z;
    hunter.command.moveZ = 1;
    hunter.run(1);
    expect(hunter.controller.pinning).toBe(0);
    expect(hunter.controller.eating).toBe(0);
    for (const id of FORE) expect(hunter.cat.locomotion.feet[id].held, id).toBe(false);
    expect(hunter.cat.locomotion.chest.z - from).toBeGreaterThan(0.6);
  });

  it("will not spring at what it could not land on", () => {
    const tries: [string, THREE.Vector3, BoxEnvironment][] = [
      ["too far", new THREE.Vector3(0, 0.005, 2.2), new BoxEnvironment()],
      ["under its nose", new THREE.Vector3(0, 0.005, 0.3), new BoxEnvironment()],
      ["behind it", new THREE.Vector3(0, 0.005, -0.9), new BoxEnvironment()],
      ["off to one side", new THREE.Vector3(0.9, 0.005, 0.5), new BoxEnvironment()],
      ["up in the air", new THREE.Vector3(0, 0.6, 0.9), new BoxEnvironment()],
      ["up on a table", new THREE.Vector3(0, 0.505, 0.9), new BoxEnvironment().addBox(-0.5, 0, 0.6, 0.5, 0.5, 1.4)],
      ["the far side of a wall", new THREE.Vector3(0, 0.005, 1.0), new BoxEnvironment().addBox(-1, 0, 0.5, 1, 1.2, 0.56)],
    ];
    for (const [why, where, environment] of tries) {
      const hunter = new Hunter(environment);
      hunter.controller.prey = where;
      hunter.run(0.3);
      hunter.aim(0.6);
      expect(hunter.controller.aimValid ? hunter.controller.aim.kind : "none", why).not.toBe("pounce");
    }
    // A toy will do when there is nothing alive to be had, and what is alive comes first.
    const playful = new Hunter();
    playful.controller.toy = new THREE.Vector3(-0.1, 0.03, 0.8);
    playful.run(0.3);
    playful.aim(0.6);
    expect(playful.controller.aim.kind).toBe("pounce");
    expect(playful.controller.jump.paws.x).toBeCloseTo(-0.1, 2);
    playful.controller.prey = new THREE.Vector3(0.15, 0.005, 0.9);
    playful.aim(0.2);
    expect(playful.controller.jump.paws.x).toBeCloseTo(0.15, 2);
  });
});

describe("what to spring at", () => {
  it("is not prey that is in the air", () => {
    const hunter = new Hunter();
    // Low enough to be come down on, if it were only sitting still.
    hunter.controller.prey = new THREE.Vector3(0.1, 0.12, 0.9);
    hunter.controller.preySitting = false;
    hunter.run(0.3);
    expect(hunter.controller.wouldPounce()).toBeNull();
    hunter.aim(0.6);
    expect(hunter.controller.aim.kind).toBe("hop");
    expect(hunter.controller.quarry).toBeNull();
    hunter.controller.preySitting = true;
    hunter.aim(0.1);
    expect(hunter.controller.aim.kind).toBe("pounce");
    expect(hunter.controller.quarry).toBe(hunter.controller.prey);
  });

  it("is somewhere to get up on rather than prey off to one side, but prey that sits in the way comes first", () => {
    // A box to get up on, a little over a metre ahead.
    const room = (): BoxEnvironment => new BoxEnvironment().addBox(-0.7, 0, 1.2, 0.7, 0.34, 2.2);
    const plain = new Hunter(room());
    plain.run(0.3);
    expect(plain.controller.wouldPounce()).toBeNull();
    plain.aim(0.6);
    expect(plain.controller.aimValid).toBe(true);
    expect(plain.controller.aim.kind).toBe("up");

    const aside = new Hunter(room());
    aside.controller.prey = new THREE.Vector3(0.4, 0.005, 0.7);
    aside.run(0.3);
    expect(aside.controller.wouldPounce()).toBeNull();
    aside.aim(0.6);
    expect(aside.controller.aim.kind).toBe("up");
    expect(aside.controller.quarry).toBeNull();
    // The same prey with no box there is sprung at.
    const open = new Hunter();
    open.controller.prey = new THREE.Vector3(0.4, 0.005, 0.7);
    open.run(0.3);
    expect(open.controller.wouldPounce()).toBe("prey");
    open.aim(0.6);
    expect(open.controller.aim.kind).toBe("pounce");

    const between = new Hunter(room());
    between.controller.prey = new THREE.Vector3(0.04, 0.005, 0.78);
    between.run(0.3);
    expect(between.controller.wouldPounce()).toBe("prey");
    between.aim(0.6);
    expect(between.controller.aim.kind).toBe("pounce");
    expect(between.controller.quarry).toBe(between.controller.prey);

    // A toy is only ever for open floor.
    const playful = new Hunter(room());
    playful.controller.toy = new THREE.Vector3(0.04, 0.03, 0.78);
    playful.run(0.3);
    expect(playful.controller.wouldPounce()).toBeNull();
    playful.aim(0.6);
    expect(playful.controller.aim.kind).toBe("up");
    const idle = new Hunter();
    idle.controller.toy = new THREE.Vector3(0.04, 0.03, 0.78);
    idle.run(0.3);
    expect(idle.controller.wouldPounce()).toBe("toy");
  });

  it("can be held down by a cat with its mouth full, but not eaten", () => {
    const hunter = new Hunter();
    hunter.caught = true;
    hunter.controller.carrying = true;
    hunter.controller.prey = new THREE.Vector3(0.12, 0.005, 0.95);
    hunter.run(0.4);
    hunter.aim(0.9);
    hunter.release();
    expect(hunter.pounces).toHaveLength(1);
    let ate = false;
    let pinned = 0;
    hunter.run(1.6, () => {
      if (hunter.controller.eating > 0) ate = true;
      if (hunter.controller.pinning > 0) pinned += STEP;
    });
    expect(ate).toBe(false);
    expect(pinned).toBeGreaterThan(0.1);
    expect(hunter.cat.locomotion.chest.y).toBeGreaterThan(0.205);
  });
});

describe("prey out of reach", () => {
  it("is watched", () => {
    const hunter = new Hunter();
    hunter.controller.prey = new THREE.Vector3(1.2, 0.9, 0.9);
    hunter.run(1);
    const pose = hunter.cat.rig.pose;
    const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(pose.headRotation);
    const wanted = new THREE.Vector3().subVectors(hunter.controller.prey, pose.headPosition).normalize();
    // Head turned as far towards it as a neck goes, and up.
    expect(nose.x).toBeGreaterThan(0.5);
    expect(nose.y).toBeGreaterThan(0.3);
    expect(nose.dot(wanted)).toBeGreaterThan(0.8);
    expect(hunter.cat.mood.hunting).toBeGreaterThan(0.3);
    // Too far off to care about.
    const bored = new Hunter();
    bored.controller.prey = new THREE.Vector3(5, 0.9, 5);
    bored.run(1);
    expect(bored.cat.mood.hunting).toBeLessThan(0.05);
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(bored.cat.rig.pose.headRotation).x).toBeLessThan(0.1);
  });

  it("is chattered at, in bursts, for as long as the cat sits and watches", () => {
    const hunter = new Hunter();
    hunter.controller.prey = new THREE.Vector3(0.3, 1.4, 1.1);
    const jaw: number[] = [];
    let chattering = 0;
    hunter.run(1.0);
    expect(hunter.chatters).toBe(0);
    hunter.run(1.2, () => {
      if (!hunter.controller.chattering) return;
      chattering += STEP;
      jaw.push(hunter.cat.mouthOpen);
    });
    expect(hunter.chatters).toBe(1);
    // Most of a second of it, the jaw going open and shut eight times and more.
    expect(chattering).toBeGreaterThan(0.6);
    expect(chattering).toBeLessThan(0.9);
    expect(swings(jaw)).toBeGreaterThanOrEqual(7);
    expect(Math.max(...jaw)).toBeGreaterThan(0.3);
    expect(Math.max(...jaw)).toBeLessThan(0.5);
    expect(Math.min(...jaw)).toBeLessThan(0.15);
    // Then quiet, mouth shut, and then again.
    hunter.run(0.25);
    expect(hunter.controller.chattering).toBe(false);
    expect(hunter.cat.mouthOpen).toBeLessThan(0.02);
    hunter.run(11);
    expect(hunter.chatters).toBeGreaterThanOrEqual(3);
    expect(hunter.chatters).toBeLessThanOrEqual(5);
  });

  it("is not chattered at by a cat with anything else to do, or at prey it could simply catch", () => {
    // Walking off stops it at once.
    const hunter = new Hunter();
    hunter.controller.prey = new THREE.Vector3(0.3, 1.4, 1.1);
    hunter.run(1.3);
    expect(hunter.controller.chattering).toBe(true);
    hunter.command.moveX = -1;
    hunter.run(STEP * 2);
    expect(hunter.controller.chattering).toBe(false);
    hunter.run(0.2);
    expect(hunter.cat.mouthOpen).toBeLessThan(0.02);

    // Something on the floor is stalked, not sworn at.
    const stalker = new Hunter();
    stalker.controller.prey = new THREE.Vector3(0.3, 0.005, 1.1);
    stalker.run(4);
    expect(stalker.chatters).toBe(0);
  });
});
