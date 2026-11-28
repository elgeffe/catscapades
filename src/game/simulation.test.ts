import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import type { Prop } from "../world/props";
import { Script } from "./script";
import { Simulation } from "./simulation";

const STEP = 1 / 60;

/** Plays a script and returns what happened. */
function play(sim: Simulation, source: string): { batted: Prop[]; fallen: Prop[]; broken: Prop[]; picked: Prop[] } {
  const seen = { batted: [] as Prop[], fallen: [] as Prop[], broken: [] as Prop[], picked: [] as Prop[] };
  sim.listen({
    bat: (prop) => seen.batted.push(prop),
    fall: (prop) => seen.fallen.push(prop),
    shatter: (prop) => seen.broken.push(prop),
    pickUp: (prop) => seen.picked.push(prop),
  });
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
  }
  return seen;
}

describe("the game, played blind", () => {
  beforeAll(async () => {
    await Simulation.create();
  });

  it("lets the cat walk about the flat", async () => {
    const sim = await Simulation.create({ human: false });
    const start = sim.cat.centre(new THREE.Vector3());
    play(sim, "n:2.5");
    const end = sim.cat.centre(new THREE.Vector3());
    expect(end.z - start.z).toBeGreaterThan(1.2);
    expect(Math.abs(end.y - 0.2)).toBeLessThan(0.15);
  });

  it("bats the mug off the desk", async () => {
    const sim = await Simulation.create({ human: false });
    sim.teleport(new THREE.Vector3(4.52, 0.7425, 3.8), Math.PI / 2);
    // The phone is in the way; it goes first. Keep batting until the mug has gone too.
    const seen = play(sim, "idle:0.4,swipe:0.8,swipe:0.8,swipe:0.8,swipe:0.8,swipe:0.8,swipe:0.8,idle:2");
    expect(seen.batted.some((prop) => prop.tag === "deskMug")).toBe(true);
    expect(seen.fallen.some((prop) => prop.tag === "deskMug") || seen.broken.some((prop) => prop.tag === "deskMug")).toBe(true);
  });

  it("carries a sock off in its mouth", async () => {
    const sim = await Simulation.create({ human: false });
    sim.teleport(new THREE.Vector3(2.98, 0, -2.95), Math.PI / 2);
    const seen = play(sim, "idle:0.3,grab:0.7,n:1.5");
    expect(seen.picked.map((prop) => prop.kind)).toEqual(["sock"]);
    expect(sim.carried).not.toBeNull();
    const sock = sim.carried as Prop;
    expect(sock.position.z).toBeGreaterThan(-2.3);
    expect(sock.position.y).toBeGreaterThan(0.1);
    play(sim, "grab:0.6,idle:1");
    expect(sim.carried).toBeNull();
    expect(sock.position.y).toBeLessThan(0.08);
  });

  it("jumps onto the coffee table", async () => {
    const sim = await Simulation.create({ human: false });
    sim.teleport(new THREE.Vector3(-1.45, 0, -1.6), -Math.PI / 2);
    play(sim, "idle:0.3,jump:0.5,idle:1.6");
    expect(sim.cat.locomotion.frontPoint.y).toBeGreaterThan(0.3);
    expect(sim.cat.locomotion.frontPoint.y).toBeLessThan(0.5);
  });

  it("knows where the sun is", async () => {
    const sim = await Simulation.create({ human: false });
    expect(sim.sunlit(new THREE.Vector3(-0.55, 0.15, -2.6))).toBe(true);
    expect(sim.sunlit(new THREE.Vector3(1.0, 0.15, 1.5))).toBe(false);
    expect(sim.sunlit(new THREE.Vector3(4.3, 0.15, 2.5))).toBe(false);
  });
});
