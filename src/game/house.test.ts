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
    // The chest well up, and the hips down on the haunches.
    expect(chest.y - 0.06).toBeGreaterThan(0.34);
    expect(pelvis.y - 0.06).toBeLessThan(0.13);
  });
});
