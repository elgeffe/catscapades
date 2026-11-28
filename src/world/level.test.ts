import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { GroundSample } from "../cat/environment";
import { Physics } from "../physics/physics";
import { buildLevel } from "./level";
import { Props } from "./props";

describe("the flat", () => {
  it("is furnished with props that stay where they are put", async () => {
    const physics = await Physics.create();
    const level = buildLevel(physics, false);
    const props = new Props(physics);
    props.spawnAll(level.props);
    for (const prop of props.all) prop.body.wakeUp();
    const fallen: string[] = [];
    const broken: string[] = [];
    props.listener = {
      onFall: (prop) => fallen.push(`${prop.kind}@${prop.home.toArray().map((value) => value.toFixed(2)).join(",")}`),
      onShatter: (prop) => broken.push(prop.kind),
    };
    for (let step = 0; step < 240; step += 1) {
      physics.step(1 / 60);
      props.update(1 / 60);
    }
    expect(broken).toEqual([]);
    expect(fallen).toEqual([]);
    const moved = props.all
      .filter((prop) => prop.kind !== "apple" && prop.kind !== "orange" && prop.kind !== "cushion")
      .filter((prop) => prop.position.distanceTo(prop.home) > 0.06)
      .map((prop) => `${prop.kind}@${prop.home.toArray().map((value) => value.toFixed(2)).join(",")} moved ${prop.position.distanceTo(prop.home).toFixed(3)}`);
    expect(moved).toEqual([]);
    expect(props.all.length).toBeGreaterThan(60);
  });

  it("has clear floor along every path the human walks", async () => {
    const physics = await Physics.create();
    const level = buildLevel(physics, false);
    const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    for (const [a, b] of level.nav.edges) {
      const p = level.nav.nodes[a];
      const q = level.nav.nodes[b];
      expect(p, a).toBeDefined();
      expect(q, b).toBeDefined();
      if (!p || !q) continue;
      // A person-sized ball at knee and chest height.
      for (const height of [0.45, 1.0, 1.5]) {
        from.set(p[0], height, p[1]);
        to.set(q[0], height, q[1]);
        expect(physics.sweepBall(from, to, 0.24, "solid"), `${a} -> ${b} at ${height}`).toBe(1);
      }
    }
    for (const [name, station] of Object.entries(level.stations)) {
      expect(physics.groundBelow(station.position.x, station.position.z, 0.3, -0.3, sample), name).toBe(true);
      expect(level.nav.nodes[station.node], name).toBeDefined();
    }
    expect(physics.groundBelow(level.catStart.position.x, level.catStart.position.z, 0.4, -0.2, sample)).toBe(true);
  });
});
