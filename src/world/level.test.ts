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

  it("has rugs that are lying on the floor: there is something to stand on, and what is dropped on one or rolled at one ends up on top of it", async () => {
    const physics = await Physics.create();
    const level = buildLevel(physics, false);
    const thick = level.rugThickness;
    const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
    expect(level.rugs.length).toBe(3);
    /** A point of a rug in the world: `u` and `v` run from -1 at one edge to 1 at the other. */
    const on = (rug: (typeof level.rugs)[number], u: number, v: number, out: THREE.Vector3): THREE.Vector3 => {
      const x = (u * rug.width) / 2;
      const z = (v * rug.depth) / 2;
      return out.set(rug.x + x * Math.cos(rug.yaw) + z * Math.sin(rug.yaw), 0, rug.z - x * Math.sin(rug.yaw) + z * Math.cos(rug.yaw));
    };
    const point = new THREE.Vector3();
    for (const rug of level.rugs) {
      // Under furniture or not, the floor anywhere well inside it is the top of the rug; a hand's breadth outside, it is bare floor.
      let top = 0;
      let bare = 0;
      for (let u = -0.9; u <= 0.91; u += 0.15) {
        for (let v = -0.9; v <= 0.91; v += 0.15) {
          on(rug, u, v, point);
          if (!physics.groundBelow(point.x, point.z, 0.05, -0.05, sample)) continue;
          expect(sample.y).toBeCloseTo(thick, 3);
          expect(sample.normal.y).toBeGreaterThan(0.999);
          top += 1;
        }
      }
      for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        on(rug, u * (1 + 0.2 / rug.width), v * (1 + 0.2 / rug.depth), point);
        if (!physics.groundBelow(point.x, point.z, 0.05, -0.05, sample)) continue;
        expect(sample.y).toBeCloseTo(0, 3);
        bare += 1;
      }
      expect(top).toBeGreaterThan(100);
      expect(bare).toBeGreaterThan(1);
    }

    // The one in front of the sofa. A pen let go a hand's breadth above it lies on it, not in it.
    const rug = level.rugs[0]!;
    on(rug, 0.75, -0.8, point);
    const pen = physics.addDynamic([{ type: "box", half: [0.06, 0.004, 0.004] }], { position: new THREE.Vector3(point.x, 0.1, point.z), mass: 0.01, asleep: false });
    // And a ball rolled at it across the floor rides up over the edge of it.
    on(rug, 0.6, 1, point);
    const across = new THREE.Vector3(Math.sin(rug.yaw), 0, Math.cos(rug.yaw));
    const start = new THREE.Vector3(point.x, 0.03, point.z).addScaledVector(across, 0.35);
    const ball = physics.addDynamic([{ type: "ball", radius: 0.03 }], { position: start, mass: 0.05, asleep: false });
    ball.setLinvel({ x: -across.x * 1.2, y: 0, z: -across.z * 1.2 }, true);
    for (let step = 0; step < 150; step += 1) physics.step(1 / 60);
    expect(pen.translation().y).toBeCloseTo(thick + 0.004, 2);
    expect(Math.abs(pen.linvel().y)).toBeLessThan(0.01);
    const rolled = ball.translation();
    const inside = rug.depth / 2 - ((rolled.x - rug.x) * across.x + (rolled.z - rug.z) * across.z);
    expect(inside).toBeGreaterThan(0.15);
    expect(rolled.y).toBeCloseTo(thick + 0.03, 2);
  });

  it("has open floor wherever a cat that has been lifted off something is put down", async () => {
    const physics = await Physics.create();
    const level = buildLevel(physics, false);
    const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
    const home = level.home!;
    expect(home.setDowns.length).toBeGreaterThan(1);
    for (const spot of home.setDowns) {
      // The floor, or a rug on it, is the first thing under the place from above head height, and under everywhere a cat's length from it: nothing is over it, and nothing is on it.
      for (let ring = 0; ring <= 8; ring += 1) {
        const angle = (ring / 8) * Math.PI * 2;
        const out = ring === 8 ? 0 : 0.4;
        const which = `${spot.x}, ${spot.z} and ${out} off at ${Math.round((angle * 180) / Math.PI)}°`;
        expect(physics.groundBelow(spot.x + Math.sin(angle) * out, spot.z + Math.cos(angle) * out, 1.9, -0.3, sample), which).toBe(true);
        expect(sample.y, which).toBeGreaterThan(-1e-3);
        expect(sample.y, which).toBeLessThan(level.rugThickness + 1e-3);
      }
      expect(spot.y).toBe(0);
    }
  });

  it("has clear floor along every path the human walks", async () => {
    const physics = await Physics.create();
    const level = buildLevel(physics, false);
    const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const home = level.home!;
    for (const [a, b] of home.nav.edges) {
      const p = home.nav.nodes[a];
      const q = home.nav.nodes[b];
      expect(p, a).toBeDefined();
      expect(q, b).toBeDefined();
      if (!p || !q) continue;
      // A person-sized ball at the height of a knee, a table top, a waist and a chest.
      for (const height of [0.45, 0.65, 1.0, 1.5]) {
        from.set(p[0], height, p[1]);
        to.set(q[0], height, q[1]);
        expect(physics.sweepBall(from, to, 0.24, "solid"), `${a} -> ${b} at ${height}`).toBe(1);
      }
    }
    for (const [name, station] of Object.entries(home.stations)) {
      expect(physics.groundBelow(station.position.x, station.position.z, 0.3, -0.3, sample), name).toBe(true);
      expect(home.nav.nodes[station.node], name).toBeDefined();
    }
    expect(physics.groundBelow(level.catStart.position.x, level.catStart.position.z, 0.4, -0.2, sample)).toBe(true);
  });
});
