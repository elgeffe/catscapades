import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { angleDelta, dampAngle } from "../core/math";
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

/** Sets a cat off along +z at a steady speed and, once it has settled into its gait, calls `each` after every frame. */
function steady(speed: number, each: (cat: Cat) => void, seconds = 4): Cat {
  const cat = new Cat(new BoxEnvironment());
  for (let time = 0; time < 2 + seconds; time += STEP) {
    cat.locomotion.desiredVelocity.set(0, 0, speed);
    cat.update(STEP);
    if (time >= 2) each(cat);
  }
  return cat;
}

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const spread = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);

/** How far two things that rise and fall keep time with one another: 1 together, -1 turn and turn about. */
function together(a: readonly number[], b: readonly number[]): number {
  const ma = mean(a);
  const mb = mean(b);
  let both = 0;
  let aa = 0;
  let bb = 0;
  for (let index = 0; index < a.length; index += 1) {
    const da = (a[index] as number) - ma;
    const db = (b[index] as number) - mb;
    both += da * db;
    aa += da * da;
    bb += db * db;
  }
  return both / Math.sqrt(aa * bb);
}

/** The heights of one end of the cat, sorted by what the two legs under it were doing at the time. */
interface Heights {
  /** Both paws down. */
  both: number[];
  /** One paw down and the other half way through its step. */
  passing: number[];
  /** Neither down. */
  neither: number[];
}

function sortHeight(cat: Cat, left: LegId, right: LegId, height: number, into: Heights): void {
  const a = cat.locomotion.feet[left];
  const b = cat.locomotion.feet[right];
  if (a.planted && b.planted) into.both.push(height);
  else if (!a.planted && !b.planted) into.neither.push(height);
  else {
    const up = a.planted ? b : a;
    if (up.swing > 0.4 && up.swing < 0.6) into.passing.push(height);
  }
}

describe("the gaits of a cat", () => {
  // The player's own speeds: a part-pushed stick, the keyboard, and the keyboard with sprint held.
  const WALK = 0.85;
  const TROT = 1.9;
  const RUN = 3.7;

  it("takes a cat's strides: long and unhurried at a walk, quicker with a moment in the air at a trot, bounding at a run", () => {
    // How far a cat of this size goes at each stride, metres, and the share of the time each paw is on the ground.
    for (const [name, speed, stride, duty] of [
      ["walk", WALK, [0.4, 0.5], [0.5, 0.66]],
      ["trot", TROT, [0.56, 0.7], [0.3, 0.47]],
      ["gallop", RUN, [0.74, 0.92], [0.2, 0.34]],
    ] as const) {
      const falls: Record<LegId, number[]> = { FL: [], FR: [], HL: [], HR: [] };
      const down: Record<LegId, number> = { FL: 0, FR: 0, HL: 0, HR: 0 };
      const was: Partial<Record<LegId, boolean>> = {};
      let frames = 0;
      const cat = steady(speed, (subject) => {
        frames += 1;
        for (const id of LEG_IDS) {
          const foot = subject.locomotion.feet[id];
          if (foot.planted) down[id] += 1;
          if (foot.planted && was[id] === false) falls[id].push(foot.position.z);
          was[id] = foot.planted;
        }
      });
      expect(cat.locomotion.gait).toBe(name);
      for (const id of LEG_IDS) {
        const at = falls[id];
        expect(at.length, `${id} steps at a ${name}`).toBeGreaterThan(3);
        const length = ((at.at(-1) as number) - (at[0] as number)) / (at.length - 1);
        expect(length, `${id} stride at a ${name}`).toBeGreaterThan(stride[0]);
        expect(length, `${id} stride at a ${name}`).toBeLessThan(stride[1]);
        expect(down[id] / frames, `${id} on the ground at a ${name}`).toBeGreaterThan(duty[0]);
        expect(down[id] / frames, `${id} on the ground at a ${name}`).toBeLessThan(duty[1]);
      }
    }
  });

  it("rises over each standing leg at a walk, sinks onto each pair of legs at a trot, and rocks from end to end at a run", () => {
    const watch = (speed: number): { chest: Heights; hips: Heights; inStep: number } => {
      const chest: Heights = { both: [], passing: [], neither: [] };
      const hips: Heights = { both: [], passing: [], neither: [] };
      const front: number[] = [];
      const rear: number[] = [];
      steady(speed, (cat) => {
        const pose = cat.rig.pose;
        sortHeight(cat, "FL", "FR", pose.chestPosition.y, chest);
        sortHeight(cat, "HL", "HR", pose.pelvisPosition.y, hips);
        front.push(pose.chestPosition.y);
        rear.push(pose.pelvisPosition.y);
      });
      return { chest, hips, inStep: together(front, rear) };
    };

    // Walking, each end of it is carried up and over the leg that is standing, like somebody on a pair of stilts; and
    // the two ends take it in turns, because the hind legs are half a step out from the fore.
    const walk = watch(WALK);
    expect(mean(walk.chest.passing) - mean(walk.chest.both)).toBeGreaterThan(0.0025);
    expect(mean(walk.hips.passing) - mean(walk.hips.both)).toBeGreaterThan(0.0025);
    expect(walk.chest.neither.length + walk.hips.neither.length, "frames with both paws of a pair in the air at a walk").toBe(0);
    expect(walk.inStep).toBeLessThan(-0.6);

    // Trotting, it comes down onto a foreleg and the opposite hind leg together and is thrown up off them: lowest
    // with the pair under it, highest in the air between one pair and the next, and both ends at once.
    const trot = watch(TROT);
    expect(mean(trot.chest.neither) - mean(trot.chest.passing)).toBeGreaterThan(0.004);
    expect(mean(trot.hips.neither) - mean(trot.hips.passing)).toBeGreaterThan(0.004);
    expect(trot.inStep).toBeGreaterThan(0.6);

    // Running, the hind legs land together and then the fore: its rump is down while its shoulders are up, and the other way about.
    const run = watch(RUN);
    expect(mean(run.hips.neither) - mean(run.hips.both)).toBeGreaterThan(0.01);
    expect(mean(run.chest.neither) - mean(run.chest.both)).toBeGreaterThan(0.006);
    expect(run.inStep).toBeLessThan(-0.5);
  });

  it("carries its head level and still over shoulders and hips that swing", () => {
    const euler = new THREE.Euler(0, 0, 0, "YXZ");
    const yawOf = (rotation: THREE.Quaternion): number => euler.setFromQuaternion(rotation).y;
    const watch = (speed: number): Record<"headX" | "chestX" | "hipsX" | "headY" | "chestY" | "headYaw" | "chestYaw" | "hipsYaw", number> => {
      const seen = { headX: [] as number[], chestX: [] as number[], hipsX: [] as number[], headY: [] as number[], chestY: [] as number[], headYaw: [] as number[], chestYaw: [] as number[], hipsYaw: [] as number[] };
      steady(speed, (cat) => {
        const pose = cat.rig.pose;
        seen.headX.push(pose.headPosition.x);
        seen.chestX.push(pose.chestPosition.x);
        seen.hipsX.push(pose.pelvisPosition.x);
        seen.headY.push(pose.headPosition.y);
        seen.chestY.push(pose.chestPosition.y);
        seen.headYaw.push(yawOf(pose.headRotation));
        seen.chestYaw.push(yawOf(pose.chestRotation));
        seen.hipsYaw.push(yawOf(pose.pelvisRotation));
      });
      return { headX: spread(seen.headX), chestX: spread(seen.chestX), hipsX: spread(seen.hipsX), headY: spread(seen.headY), chestY: spread(seen.chestY), headYaw: spread(seen.headYaw), chestYaw: spread(seen.chestYaw), hipsYaw: spread(seen.hipsYaw) };
    };

    // At a walk its weight goes from side to side and its hips swing after each hind leg, more than its shoulders do.
    const walk = watch(WALK);
    expect(walk.chestX).toBeGreaterThan(0.009);
    expect(walk.hipsX).toBeGreaterThan(walk.chestX);
    expect(walk.chestYaw).toBeGreaterThan(0.14);
    expect(walk.hipsYaw).toBeGreaterThan(walk.chestYaw);
    // None of which gets as far as its head.
    expect(walk.headX).toBeLessThan(0.006);
    expect(walk.headYaw).toBeLessThan(0.05);
    expect(walk.headY).toBeLessThan(0.005);

    // At a trot its body goes up and down and its head hardly does; at a run a good deal less than its shoulders.
    const trot = watch(TROT);
    expect(trot.chestY).toBeGreaterThan(0.005);
    expect(trot.headY).toBeLessThan(trot.chestY * 0.5);
    expect(trot.headYaw).toBeLessThan(0.05);
    const run = watch(RUN);
    expect(run.chestY).toBeGreaterThan(0.015);
    expect(run.headY).toBeLessThan(run.chestY * 0.8);
  });

  it("slides each shoulder blade up as the leg under it takes the weight", () => {
    // The thing that makes a cat walking look like a cat: its shoulder blades are not joined to its ribs, and the one
    // over the leg it is standing on rides up past its spine while the other hangs.
    for (const speed of [WALK, TROT]) {
      const over: number[] = [];
      steady(speed, (cat) => {
        const { FL, FR } = cat.locomotion.feet;
        const lift = cat.rig.scapulaLift;
        if (FL.planted && !FR.planted && FR.swing > 0.4 && FR.swing < 0.6) over.push(lift.L - lift.R);
        if (FR.planted && !FL.planted && FL.swing > 0.4 && FL.swing < 0.6) over.push(lift.R - lift.L);
      });
      expect(over.length).toBeGreaterThan(20);
      expect(mean(over), `at ${speed} m/s`).toBeGreaterThan(0.01);
      expect(Math.min(...over), `at ${speed} m/s`).toBeGreaterThan(0.005);
    }
  });
});

describe("a cat at rest", () => {
  const joint = (cat: Cat, name: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(cat.skeleton.bone(name).matrixWorld);
  const settle = (cat: Cat, posture: "sit" | "lie"): void => {
    for (let time = 0; time < 4; time += STEP) {
      cat.locomotion.sit = posture === "sit" ? Math.min(1, cat.locomotion.sit + STEP * 2) : Math.max(0, cat.locomotion.sit - STEP * 2);
      cat.locomotion.lie = posture === "lie" ? Math.min(1, cat.locomotion.lie + STEP * 2) : Math.max(0, cat.locomotion.lie - STEP * 2);
      cat.update(STEP);
    }
  };

  it("sits upright on its haunches, forelegs straight under its shoulders", () => {
    const cat = new Cat(new BoxEnvironment());
    for (let index = 0; index < 30; index += 1) cat.update(STEP);
    const stood = { head: joint(cat, "head").y, shoulders: joint(cat, "chest").y, paw: cat.locomotion.feet.FL.position.clone() };
    settle(cat, "sit");
    const hips = joint(cat, "pelvis");
    const shoulders = joint(cat, "chest");
    // Its rump is on the floor and its shoulders are where they were: its back runs up from one to the other.
    expect(hips.y).toBeLessThan(0.09);
    expect(shoulders.y).toBeGreaterThan(stood.shoulders - 0.01);
    expect(Math.atan2(shoulders.y - hips.y, shoulders.z - hips.z)).toBeGreaterThan(0.66);
    // Its breast is turned up to face forwards more than its back slopes, and its head is carried higher than it is standing.
    const tipped = -new THREE.Euler().setFromQuaternion(cat.rig.pose.chestRotation, "YXZ").x;
    expect(tipped).toBeGreaterThan(0.8);
    expect(joint(cat, "head").y).toBeGreaterThan(stood.head + 0.02);
    // The forepaws never moved, and the hind paws are drawn up under it with their hocks flat on the floor.
    expect(cat.locomotion.feet.FL.position.distanceTo(stood.paw)).toBeLessThan(0.002);
    for (const side of ["L", "R"]) {
      expect(joint(cat, `metatarsus.${side}`).y, `hock ${side}`).toBeLessThan(0.03);
      expect(joint(cat, `toesH.${side}`).z, `hind paw ${side}`).toBeGreaterThan(hips.z + 0.03);
      // Knees out to the side and forward of the hips, as a sitting cat's are.
      expect(joint(cat, `tibia.${side}`).z, `knee ${side}`).toBeGreaterThan(hips.z + 0.03);
    }
    // And sat square: one hind paw beside the other, and one knee as far out as the other. A leg folded up that
    // tight shows a finger's breadth of difference at the paw as a knee stuck out on one side.
    expect(Math.abs(cat.locomotion.feet.HL.position.z - cat.locomotion.feet.HR.position.z)).toBeLessThan(0.01);
    const left = joint(cat, "tibia.L");
    const right = joint(cat, "tibia.R");
    expect(Math.hypot(left.x + right.x, left.y - right.y, left.z - right.z), "one knee from where the other would be in a mirror").toBeLessThan(0.025);
    for (const id of LEG_IDS) expect(cat.rig.reachError[id], id).toBe(0);
  });

  it("lies with its chest on the floor and its forearms laid out in front of it", () => {
    const cat = new Cat(new BoxEnvironment());
    for (let index = 0; index < 30; index += 1) cat.update(STEP);
    settle(cat, "lie");
    // Down at both ends: a hand's breadth of chest between its spine and the floor, and no more.
    expect(joint(cat, "chest").y).toBeLessThan(0.11);
    expect(joint(cat, "pelvis").y).toBeLessThan(0.09);
    for (const side of ["L", "R"]) {
      // Wrists on the floor and paws out ahead of the shoulders, which is what makes it a cat lying down and not one crouching.
      expect(joint(cat, `metacarpus.${side}`).y, `wrist ${side}`).toBeLessThan(0.025);
      expect(joint(cat, `radius.${side}`).y, `elbow ${side}`).toBeLessThan(0.065);
      expect(joint(cat, `toesF.${side}`).z - joint(cat, `humerus.${side}`).z, `forepaw ${side} ahead of its shoulder`).toBeGreaterThan(0.03);
      expect(joint(cat, `metatarsus.${side}`).y, `hock ${side}`).toBeLessThan(0.03);
    }
    for (const id of LEG_IDS) expect(cat.rig.reachError[id], id).toBe(0);
  });
});

/** What became of a cat's body while it was being steered about. */
interface Ride {
  /** The furthest any standing paw slid, and the furthest any was left short of where it was meant to be, metres. */
  slide: number;
  short: number;
  /** The most either end of it rose or fell in one frame, metres. */
  jolt: number;
  /** The lowest either end of it got, metres. */
  lowest: number;
}

function ride(seconds: number, drive: (time: number, want: THREE.Vector3) => void): Ride {
  const cat = new Cat(new BoxEnvironment());
  const pose = cat.rig.pose;
  let chest = pose.chestPosition.y;
  let hips = pose.pelvisPosition.y;
  let jolt = 0;
  let lowest = Infinity;
  const trace = run(cat, seconds, (time) => {
    // What the frame before this one left behind it.
    if (time > 0.1) {
      jolt = Math.max(jolt, Math.abs(pose.chestPosition.y - chest), Math.abs(pose.pelvisPosition.y - hips));
      lowest = Math.min(lowest, pose.chestPosition.y, pose.pelvisPosition.y);
    }
    chest = pose.chestPosition.y;
    hips = pose.pelvisPosition.y;
    drive(time, cat.locomotion.desiredVelocity);
  });
  expect(trace.finite).toBe(true);
  return { slide: trace.maxSlide, short: trace.maxReachError, jolt, lowest };
}

describe("a cat that is steered about", () => {
  // Keys have eight directions and no half measures: full speed one way, and the next moment full speed another.
  const KEYS = [0, 1, 2, 1, 0, 7, 6, 4] as const;
  const keys = (speed: number) => (time: number, want: THREE.Vector3): void => {
    const heading = ((KEYS[Math.floor(time / 0.55) % KEYS.length] as number) * Math.PI) / 4;
    want.set(Math.sin(heading) * speed, 0, Math.cos(heading) * speed);
  };

  it("keeps its feet under it through a new heading every half second, trotting and running", () => {
    // A paw put down further off than its leg is long has to be let go of again or the body dragged down to it, and
    // either shows: a paw that slides, a rump that drops to the floor and is back up the next frame.
    for (const [name, speed, jolt] of [["trotting", 1.9, 0.011], ["running", 3.7, 0.013]] as const) {
      const seen = ride(10, keys(speed));
      expect(seen.slide, `${name}: standing paws stay put`).toBeLessThan(0.002);
      expect(seen.short, `${name}: no paw is asked for further than its leg goes`).toBeLessThan(0.001);
      expect(seen.jolt, `${name}: neither end of it is snatched up or down`).toBeLessThan(jolt);
      expect(seen.lowest, `${name}: it stays up on its legs`).toBeGreaterThan(0.16);
    }
  });

  it("turns a corner, and turns right round, without breaking step", () => {
    for (const [name, speed, jolt] of [["walking", 0.85, 0.005], ["trotting", 1.9, 0.009], ["running", 3.7, 0.012]] as const) {
      const corner = ride(5, (time, want) => (time < 2 ? want.set(0, 0, speed) : want.set(speed, 0, 0)));
      const about = ride(6, (time, want) => want.set(0, 0, time < 2 ? speed : -speed));
      for (const [what, seen] of [["round a corner", corner], ["right round", about]] as const) {
        expect(seen.slide, `${name} ${what}: standing paws stay put`).toBeLessThan(0.002);
        expect(seen.short, `${name} ${what}: no paw is asked for further than its leg goes`).toBeLessThan(0.001);
        expect(seen.jolt, `${name} ${what}: neither end of it is snatched up or down`).toBeLessThan(jolt);
        expect(seen.lowest, `${name} ${what}: it stays up on its legs`).toBeGreaterThan(0.16);
      }
    }
  });

  /**
   * Forward and sideways held at once, with the camera swinging round after
   * the cat as it does in the game, so that it is on a curve and never
   * straightens out of it.
   */
  function veer(speed: number, aside: number, seen: (cat: Cat, time: number) => void): void {
    const cat = new Cat(new BoxEnvironment());
    const { locomotion } = cat;
    let camera = 0;
    for (let time = 0; time < 7; time += STEP) {
      const heading = camera + (time > 1 ? aside : 0);
      locomotion.desiredVelocity.set(Math.sin(heading) * speed, 0, Math.cos(heading) * speed);
      cat.update(STEP);
      camera = dampAngle(camera, locomotion.yaw, 0.5 + Math.min(1.3, speed * 0.45), STEP);
      if (time > 2.5) seen(cat, time);
    }
  }

  it("keeps its legs in step and does not cross them, steered forward and sideways at once", () => {
    const facing = new THREE.Euler();
    for (const aside of [-Math.PI / 4, Math.PI / 4]) {
      for (const speed of [0.6, 0.85, 1.3, 1.6, 1.9]) {
        const landed: Record<LegId, number[]> = { FL: [], FR: [], HL: [], HR: [] };
        const was: Partial<Record<LegId, boolean>> = {};
        let crossed = 0;
        let looked = 0;
        veer(speed, aside, ({ locomotion, rig: { pose } }, time) => {
          looked += 1;
          for (const id of LEG_IDS) {
            const { planted } = locomotion.feet[id];
            if (planted && was[id] === false) landed[id].push(time);
            was[id] = planted;
          }
          // How far left one paw is of the other, across the way that end of it faces.
          for (const end of ["F", "H"] as const) {
            const way = facing.setFromQuaternion(end === "F" ? pose.chestRotation : pose.pelvisRotation, "YXZ").y;
            const left = locomotion.feet[`${end}L`].position;
            const right = locomotion.feet[`${end}R`].position;
            if ((left.x - right.x) * Math.cos(way) - (left.z - right.z) * Math.sin(way) < 0) crossed += 1;
          }
        });
        expect(crossed / looked).toBeLessThan(0.05);
        // Each paw comes down half way between two landings of the one across from it.
        for (const end of ["F", "H"] as const) {
          const left = landed[`${end}L`];
          for (const time of landed[`${end}R`]) {
            const before = left.filter((other) => other <= time).at(-1);
            const after = left.find((other) => other > time);
            if (before === undefined || after === undefined) continue;
            const part = (time - before) / (after - before);
            expect(part).toBeGreaterThan(0.25);
            expect(part).toBeLessThan(0.75);
          }
        }
      }
    }
  });

  it("bends along the curve it is on, its shoulders leading the way round and its hips after them", () => {
    const facing = new THREE.Euler();
    for (const aside of [-Math.PI / 4, Math.PI / 4]) {
      let bend = 0;
      let looked = 0;
      veer(0.85, aside, ({ rig: { pose } }) => {
        const shoulders = facing.setFromQuaternion(pose.chestRotation, "YXZ").y;
        bend += angleDelta(facing.setFromQuaternion(pose.pelvisRotation, "YXZ").y, shoulders);
        looked += 1;
      });
      expect((bend / looked) * Math.sign(aside)).toBeGreaterThan(0.12);
    }
  });

  it("sets off and pulls up without a lurch, and can do it over and over", () => {
    for (const [name, speed, jolt] of [["a slow walk", 0.45, 0.005], ["a walk", 0.85, 0.006], ["a trot", 1.9, 0.006], ["a run", 3.7, 0.012]] as const) {
      const seen = ride(5, (time, want) => want.set(0, 0, time > 0.5 && time < 3 ? speed : 0));
      expect(seen.slide, `${name}: standing paws stay put`).toBeLessThan(0.002);
      expect(seen.short, `${name}: no paw is asked for further than its leg goes`).toBeLessThan(0.001);
      // A paw that was on its way to where a walking cat would want it is brought back under one that has stopped.
      expect(seen.jolt, `${name}: its chest does not drop onto a leg stretched out in front of it`).toBeLessThan(jolt);
    }
    const fidget = ride(6, (time, want) => want.set(0, 0, Math.floor(time / 0.6) % 2 === 0 ? 0.85 : 0));
    expect(fidget.slide).toBeLessThan(0.002);
    expect(fidget.short).toBeLessThan(0.001);
    expect(fidget.jolt).toBeLessThan(0.006);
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
