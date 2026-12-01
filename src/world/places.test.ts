import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { GroundSample } from "../cat/environment";
import { Physics } from "../physics/physics";
import { LEVEL_ORDER, PLACES } from "./levels";
import { Props } from "./props";

/**
 * What has to be true of every place the game is played in, whichever it
 * is: things stay where they were put, the cat starts on something, and
 * whoever lives there can walk their rounds.
 */

describe.each(LEVEL_ORDER.filter((id) => id !== "tutorial"))("the place called %s", (id) => {
  it("is furnished with props that stay where they are put", async () => {
    const physics = await Physics.create();
    const level = PLACES[id].build(physics, false);
    const props = new Props(physics);
    props.spawnAll(level.props);
    for (const prop of props.all) prop.body.wakeUp();
    const fallen: string[] = [];
    const broken: string[] = [];
    const where = (prop: { kind: string; home: THREE.Vector3 }): string => `${prop.kind}@${prop.home.toArray().map((value) => value.toFixed(2)).join(",")}`;
    props.listener = { onFall: (prop) => fallen.push(where(prop)), onShatter: (prop) => broken.push(where(prop)) };
    for (let step = 0; step < 240; step += 1) {
      physics.step(1 / 60);
      props.update(1 / 60);
    }
    expect(broken).toEqual([]);
    expect(fallen).toEqual([]);
    const moved = props.all
      .filter((prop) => prop.kind !== "apple" && prop.kind !== "orange" && prop.kind !== "cushion" && prop.kind !== "ball")
      .filter((prop) => prop.position.distanceTo(prop.home) > 0.06)
      .map((prop) => `${where(prop)} moved ${prop.position.distanceTo(prop.home).toFixed(3)}`);
    expect(moved).toEqual([]);
  });

  it("starts the cat on the ground, with room round it", async () => {
    const physics = await Physics.create();
    const level = PLACES[id].build(physics, false);
    const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
    const start = level.catStart.position;
    for (let ring = 0; ring <= 8; ring += 1) {
      const angle = (ring / 8) * Math.PI * 2;
      const out = ring === 8 ? 0 : 0.35;
      expect(physics.groundBelow(start.x + Math.sin(angle) * out, start.z + Math.cos(angle) * out, 1.5, -0.3, sample)).toBe(true);
      expect(Math.abs(sample.y)).toBeLessThan(0.07);
    }
  });

  it("has clear ground along every path anybody who lives there walks, and open ground wherever they put a cat down", async () => {
    const physics = await Physics.create();
    const level = PLACES[id].build(physics, false);
    const home = level.home;
    if (!home) return;
    const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    for (const [a, b] of home.nav.edges) {
      const p = home.nav.nodes[a];
      const q = home.nav.nodes[b];
      expect(p, a).toBeDefined();
      expect(q, b).toBeDefined();
      if (!p || !q) continue;
      for (const height of [0.45, 0.65, 1.0, 1.5]) {
        from.set(p[0], height, p[1]);
        to.set(q[0], height, q[1]);
        expect(physics.sweepBall(from, to, 0.24, "solid"), `${a} -> ${b} at ${height}`).toBe(1);
      }
    }
    for (const [name, station] of Object.entries(home.stations)) {
      expect(physics.groundBelow(station.position.x, station.position.z, 0.3, -0.3, sample), name).toBe(true);
      const node = home.nav.nodes[station.node];
      expect(node, name).toBeDefined();
      if (!node) continue;
      // From the nearest point of their rounds to where they stand, or to where they stop before sitting down.
      const end = station.entry ?? station.position;
      for (const height of [0.65, 1.0, 1.5]) {
        from.set(node[0], height, node[1]);
        to.set(end.x, height, end.z);
        expect(physics.sweepBall(from, to, 0.22, "solid"), `${station.node} -> ${name} at ${height}`).toBe(1);
      }
    }
    expect(home.setDowns.length).toBeGreaterThan(1);
    for (const spot of home.setDowns) {
      for (let ring = 0; ring <= 8; ring += 1) {
        const angle = (ring / 8) * Math.PI * 2;
        const out = ring === 8 ? 0 : 0.4;
        const which = `${spot.x}, ${spot.z} and ${out} off at ${Math.round((angle * 180) / Math.PI)}°`;
        expect(physics.groundBelow(spot.x + Math.sin(angle) * out, spot.z + Math.cos(angle) * out, 1.9, -0.3, sample), which).toBe(true);
        expect(Math.abs(sample.y), which).toBeLessThan(level.rugThickness + 1e-3);
      }
    }
  });
});
