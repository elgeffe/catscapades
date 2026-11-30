import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { angleDelta } from "../core/math";
import { LEG_IDS, type LegId } from "./anatomy";
import { Cat } from "./cat";
import { BoxEnvironment } from "./environment";

const STEP = 1 / 60;

interface Trace {
  maxSlide: number;
  maxReachError: number;
  steps: Record<LegId, number>;
  finite: boolean;
  minChest: number;
  maxChest: number;
}

function run(cat: Cat, seconds: number, drive: (time: number) => void): Trace {
  const trace: Trace = {
    maxSlide: 0,
    maxReachError: 0,
    steps: { FL: 0, FR: 0, HL: 0, HR: 0 },
    finite: true,
    minChest: Infinity,
    maxChest: -Infinity,
  };
  const planted = new Map<LegId, THREE.Vector3>();
  const toes = new THREE.Vector3();
  for (let time = 0; time < seconds; time += STEP) {
    drive(time);
    cat.update(STEP);
    for (const id of LEG_IDS) {
      const foot = cat.locomotion.feet[id];
      const bone = cat.skeleton.bone(`${id[0] === "F" ? "toesF" : "toesH"}.${id[1]}`);
      toes.setFromMatrixPosition(bone.matrixWorld);
      if (!Number.isFinite(toes.x + toes.y + toes.z)) trace.finite = false;
      if (foot.planted) {
        const anchor = planted.get(id);
        if (anchor) trace.maxSlide = Math.max(trace.maxSlide, Math.hypot(toes.x - anchor.x, toes.z - anchor.z));
        else {
          planted.set(id, toes.clone());
          trace.steps[id] += 1;
        }
        trace.maxReachError = Math.max(trace.maxReachError, cat.rig.reachError[id]);
      } else {
        planted.delete(id);
      }
    }
    const chest = cat.locomotion.chest.y;
    trace.minChest = Math.min(trace.minChest, chest);
    trace.maxChest = Math.max(trace.maxChest, chest);
  }
  return trace;
}

describe("CatLocomotion", () => {
  for (const [name, speed, minimumSteps] of [["walk", 0.7, 4], ["trot", 1.7, 7], ["gallop", 3.6, 9]] as const) {
    it(`${name}s in a straight line without sliding its paws`, () => {
      const cat = new Cat(new BoxEnvironment());
      const trace = run(cat, 4, () => cat.locomotion.desiredVelocity.set(0, 0, speed));
      const travelled = cat.locomotion.centre(new THREE.Vector3()).z;
      expect(trace.finite).toBe(true);
      expect(cat.locomotion.gait).toBe(name);
      expect(travelled).toBeGreaterThan(speed * 3.0);
      expect(travelled).toBeLessThan(speed * 4.05);
      // A paw may be caught one frame late as the leg runs out of reach at speed.
      expect(trace.maxSlide, "planted paws stay put").toBeLessThan(name === "gallop" ? 0.008 : 0.003);
      expect(trace.maxReachError, "planted paws stay on the ground").toBeLessThan(0.008);
      for (const id of LEG_IDS) expect(trace.steps[id], `${id} steps`).toBeGreaterThanOrEqual(minimumSteps);
      expect(trace.minChest).toBeGreaterThan(0.17);
      expect(trace.maxChest).toBeLessThan(0.25);
    });
  }

  it("comes to a tidy square stance after stopping", () => {
    const cat = new Cat(new BoxEnvironment());
    run(cat, 3.5, (time) => cat.locomotion.desiredVelocity.set(0, 0, time < 1.5 ? 1.2 : 0));
    for (const id of LEG_IDS) {
      const foot = cat.locomotion.feet[id];
      expect(foot.planted, id).toBe(true);
      expect(Math.hypot(foot.position.x - foot.home.x, foot.position.z - foot.home.z), id).toBeLessThan(0.04);
    }
    expect(cat.locomotion.gait).toBe("stand");
  });

  it("turns round to go back the way it came", () => {
    const cat = new Cat(new BoxEnvironment());
    const trace = run(cat, 2.5, () => cat.locomotion.desiredVelocity.set(0, 0, -0.8));
    expect(trace.finite).toBe(true);
    expect(Math.abs(angleDelta(cat.locomotion.yaw, Math.PI))).toBeLessThan(0.25);
    expect(cat.locomotion.centre(new THREE.Vector3()).z).toBeLessThan(-0.5);
    expect(trace.maxSlide).toBeLessThan(0.003);
  });

  it("turns on the spot to face another way, and ends up standing where it was", () => {
    for (const turn of [1.5, -2.6]) {
      const cat = new Cat(new BoxEnvironment());
      const centre = new THREE.Vector3();
      let strayed = 0;
      let fastest = 0;
      let previous = 0;
      const trace = run(cat, 2.2, (time) => {
        cat.locomotion.faceTo = time > 0.3 ? turn : null;
        strayed = Math.max(strayed, Math.hypot(cat.locomotion.centre(centre).x, centre.z));
        fastest = Math.max(fastest, Math.abs(angleDelta(previous, cat.locomotion.yaw)) / STEP);
        previous = cat.locomotion.yaw;
      });
      expect(trace.finite).toBe(true);
      expect(Math.abs(angleDelta(cat.locomotion.yaw, turn)), `facing ${turn}`).toBeLessThan(0.03);
      // The middle of the cat is where it was all the way round: the shoulders went one way and the hips the other.
      expect(strayed, `strayed turning ${turn}`).toBeLessThan(0.012);
      // Round in a couple of steps of each paw, not a shuffle and not a spin.
      expect(fastest).toBeGreaterThan(2.2);
      expect(fastest).toBeLessThan(3.4);
      for (const id of LEG_IDS) {
        expect(trace.steps[id], `${id} steps`).toBeGreaterThanOrEqual(2);
        expect(trace.steps[id], `${id} steps`).toBeLessThanOrEqual(6);
        const foot = cat.locomotion.feet[id];
        expect(foot.planted, id).toBe(true);
        expect(Math.hypot(foot.position.x - foot.home.x, foot.position.z - foot.home.z), id).toBeLessThan(0.04);
      }
      expect(trace.maxSlide, "planted paws stay put").toBeLessThan(0.003);
      expect(trace.maxReachError, "planted paws stay on the ground").toBeLessThan(0.008);
      expect(cat.locomotion.gait).toBe("stand");
    }
  });

  it("does not turn on the spot while it is being asked to go somewhere, nor off the edge of what it is on", () => {
    const walking = new Cat(new BoxEnvironment());
    run(walking, 2, () => {
      walking.locomotion.desiredVelocity.set(0, 0, 0.8);
      walking.locomotion.faceTo = 2;
    });
    expect(Math.abs(walking.locomotion.yaw)).toBeLessThan(0.05);
    expect(walking.locomotion.centre(new THREE.Vector3()).z).toBeGreaterThan(1.2);

    // A plank no wider than the cat: there is nowhere for either end of it to go.
    const plank = new Cat(new BoxEnvironment().addBox(-0.09, 0, -1, 0.09, 0.6, 1));
    plank.place(new THREE.Vector3(0, 0.6, 0), 0);
    run(plank, 2, () => {
      plank.locomotion.faceTo = Math.PI / 2;
    });
    expect(plank.locomotion.frontPoint.y).toBeCloseTo(0.6, 2);
    expect(plank.locomotion.rearPoint.y).toBeCloseTo(0.6, 2);
    expect(Math.abs(plank.locomotion.frontPoint.x)).toBeLessThan(0.1);
    expect(Math.abs(plank.locomotion.rearPoint.x)).toBeLessThan(0.1);
  });

  it("climbs a step with each girdle on its own legs", () => {
    const environment = new BoxEnvironment().addBox(-1, 0, 0.5, 1, 0.08, 3);
    const cat = new Cat(environment);
    let frontLed = false;
    const trace = run(cat, 3, () => {
      cat.locomotion.desiredVelocity.set(0, 0, 0.6);
      if (cat.locomotion.frontPoint.y > 0.06 && cat.locomotion.rearPoint.y < 0.02) frontLed = true;
    });
    expect(frontLed, "forepaws were on the step while the hind paws were on the floor").toBe(true);
    expect(cat.locomotion.rearPoint.y).toBeGreaterThan(0.07);
    expect(cat.locomotion.pelvis.y).toBeGreaterThan(0.26);
    expect(trace.maxSlide).toBeLessThan(0.002);
  });

  it("is stopped by a wall", () => {
    const environment = new BoxEnvironment().addBox(-1, 0, 0.6, 1, 1, 0.8);
    const cat = new Cat(environment);
    run(cat, 3, () => cat.locomotion.desiredVelocity.set(0, 0, 1));
    expect(cat.locomotion.frontPoint.z).toBeLessThan(0.6);
    expect(cat.locomotion.velocity.length()).toBeLessThan(0.05);
  });

  it("does not put its paws up on a shelf there is no room for the rest of it on", () => {
    // A low shelf with a table top over it, as under a coffee table, and the same shelf with nothing over it.
    const walk = (top: boolean): { highest: number; cat: Cat } => {
      const environment = new BoxEnvironment().addBox(-1, 0.08, 0.5, 1, 0.1, 2.5);
      if (top) environment.addBox(-1, 0.32, 0.5, 1, 0.36, 2.5);
      const cat = new Cat(environment);
      let highest = 0;
      run(cat, 2.5, () => {
        cat.locomotion.desiredVelocity.set(0, 0, 0.6);
        highest = Math.max(highest, cat.locomotion.frontPoint.y, cat.locomotion.rearPoint.y);
        for (const id of LEG_IDS) if (cat.locomotion.feet[id].planted) highest = Math.max(highest, cat.locomotion.feet[id].position.y);
      });
      return { highest, cat };
    };
    expect(walk(false).highest, "steps up onto an open shelf").toBeGreaterThan(0.09);
    const under = walk(true);
    expect(under.highest, "stays on the floor under a low top").toBeLessThan(0.02);
    // And having gone in under it, it can come out again.
    run(under.cat, 3, () => under.cat.locomotion.desiredVelocity.set(0, 0, -0.8));
    expect(under.cat.locomotion.centre(new THREE.Vector3()).z).toBeLessThan(0);
  });

  it("turns round the other way where the way it began to turn is shut", () => {
    // The corner of a table: a drop on the left of the cat and dead ahead, and table to its right.
    const environment = new BoxEnvironment().addBox(-0.06, 0, -2, 1.2, 0.6, 0.34);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 0.6, 0.15), 0);
    // Back the way it came, and a shade to the left: so that is the way round it tries first.
    const trace = run(cat, 3, () => cat.locomotion.desiredVelocity.set(-0.08, 0, -0.8));
    expect(trace.finite).toBe(true);
    expect(cat.locomotion.centre(new THREE.Vector3()).z, "got away from the corner").toBeLessThan(-0.6);
    expect(Math.abs(angleDelta(cat.locomotion.yaw, Math.PI))).toBeLessThan(0.4);
    expect(cat.locomotion.frontPoint.y).toBeCloseTo(0.6, 2);
    expect(cat.locomotion.rearPoint.y).toBeCloseTo(0.6, 2);
  });

  it("backs out of somewhere too narrow to turn round in", () => {
    // A slot between two walls, shut at the far end: room for the cat and nothing to spare.
    const environment = new BoxEnvironment()
      .addBox(-0.3, 0, 0.2, -0.08, 1, 0.75)
      .addBox(0.08, 0, 0.2, 0.3, 1, 0.75)
      .addBox(-0.3, 0, 0.62, 0.3, 1, 0.75);
    const cat = new Cat(environment);
    run(cat, 2, () => cat.locomotion.desiredVelocity.set(0, 0, 0.8));
    expect(cat.locomotion.frontPoint.z, "went in").toBeGreaterThan(0.45);
    let backwards = false;
    const trace = run(cat, 5, () => {
      cat.locomotion.desiredVelocity.set(0, 0, -0.8);
      // Going back while still facing the way it went in is what backing out is.
      if (cat.locomotion.velocity.z < -0.1 && Math.abs(cat.locomotion.yaw) < 0.3) backwards = true;
    });
    expect(trace.finite).toBe(true);
    expect(backwards, "stepped back before it turned").toBe(true);
    expect(cat.locomotion.centre(new THREE.Vector3()).z, "got out and away").toBeLessThan(-0.5);
    expect(Math.abs(angleDelta(cat.locomotion.yaw, Math.PI))).toBeLessThan(0.4);
  });
});

describe("a cat at the edge of what it is on", () => {
  const sample = { y: 0, normal: new THREE.Vector3() };

  it("puts no paw down on a rail the rest of it could not follow onto, and is not held fast beside one", () => {
    // A mattress, and beside it the rail of the bed: a hand's breadth lower and no wider than a paw.
    const environment = new BoxEnvironment().addBox(-0.6, 0, -1.5, 0.6, 0.52, 1.5).addBox(0.6, 0, -1.5, 0.63, 0.3, 1.5);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0.3, 0.52, -0.6), 0);
    let lowest = Infinity;
    let furthest = -Infinity;
    const watch = (): void => {
      for (const point of [cat.locomotion.frontPoint, cat.locomotion.rearPoint]) lowest = Math.min(lowest, point.y);
      for (const id of LEG_IDS) {
        const foot = cat.locomotion.feet[id];
        if (!foot.planted) continue;
        lowest = Math.min(lowest, foot.position.y);
        furthest = Math.max(furthest, foot.position.x);
      }
    };
    // Over to the side, along it and a little out over it all the way, and back to the middle.
    run(cat, 2, () => {
      cat.locomotion.desiredVelocity.set(0.8, 0, 0);
      watch();
    });
    run(cat, 2, () => {
      cat.locomotion.desiredVelocity.set(0.3, 0, 0.6);
      watch();
    });
    const trace = run(cat, 3, () => {
      cat.locomotion.desiredVelocity.set(-0.8, 0, 0);
      watch();
    });
    expect(trace.finite).toBe(true);
    expect(furthest, "its paws went to the edge of the mattress").toBeGreaterThan(0.56);
    expect(lowest, "and stayed on it").toBeGreaterThan(0.5);
    expect(cat.locomotion.centre(new THREE.Vector3()).x, "came back from the side").toBeLessThan(-0.2);
  });

  it("goes down a step with neither end of it in the step on the way", () => {
    // As deep a step as it will walk down, and plenty of floor at the bottom of it.
    const environment = new BoxEnvironment().addBox(-1, 0, -2, 1, 0.2, 0.5);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 0.2, -0.3), 0);
    let inside = 0;
    let lowestOver = Infinity;
    const trace = run(cat, 3, () => {
      cat.locomotion.desiredVelocity.set(0, 0, 0.6);
      for (const point of [cat.locomotion.frontPoint, cat.locomotion.rearPoint]) {
        if (environment.headroom(point.x, point.y + 0.04, point.z, 0.01) <= 0) inside += 1;
      }
      if (cat.locomotion.frontPoint.z < 0.5) lowestOver = Math.min(lowestOver, cat.locomotion.chest.y);
    });
    expect(trace.finite).toBe(true);
    expect(cat.locomotion.centre(new THREE.Vector3()).z, "walked down and on").toBeGreaterThan(1.2);
    expect(cat.locomotion.frontPoint.y).toBeCloseTo(0, 2);
    expect(cat.locomotion.rearPoint.y).toBeCloseTo(0, 2);
    expect(inside, "steps on which an end of it stood inside the step").toBe(0);
    // Its chest went down no further than lying on the step while it was still over it.
    expect(lowestOver).toBeGreaterThan(0.2 + 0.1);
  });

  it("puts no paw down on air", () => {
    // Along the edge of a table and a little out over it all the way, which is what brings the outside paws to the edge.
    const environment = new BoxEnvironment().addBox(-0.5, 0, -2, 0.5, 0.6, 2);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0.3, 0.6, -1.6), 0);
    let unsupported = 0;
    let nearest = Infinity;
    run(cat, 4, () => {
      cat.locomotion.desiredVelocity.set(0.2, 0, 0.7);
      for (const id of LEG_IDS) {
        const foot = cat.locomotion.feet[id];
        if (!foot.planted) continue;
        nearest = Math.min(nearest, 0.5 - foot.position.x);
        if (!environment.sampleGround(foot.position.x, foot.position.z, foot.position.y + 0.02, foot.position.y - 0.02, sample)) unsupported += 1;
      }
    });
    expect(cat.locomotion.centre(new THREE.Vector3()).z, "walked the length of it").toBeGreaterThan(0.5);
    expect(nearest, "its paws came to the edge").toBeLessThan(0.02);
    expect(unsupported).toBe(0);
  });
});

describe("BoxEnvironment", () => {
  it("knows how much room there is over a point", () => {
    const environment = new BoxEnvironment().addBox(-1, 0.08, -1, 1, 0.1, 1).addBox(-1, 0.32, -1, 1, 0.36, 1);
    expect(environment.headroom(3, 0, 0, 0.5), "nothing overhead").toBe(0.5);
    expect(environment.headroom(0, 0, 0, 0.5), "under the shelf").toBeCloseTo(0.08, 6);
    expect(environment.headroom(0, 0.1, 0, 0.5), "standing on the shelf, under the top").toBeCloseTo(0.22, 6);
    expect(environment.headroom(0, 0.09, 0, 0.5), "inside the shelf").toBe(0);
    expect(environment.headroom(0, 0.36, 0, 0.5), "standing on the top").toBe(0.5);
  });
});
