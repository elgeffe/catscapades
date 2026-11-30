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

  it("can walk away from the coffee table whichever side it walked into it from", async () => {
    // Its lower shelf is a step the paws can reach, under a top there is no room to stand under.
    const sim = await Simulation.create({ human: false });
    const table = { x: -2.15, z: -1.6 };
    const centre = new THREE.Vector3();
    const away = (): number => Math.hypot(sim.cat.centre(centre).x - table.x, centre.z - table.z);
    // Every side but the one the sofa is on.
    for (const from of [0, 45, 90, 135, 180, 225, 315]) {
      const angle = (from * Math.PI) / 180;
      sim.teleport(new THREE.Vector3(table.x + Math.sin(angle), 0, table.z + Math.cos(angle)), angle + Math.PI);
      let highest = 0;
      const towards = new Script(`idle:0.2,yaw${(from + 180) % 360}:1.8`);
      while (!towards.finished) {
        sim.cat.centre(centre);
        sim.step(STEP, towards.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
        highest = Math.max(highest, sim.cat.locomotion.frontPoint.y, sim.cat.locomotion.rearPoint.y);
      }
      expect(away(), `walked up to it from ${from}`).toBeLessThan(0.7);
      expect(highest, `kept its paws off the shelf, from ${from}`).toBeLessThan(0.05);
      play(sim, `yaw${from}:2.5`);
      expect(away(), `walked away again, from ${from}`).toBeGreaterThan(1.5);
    }
  });

  it("gets down off the kitchen cupboards with the jump held, and turns round at the end of them", async () => {
    const sim = await Simulation.create({ human: false });
    const centre = new THREE.Vector3();
    // There is not room under the ceiling for the high arc a held jump asks for.
    sim.teleport(new THREE.Vector3(-3.0, 2.18, 4.12), -Math.PI / 2);
    play(sim, "idle:0.3,jump+yaw180:1.0,idle:1.8");
    expect(sim.cat.centre(centre).y, "came down onto the counter").toBeLessThan(1.3);
    // At the east end, nose to the drop: the way back is the way it came, and the shelf is barely wider than the cat is long.
    sim.teleport(new THREE.Vector3(-2.2, 2.18, 4.03), Math.PI / 2);
    play(sim, "idle:0.3,yaw90:0.8,yaw200:0.4,yaw270:2.0");
    expect(sim.cat.centre(centre).x, "went back along the cupboards").toBeLessThan(-3.2);
    expect(centre.y).toBeGreaterThan(2.3);
  });

  it("has more than one way down from the lower shelf of the cat tree", async () => {
    const sim = await Simulation.create({ human: false });
    const centre = new THREE.Vector3();
    let ways = 0;
    for (let k = 0; k < 8; k += 1) {
      sim.teleport(new THREE.Vector3(0.78, 0.605, -3.18), 0);
      play(sim, `idle:0.3,jump+yaw${k * 45}:0.4,idle:1.6`);
      if (sim.cat.centre(centre).y < 0.4) ways += 1;
    }
    expect(ways).toBeGreaterThanOrEqual(3);
  });

  it("knows how much room there is over a point", async () => {
    const sim = await Simulation.create({ human: false });
    const environment = sim.physics.environment;
    expect(environment.headroom(0.5, 0.03, 0, 1), "open floor").toBe(1);
    // On the coffee table's shelf, under its top.
    expect(environment.headroom(-2.15, 0.16, -1.6, 1)).toBeGreaterThan(0.19);
    expect(environment.headroom(-2.15, 0.16, -1.6, 1)).toBeLessThan(0.22);
    expect(environment.headroom(-2.15, 0.385, -1.6, 1), "inside the table top").toBe(0);
    // On top of the kitchen cupboards, under the ceiling.
    expect(environment.headroom(-3.0, 2.19, 4.12, 1)).toBeGreaterThan(0.38);
    expect(environment.headroom(-3.0, 2.19, 4.12, 1)).toBeLessThan(0.44);
  });

  it("knows where the sun is", async () => {
    const sim = await Simulation.create({ human: false });
    expect(sim.sunlit(new THREE.Vector3(-0.55, 0.15, -2.6))).toBe(true);
    expect(sim.sunlit(new THREE.Vector3(1.0, 0.15, 1.5))).toBe(false);
    expect(sim.sunlit(new THREE.Vector3(4.3, 0.15, 2.5))).toBe(false);
  });
});
