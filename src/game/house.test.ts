/**
 * Things in the house a cat can get into: the kitchen sink, which is a real
 * basin and not a grey square on the worktop, and the cardboard boxes, which
 * are open at the top. Each is tried by a scripted cat in the headless
 * simulation: in, settled there, and out again. And the scratching post,
 * which a cat rears up most of the way to upright to get its claws into.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Script } from "./script";
import { Simulation } from "./simulation";

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;

function play(sim: Simulation, at: readonly [number, number, number, number] | null, source: string): void {
  if (at) sim.teleport(new THREE.Vector3(at[0], at[1], at[2]), at[3] * DEGREES);
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
  }
}

async function house(): Promise<Simulation> {
  const sim = await Simulation.create({ human: false, level: "flat" });
  sim.controller.autoRest = false;
  return sim;
}

/** Where the cat's feet are: the lower of its two ends, which is what stands on things. */
function feet(sim: Simulation): number {
  return Math.min(sim.cat.locomotion.frontPoint.y, sim.cat.locomotion.rearPoint.y);
}

describe("the house", () => {
  // The sink is in the long counter at the far end of the kitchen; its middle is at (-1.1, 4.02), 0.2 below the top.
  const SINK = new THREE.Vector3(-1.1, 0.7, 4.02);

  it("has a sink a cat can get down into, and has to jump out of", async () => {
    const sim = await house();
    // Along the worktop from the fridge end, and over the edge.
    play(sim, [-0.35, 0.9, 4.0, -90], "idle:0.4,to-1.1_4.02+slow:3,idle:1");
    const centre = sim.cat.centre(new THREE.Vector3());
    expect(Math.abs(centre.x - SINK.x)).toBeLessThan(0.25);
    expect(feet(sim)).toBeLessThan(0.78);
    expect(feet(sim)).toBeGreaterThan(0.6);
    // Walking at the side does not get it out.
    play(sim, null, "e+slow:1.5,idle:0.3");
    expect(feet(sim)).toBeLessThan(0.78);
    // A jump does.
    play(sim, null, "e+jump:0.4,idle:1.5");
    expect(feet(sim)).toBeGreaterThan(0.85);
  });

  it("has boxes open at the top, that a cat can jump into and has to jump out of", async () => {
    const sim = await house();
    // The box by the sofa: on the floor at (-2.75, 0.9).
    const box = new THREE.Vector3(-2.75, 0, 0.9);
    const centre = new THREE.Vector3();
    const from = (x: number): readonly [number, number, number, number] => [box.x + x, 0, box.z, -90];
    // Walking at it is stopped by its side.
    play(sim, from(0.9), "idle:0.4,w+slow:2,idle:0.3");
    expect(sim.cat.centre(centre).x).toBeGreaterThan(box.x + 0.15);
    expect(feet(sim)).toBeLessThan(0.005);
    // A jump puts it in, on the bottom of the box: from a standing start right by it, or walking up to it.
    for (const source of ["idle:0.4,w:0.1,idle:0.5,jump:0.4,idle:1.5", "idle:0.4,w:0.2,w+jump:0.4,idle:1.5"]) {
      play(sim, from(0.75), source);
      expect(Math.hypot(sim.cat.centre(centre).x - box.x, centre.z - box.z)).toBeLessThan(0.15);
      expect(feet(sim)).toBeGreaterThan(0.01);
      expect(feet(sim)).toBeLessThan(0.05);
    }
    // Walking at a side does not get it out.
    play(sim, null, "n:1.5,idle:0.3");
    expect(Math.hypot(sim.cat.centre(centre).x - box.x, centre.z - box.z)).toBeLessThan(0.3);
    expect(feet(sim)).toBeGreaterThan(0.01);
    // A jump does.
    play(sim, null, "n+jump:0.5,idle:1.5");
    expect(sim.cat.centre(centre).z).toBeGreaterThan(box.z + 0.4);
    expect(feet(sim)).toBeLessThan(0.005);
  });

  it("has a cat that rears up a scratching post most of the way to upright, not leaning out level", async () => {
    const sim = await house();
    // Sat on the foot of the cat tree, facing the post.
    play(sim, [0.64, 0.06, -2.95, 180], "idle:0.6,scratch:1.4");
    const { chest, pelvis } = sim.cat.locomotion;
    const rise = chest.y - pelvis.y;
    const run = Math.hypot(chest.x - pelvis.x, chest.z - pelvis.z);
    expect(Math.atan2(rise, run) / DEGREES).toBeGreaterThan(45);
    // The chest well up, and the hips under it, over hind legs that are still bent.
    expect(chest.y - 0.06).toBeGreaterThan(0.34);
    expect(pelvis.y - 0.06).toBeLessThan(0.19);
  });

  it("has a cat that steps up to a post and drags one paw down it after the other, with its face out of it", async () => {
    const sim = await house();
    sim.teleport(new THREE.Vector3(0.64, 0.06, -2.95), Math.PI);
    const script = new Script("idle:0.6,scratch:4,idle:1.5");
    const centre = new THREE.Vector3();
    const environment = sim.physics.environment;
    const nose = new THREE.Vector3();
    const above = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const paws = { FL: [] as number[], FR: [] as number[] };
    const inside: [number, number] = [0, 0];
    let highest = 0;
    let settled = 0;
    let time = 0;
    while (!script.finished) {
      sim.cat.centre(centre);
      sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
      time += STEP;
      const { locomotion, rig, skeleton } = sim.cat;
      const head = skeleton.bone("head");
      nose.set(0, -0.012, 0.08).applyQuaternion(head.getWorldQuaternion(turn)).add(above.setFromMatrixPosition(head.matrixWorld));
      above.copy(nose).setY(nose.y + 0.001);
      if (environment.room(nose, above, 0.008) < 1) inside[time < 4.6 ? 0 : 1] += 1;
      // Hard at it.
      if (time > 2 && time < 4.4) for (const id of ["FL", "FR"] as const) paws[id].push(rig.pose.legs[id].position.y - 0.06);
      // And as it lets go: down on to its paws, and not up in the air first.
      if (time > 4.6) highest = Math.max(highest, locomotion.pelvis.y - 0.06);
      settled = locomotion.chest.y - 0.06;
    }
    // Letting go, its nose may brush the post on the way past.
    expect(inside[0]).toBe(0);
    expect(inside[1]).toBeLessThan(4);
    for (const id of ["FL", "FR"] as const) {
      expect(Math.min(...paws[id])).toBeGreaterThan(0.25);
      expect(Math.max(...paws[id]) - Math.min(...paws[id])).toBeGreaterThan(0.05);
    }
    // One goes down as the other goes up.
    const middle = (id: "FL" | "FR"): number => (Math.max(...paws[id]) + Math.min(...paws[id])) / 2;
    const apart = paws.FL.filter((high, index) => high > middle("FL") !== (paws.FR[index] ?? 0) > middle("FR")).length;
    expect(apart / paws.FL.length).toBeGreaterThan(0.5);
    expect(highest).toBeLessThan(0.22);
    expect(settled).toBeLessThan(0.24);
  });

  it("has a cat that keeps its chin out of the rim of its bed when it lies down in it", async () => {
    // The one it wakes up in, in the cat gym.
    const sim = await Simulation.create({ human: false, level: "tutorial" });
    sim.controller.autoRest = false;
    const environment = sim.physics.environment;
    for (const facing of [0, 90, 180, 270]) {
      play(sim, [-4.1, 0.05, 3, facing], "w:0.02,idle:0.4,sit:1.5,sit:3");
      expect(sim.controller.posture).toBe("lie");
      const head = sim.cat.skeleton.bone("head");
      const turn = head.getWorldQuaternion(new THREE.Quaternion());
      for (const [y, z, radius] of [[-0.012, 0.08, 0.008], [0.012, 0.03, 0.022]] as const) {
        const at = new THREE.Vector3(0, y, z).applyQuaternion(turn).add(new THREE.Vector3().setFromMatrixPosition(head.matrixWorld));
        expect(environment.room(at, at.clone().setY(at.y + 0.001), radius)).toBe(1);
      }
    }
  });
});
