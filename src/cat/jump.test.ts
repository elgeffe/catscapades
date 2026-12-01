import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { angleDelta } from "../core/math";
import { LEG_IDS } from "./anatomy";
import { Cat } from "./cat";
import { BoxEnvironment } from "./environment";
import { CatJump, createJumpTarget, type JumpTarget } from "./jump";

const STEP = 1 / 60;

interface Flight {
  found: boolean;
  target: JumpTarget;
  /** Highest the middle of the body got. */
  apex: number;
  finite: boolean;
  seconds: number;
  touchdowns: number;
}

function leap(cat: Cat, yaw: number, power = 0, settle = 0.6): Flight {
  const jump = new CatJump(cat);
  const target = createJumpTarget();
  const flight: Flight = { found: false, target, apex: -Infinity, finite: true, seconds: 0, touchdowns: 0 };
  jump.onTouchdown = () => {
    flight.touchdowns += 1;
  };
  // Let the cat stand for a moment first.
  for (let index = 0; index < 20; index += 1) cat.update(STEP);
  flight.found = jump.plan(yaw, power, target);
  if (!flight.found) return flight;
  jump.begin(target, power);
  const centre = new THREE.Vector3();
  const probe = new THREE.Vector3();
  let after = 0;
  for (let index = 0; index < 600 && after < settle; index += 1) {
    cat.update(STEP, () => jump.update(STEP));
    if (jump.active) flight.seconds += STEP;
    else after += STEP;
    flight.apex = Math.max(flight.apex, cat.centre(centre).y);
    for (const bone of cat.skeleton.bones) {
      probe.setFromMatrixPosition(bone.matrixWorld);
      if (!Number.isFinite(probe.x + probe.y + probe.z)) flight.finite = false;
    }
  }
  return flight;
}

function expectStandingOn(cat: Cat, height: number): void {
  for (const id of LEG_IDS) {
    const foot = cat.locomotion.feet[id];
    expect(foot.planted, `${id} planted`).toBe(true);
    expect(foot.position.y, `${id} height`).toBeCloseTo(height, 2);
    expect(cat.rig.reachError[id], `${id} reach`).toBeLessThan(0.01);
  }
  expect(cat.locomotion.chest.y - height).toBeGreaterThan(0.17);
  expect(cat.locomotion.chest.y - height).toBeLessThan(0.26);
}

describe("jumping", () => {
  it("leaps up onto a chair-high box and ends standing on it", () => {
    const environment = new BoxEnvironment().addBox(-0.5, 0, 0.55, 0.5, 0.45, 1.4);
    const cat = new Cat(environment);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("up");
    expect(flight.finite).toBe(true);
    expect(flight.touchdowns).toBe(1);
    expect(flight.target.point.y).toBeCloseTo(0.45, 3);
    expect(flight.apex).toBeLessThan(0.45 + 0.5);
    expectStandingOn(cat, 0.45);
    expect(cat.locomotion.suspended).toBe(false);
  });

  it("reaches a kitchen counter from the floor but not the top of a wardrobe", () => {
    const counter = new Cat(new BoxEnvironment().addBox(-0.5, 0, 0.5, 0.5, 0.9, 1.3));
    const up = leap(counter, 0);
    expect(up.target.kind).toBe("up");
    expectStandingOn(counter, 0.9);

    const wardrobe = new Cat(new BoxEnvironment().addBox(-0.5, 0, 0.5, 0.5, 1.9, 1.3));
    const blocked = leap(wardrobe, 0);
    // Nothing to land on up there, and a wall in the way: all that is left is a hop on the spot.
    expect(blocked.found ? blocked.target.kind : "hop").toBe("hop");
    expectStandingOn(wardrobe, 0);
    expect(wardrobe.locomotion.frontPoint.z).toBeLessThan(0.5);
  });

  it("jumps down from a table and lands clear of it", () => {
    const environment = new BoxEnvironment().addBox(-0.5, 0, -1.2, 0.5, 0.75, 0.3);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 0.75, 0), 0);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("down");
    expect(flight.finite).toBe(true);
    expectStandingOn(cat, 0);
    expect(cat.locomotion.rearPoint.z).toBeGreaterThan(0.38);
  });

  it("hops along open floor, further with more power", () => {
    const short = new Cat(new BoxEnvironment());
    const a = leap(short, 0, 0);
    expect(a.target.kind).toBe("hop");
    const far = new Cat(new BoxEnvironment());
    const b = leap(far, 0, 1);
    expect(b.target.point.z).toBeGreaterThan(a.target.point.z + 0.4);
    expectStandingOn(short, 0);
    expectStandingOn(far, 0);
    expect(far.locomotion.centre(new THREE.Vector3()).z).toBeCloseTo(b.target.point.z, 1);
  });

  it("clears a low wall and lands on the far side", () => {
    const environment = new BoxEnvironment().addBox(-0.5, 0, 0.5, 0.5, 0.3, 0.56);
    const cat = new Cat(environment);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("over");
    expect(flight.apex).toBeGreaterThan(0.45);
    expectStandingOn(cat, 0);
    expect(cat.locomotion.rearPoint.z).toBeGreaterThan(0.56);
  });

  it("lands along a narrow shelf instead of across it", () => {
    const environment = new BoxEnvironment().addBox(-1, 0.56, 0.6, 1, 0.6, 0.8);
    const cat = new Cat(environment);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("up");
    expect(Math.abs(Math.abs(angleDelta(0, flight.target.yaw)) - Math.PI / 2)).toBeLessThan(1e-6);
    expectStandingOn(cat, 0.6);
    expect(Math.abs(Math.abs(angleDelta(0, cat.locomotion.yaw)) - Math.PI / 2)).toBeLessThan(0.05);
    for (const id of LEG_IDS) {
      const z = cat.locomotion.feet[id].position.z;
      expect(z).toBeGreaterThan(0.6);
      expect(z).toBeLessThan(0.8);
    }
  });

  it("takes a shelf a little to one side of the way it is looking rather than the drop dead ahead", () => {
    // Up on a table, with the floor beyond it and the end of a higher shelf just off the line.
    const environment = new BoxEnvironment().addBox(-0.5, 0, -1, 0.5, 0.75, 0.25).addBox(0.08, 0, 0.5, 1.2, 1.25, 1.3);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 0.75, 0), 0);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("up");
    expect(flight.target.point.x).toBeGreaterThan(0.08);
    expectStandingOn(cat, 1.25);

    // Without the shelf it is the floor, as before.
    const bare = new Cat(new BoxEnvironment().addBox(-0.5, 0, -1, 0.5, 0.75, 0.25));
    bare.place(new THREE.Vector3(0, 0.75, 0), 0);
    expect(leap(bare, 0).target.kind).toBe("down");
    // And a shelf well off to the side is not what was meant.
    const wide = new Cat(new BoxEnvironment().addBox(-0.5, 0, -1, 0.5, 0.75, 0.25).addBox(0.35, 0, 0.5, 1.2, 1.25, 1.3));
    wide.place(new THREE.Vector3(0, 0.75, 0), 0);
    expect(leap(wide, 0).target.kind).toBe("down");
  });

  it("will not jump up through a table it is standing under", () => {
    const environment = new BoxEnvironment().addBox(-1, 0.4, -1, 1, 0.44, 1);
    const cat = new Cat(environment);
    const flight = leap(cat, 0);
    if (flight.found) {
      expect(flight.target.kind).toBe("hop");
      expect(flight.apex).toBeLessThan(0.4 - 0.055);
    }
    expectStandingOn(cat, 0);
  });

  it("jumps down from under a shelf that juts out over the one it is on", () => {
    // A cat tree in a corner: a shelf, a bigger one over it that hides the floor in front from above, and the wall.
    const environment = new BoxEnvironment().addBox(-0.25, 0.56, -0.25, 0.25, 0.6, 0.25).addBox(-0.3, 1.11, -0.3, 0.3, 1.15, 1).addBox(-1, 0, 1, 1, 2, 1.2);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 0.6, 0), 0);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("down");
    expect(flight.target.point.y).toBeCloseTo(0, 2);
    expect(flight.apex, "under the shelf above all the way").toBeLessThan(1.11 - 0.055);
    expect(flight.finite).toBe(true);
    expectStandingOn(cat, 0);
  });

  it("takes the foot of the thing it is on and the floor beyond it for one place to land", () => {
    // The same shelf with a board a few fingers high sticking out from under it: too short to land on by itself.
    const environment = new BoxEnvironment().addBox(-0.25, 0.56, -0.25, 0.25, 0.6, 0.25).addBox(-0.3, 0, -0.3, 0.3, 0.06, 0.45);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 0.6, 0), 0);
    const flight = leap(cat, 0);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("down");
    // Facing the way it jumped, not turned to fit along the board.
    expect(Math.abs(angleDelta(cat.locomotion.yaw, 0))).toBeLessThan(0.2);
    expect(cat.locomotion.centre(new THREE.Vector3()).z).toBeGreaterThan(0.45);
    for (const id of LEG_IDS) {
      expect(cat.locomotion.feet[id].planted, `${id} planted`).toBe(true);
      expect(cat.locomotion.feet[id].position.y, `${id} on the board or the floor`).toBeLessThan(0.07);
      expect(cat.rig.reachError[id], `${id} reach`).toBeLessThan(0.01);
    }
  });

  it("jumps flatter than it was asked to where the ceiling is in the way", () => {
    // On top of the kitchen cupboards: a hand of air over its back, the counter below, and the jump button held down.
    const environment = new BoxEnvironment().addBox(-1, 1.5, -0.17, 1, 2.18, 0.17).addBox(-1, 0, -0.77, 1, 0.9, 0.17).addBox(-3, 2.56, -3, 3, 2.66, 3);
    const cat = new Cat(environment);
    cat.place(new THREE.Vector3(0, 2.18, 0), -Math.PI / 2);
    const flight = leap(cat, Math.PI, 1);
    expect(flight.found).toBe(true);
    expect(flight.target.kind).toBe("down");
    expect(flight.target.boost).toBeLessThan(0);
    expect(flight.apex).toBeLessThan(2.56 - 0.055);
    expect(flight.finite).toBe(true);
    expectStandingOn(cat, 0.9);
  });

  it("rears up on its haunches to spring onto something it is sat at the foot of", () => {
    // A seat on legs, and a cat sat with its forepaws under the edge of it, as a cat sits at somebody's knees. How
    // steep its back gets before its hind paws leave the floor, and whether the middle of it kept out of the seat.
    const spring = (edge: number): { found: boolean; rear: number; steepest: number; inside: number; cat: Cat } => {
      const environment = new BoxEnvironment().addBox(-0.5, 0.3, edge, 0.5, 0.45, edge + 0.9);
      const cat = new Cat(environment);
      cat.locomotion.sit = 1;
      for (let index = 0; index < 90; index += 1) cat.update(STEP);
      const jump = new CatJump(cat);
      const target = createJumpTarget();
      const found = jump.plan(0, 0, target);
      let steepest = 0;
      let inside = 0;
      if (found) {
        jump.begin(target, 0);
        cat.locomotion.sit = 0;
        const pose = cat.rig.pose;
        const centre = new THREE.Vector3();
        for (let index = 0; index < 400 && jump.active; index += 1) {
          cat.update(STEP, () => jump.update(STEP));
          const chest = pose.chestPosition;
          const hips = pose.pelvisPosition;
          if (!jump.airborne) steepest = Math.max(steepest, Math.atan2(chest.y - hips.y, Math.hypot(chest.x - hips.x, chest.z - hips.z)));
          cat.centre(centre);
          if (centre.z > edge && centre.y > 0.3 && centre.y < 0.45) inside += 1;
        }
        for (let index = 0; index < 40; index += 1) cat.update(STEP);
      }
      return { found, rear: target.rear, steepest, inside, cat };
    };

    // With room to lean into it, it leans into it.
    const open = spring(0.3);
    expect(open.found).toBe(true);
    expect(open.rear).toBe(0);
    expectStandingOn(open.cat, 0.45);

    // Hard up against it, leaning would put its shoulders into the edge. It stands up on its hind legs under the
    // edge instead and goes straight up, which is what a cat does.
    const close = spring(0.14);
    expect(close.found).toBe(true);
    expect(close.rear).toBeGreaterThan(0);
    expect(close.steepest).toBeGreaterThan(open.steepest + 0.15);
    expect(close.inside, "frames with the middle of it inside the seat").toBe(0);
    expectStandingOn(close.cat, 0.45);
  });

  it("picks up running again out of a landing", () => {
    const environment = new BoxEnvironment();
    const cat = new Cat(environment);
    const jump = new CatJump(cat);
    const target = createJumpTarget();
    cat.locomotion.desiredVelocity.set(0, 0, 3);
    for (let index = 0; index < 90; index += 1) cat.update(STEP);
    expect(cat.locomotion.gait).toBe("gallop");
    expect(jump.plan(0, 0, target)).toBe(true);
    const from = cat.centre(new THREE.Vector3()).z;
    jump.begin(target, 0);
    let frames = 0;
    while (jump.active && frames < 300) {
      if (jump.airborne) jump.exitSpeed = 3;
      cat.update(STEP, () => jump.update(STEP));
      frames += 1;
    }
    expect(frames).toBeLessThan(90);
    expect(cat.centre(new THREE.Vector3()).z - from).toBeGreaterThan(0.9);
    for (let index = 0; index < 40; index += 1) cat.update(STEP);
    expect(cat.locomotion.velocity.length()).toBeGreaterThan(2);
  });
});
