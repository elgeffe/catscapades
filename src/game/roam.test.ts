import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Cat } from "../cat/cat";
import { CatController, createCommand } from "../cat/controller";
import type { GroundSample } from "../cat/environment";
import { BODY_RADIUS } from "../cat/locomotion";
import { Physics } from "../physics/physics";
import { buildGarden } from "../world/garden";
import { buildLevel, type Level } from "../world/level";
import { buildStreet } from "../world/street";

/**
 * A cat let loose in the flat with nobody sensible at the controls. Wherever
 * that takes it, it has to be able to walk away again: a cat that has got
 * somewhere it cannot move from is the end of the game for whoever is
 * playing. Nothing here says where the trouble is. It is found by going
 * everywhere, which is how it was found in the bed.
 */

const STEP = 1 / 60;
/** How far a cat that is tried every way on foot has to get one of those ways to count as free to go, metres. */
const FREE = 0.15;
/** And how far a leap has to take it, where no walking will: off a chair pushed in under a table there is no other way to go. */
const AWAY = 0.3;

/** The same run of chances every time, so that what goes wrong once goes wrong again. */
function chances(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

interface Patch {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Nothing lower than this is somewhere to start. */
  readonly floor: number;
}

interface Roaming {
  readonly stuck: string[];
  leaps: number;
  /** How many different heights it came down at: how much of the furniture it got onto. */
  readonly levels: Set<number>;
}

type Build = (physics: Physics, visual?: boolean) => Level;

async function flat(build: Build = buildLevel): Promise<{ physics: Physics; cat: Cat; controller: CatController }> {
  const physics = await Physics.create();
  build(physics, false);
  physics.refresh();
  const cat = new Cat(physics.environment);
  const controller = new CatController(cat);
  controller.autoRest = false;
  return { physics, cat, controller };
}

/**
 * Sets the cat down somewhere in `patch` again and again, and each time gives
 * it `seconds` of orders at random: this way and that, at every pace, and,
 * if `leaping`, taking aim and jumping at whatever is there. Whenever it has
 * been told to go for a second and has got nowhere, every way is tried in
 * turn, on foot and then, if `leaping`, by jumping; a cat that then has
 * still not got anywhere is stuck, and where it was is written down.
 */
async function roam(patch: Patch, episodes: number, seconds: number, seed: number, leaping: boolean, build: Build = buildLevel): Promise<Roaming> {
  const { physics, cat, controller } = await flat(build);
  const environment = physics.environment;
  const random = chances(seed);
  const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
  const at = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const from = new THREE.Vector3();
  const inside = new Set<number>();
  const command = createCommand();
  const result: Roaming = { stuck: [], leaps: 0, levels: new Set() };
  const half = cat.locomotion.restLength / 2;

  /** Whether a jump some way or other takes it somewhere else: what whoever is playing would try next. */
  const leapsAway = (): boolean => {
    for (let direction = 0; direction < 8; direction += 1) {
      const yaw = (direction / 8) * Math.PI * 2;
      command.moveX = Math.sin(yaw);
      command.moveZ = Math.cos(yaw);
      // Long enough held to have turned that way and taken aim.
      command.jump = true;
      for (let index = 0; index < 40; index += 1) controller.update(STEP, command);
      command.jump = false;
      command.moveX = 0;
      command.moveZ = 0;
      let flew = false;
      for (let index = 0; index < 180; index += 1) {
        controller.update(STEP, command);
        if (controller.jump.active) flew = true;
        else if (flew || index > 6) break;
      }
      if (flew) result.leaps += 1;
      if (cat.centre(centre).distanceTo(from) > AWAY) return true;
    }
    return false;
  };

  const setDown = (): boolean => {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const x = patch.minX + random() * (patch.maxX - patch.minX);
      const z = patch.minZ + random() * (patch.maxZ - patch.minZ);
      const yaw = random() * Math.PI * 2;
      if (!environment.sampleGround(x, z, 2.3, -0.2, sample) || sample.y < patch.floor) continue;
      const y = sample.y;
      if (environment.headroom(x, y + 0.02, z, 0.4) < 0.3) continue;
      // Both ends of it somewhere a cat could have got to: on the same thing, and in nothing.
      let fits = true;
      for (const end of [-1, 1]) {
        const ex = x + Math.sin(yaw) * half * end;
        const ez = z + Math.cos(yaw) * half * end;
        if (!environment.sampleGround(ex, ez, 2.3, -0.2, sample) || Math.abs(sample.y - y) > 0.02) fits = false;
        else if (physics.ballIsIn(at.set(ex, y + environment.stepHeight + BODY_RADIUS, ez), BODY_RADIUS, inside).size > 0) fits = false;
      }
      if (!fits) continue;
      cat.place(at.set(x, y, z), yaw);
      return true;
    }
    return false;
  };

  for (let episode = 0; episode < episodes; episode += 1) {
    if (!setDown()) continue;
    let left = 0;
    let asked = 0;
    let going = false;
    let inAir = false;
    for (let time = 0; time < seconds; time += STEP) {
      if (left <= 0) {
        left = 0.3 + random() * 1.4;
        const kind = random();
        const yaw = random() * Math.PI * 2;
        const amount = kind < 0.1 ? 0 : kind < 0.3 ? 0.5 : 1;
        command.moveX = Math.sin(yaw) * amount;
        command.moveZ = Math.cos(yaw) * amount;
        command.sprint = random() < 0.2;
        command.sneak = !command.sprint && random() < 0.12;
        // Held, it takes aim that way; and it leaps when the next order lets go.
        command.jump = leaping && random() < 0.22;
        if (command.jump) {
          left = 0.25 + random();
          command.sprint = false;
          command.sneak = false;
        }
        going = amount > 0 && !command.jump;
        asked = 0;
        cat.centre(from);
      }
      left -= STEP;
      controller.update(STEP, command);
      if (controller.jump.active) {
        if (!inAir) result.leaps += 1;
        inAir = true;
        asked = 0;
        continue;
      }
      if (inAir) {
        inAir = false;
        cat.centre(from);
        result.levels.add(Math.round(from.y * 10));
      }
      if (!going) continue;
      asked += STEP;
      if (asked < 1) continue;
      cat.centre(centre);
      const went = Math.hypot(centre.x - from.x, centre.z - from.z);
      asked = 0;
      from.copy(centre);
      // Getting nowhere is not being stuck: this may be a wall, or the edge of a table. Is there any way to go?
      if (went > 0.02) continue;
      const where = `(${centre.x.toFixed(2)}, ${centre.y.toFixed(2)}, ${centre.z.toFixed(2)})`;
      let best = 0;
      command.sprint = false;
      command.sneak = false;
      command.jump = false;
      for (let direction = 0; direction < 8 && best < FREE; direction += 1) {
        const yaw = (direction / 8) * Math.PI * 2;
        command.moveX = Math.sin(yaw);
        command.moveZ = Math.cos(yaw);
        for (let index = 0; index < 72; index += 1) controller.update(STEP, command);
        cat.centre(centre);
        best = Math.max(best, Math.hypot(centre.x - from.x, centre.z - from.z));
      }
      left = 0;
      if (best >= FREE) continue;
      if (leaping && leapsAway()) continue;
      result.stuck.push(`time ${episode + 1}, ${time.toFixed(1)} s in, at ${where}`);
      break;
    }
  }
  return result;
}

describe("a cat let loose in the flat", () => {
  it("can always walk away from wherever it has got to on the bed", async () => {
    // Up among the pillows and along every edge of it: this is where it used to end up with its chest in the mattress.
    const roaming = await roam({ minX: 4.1, maxX: 5.95, minZ: -2.45, maxZ: -0.95, floor: 0.4 }, 40, 15, 7, false);
    expect(roaming.stuck).toEqual([]);
  }, 30000);

  it("can always walk away from wherever it has leapt to, anywhere at all", async () => {
    const roaming = await roam({ minX: -4.0, maxX: 6.1, minZ: -3.6, maxZ: 4.4, floor: -0.1 }, 36, 15, 4242, true);
    expect(roaming.stuck).toEqual([]);
    // It did get about: onto things, and things at a good many different heights.
    expect(roaming.leaps).toBeGreaterThan(60);
    expect(roaming.levels.size).toBeGreaterThan(6);
  }, 30000);

  it("comes out on top of whatever it finds itself inside", async () => {
    const { physics, cat, controller } = await flat();
    const environment = physics.environment;
    const command = createCommand();
    const centre = new THREE.Vector3();
    // Put down in the middle of the mattress, and in the sofa where its back meets its arm.
    for (const [x, y, z] of [[5.0, 0.2, -1.7], [-3.6, 0.3, -0.85]] as const) {
      cat.place(new THREE.Vector3(x, y, z), 0.6);
      for (let index = 0; index < 30; index += 1) controller.update(STEP, command);
      for (const point of [cat.locomotion.frontPoint, cat.locomotion.rearPoint]) {
        expect(point.y, `stands higher than it was put at (${x}, ${z})`).toBeGreaterThan(y + 0.1);
        expect(environment.headroom(point.x, point.y + 0.04, point.z, 0.01), `stands in nothing at (${x}, ${z})`).toBeGreaterThan(0);
      }
      // And is as free to walk about there as if it had jumped up.
      cat.centre(centre);
      const from = centre.clone();
      let best = 0;
      for (let direction = 0; direction < 8 && best < 0.2; direction += 1) {
        const yaw = (direction / 8) * Math.PI * 2;
        command.moveX = Math.sin(yaw);
        command.moveZ = Math.cos(yaw);
        for (let index = 0; index < 72; index += 1) controller.update(STEP, command);
        best = Math.max(best, cat.centre(centre).distanceTo(from));
      }
      command.moveX = 0;
      command.moveZ = 0;
      expect(best, `walks away from (${x}, ${z})`).toBeGreaterThan(0.2);
    }
  });
});

describe("a cat let loose out of doors", () => {
  it("can always walk or jump on from wherever it has got to in the garden", async () => {
    const roaming = await roam({ minX: -7.0, maxX: 7.0, minZ: -6.0, maxZ: 6.0, floor: -0.1 }, 36, 15, 1717, true, buildGarden);
    expect(roaming.stuck).toEqual([]);
    expect(roaming.leaps).toBeGreaterThan(40);
    expect(roaming.levels.size).toBeGreaterThan(4);
  }, 30000);

  it("can always walk or jump on from wherever it has got to in the street", async () => {
    const roaming = await roam({ minX: -10.0, maxX: 7.2, minZ: -11.6, maxZ: 9.0, floor: -0.1 }, 36, 15, 2323, true, buildStreet);
    expect(roaming.stuck).toEqual([]);
    expect(roaming.leaps).toBeGreaterThan(40);
    expect(roaming.levels.size).toBeGreaterThan(4);
  }, 30000);

  it("can always walk away from wherever it has got to on, in or under the things in the street that are most trouble", async () => {
    // The van, inside and out; the car; and the slide.
    for (const [patch, seed] of [
      [{ minX: -8.0, maxX: -2.0, minZ: -2.0, maxZ: 0.6, floor: 0.4 }, 11],
      [{ minX: 4.2, maxX: 6.2, minZ: -7.0, maxZ: -2.8, floor: 0.5 }, 12],
      [{ minX: -7.0, maxX: -2.4, minZ: 5.9, maxZ: 7.3, floor: -0.1 }, 13],
    ] as const) {
      const roaming = await roam(patch, 14, 12, seed, true, buildStreet);
      expect(roaming.stuck).toEqual([]);
    }
  }, 40000);
});
