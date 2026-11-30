import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { DIGITS, FINGERS, HAND_SHAPES, type HandShapeName } from "./hand";
import { SIDES, type Side } from "./human-anatomy";
import { HumanBody, type Handhold } from "./human-body";
import { HumanModel } from "./human-model";

/**
 * The person's hands: that there is skin on every finger and a bone under
 * it, that the shapes a hand is asked for by name are what they say they
 * are, and that a hand sent for something gets to it, with as much of the
 * rest of them following it down as that takes and no more.
 */

const STEP = 1 / 60;
const tip = new THREE.Vector3();
const palm = new THREE.Vector3();
const facing = new THREE.Vector3();
const knuckle = new THREE.Vector3();
const at = new THREE.Vector3();
const turn = new THREE.Quaternion();

function stand(): HumanBody {
  const body = new HumanBody();
  body.place(new THREE.Vector3(), 0);
  return body;
}

function run(body: HumanBody, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) body.update(STEP);
}

/** Somebody standing with both hands in one of the shapes that has a name. */
function inShape(name: HandShapeName): HumanBody {
  const body = stand();
  body.shape = name;
  run(body, 1);
  return body;
}

/** How far the tip of a finger or thumb is from the middle of the palm of its hand, metres. */
function fromPalm(body: HumanBody, side: Side, digit: (typeof DIGITS)[number]): number {
  return body.rig.fingertip(side, digit, tip).distanceTo(body.palm(side, palm));
}

const MUG: Handhold = { grasp: "around", girth: 0.041, depth: 0.047, bulk: 0.041 };
const PLATE: Handhold = { grasp: "both", girth: 0.11, depth: 0.011, bulk: 0.11 };
const REMOTE: Handhold = { grasp: "over", girth: 0.045, depth: 0.02, bulk: 0.045 };

/** Somebody who has had a second to get a hand to something that is `forward` of their feet and `up` off the floor, and a little to their right. */
function reaching(up: number, forward: number, grasp: Handhold = MUG): HumanBody {
  const body = stand();
  body.gesture = "reach";
  body.grasp = grasp;
  body.reach.set(grasp.grasp === "both" ? 0 : -0.12, up, forward);
  run(body, 1);
  return body;
}

/** How far what the hand has hold of is from where it was sent, metres: nothing, if it got there. */
function short(body: HumanBody): number {
  body.held(at, turn);
  return at.distanceTo(body.reach);
}

const hips = (body: HumanBody): number => body.rig.pose.pelvis.y;

describe("the skin of the hands", () => {
  let model: HumanModel;
  beforeAll(() => {
    model = new HumanModel();
  });

  it("is grown finer than the rest of them, and there is a good deal of it", () => {
    const mesh = model.body;
    expect(model.handVertices).toBeGreaterThan(10000);
    expect(model.handVertices).toBeLessThan(mesh.vertexCount / 2);
    for (let index = 0; index < mesh.positions.length; index += 1) expect(Number.isFinite(mesh.positions[index])).toBe(true);
  });

  it("is carried whole by the bones: what each bit of it follows adds up to all of it", () => {
    const mesh = model.body;
    let worst = 0;
    for (let vertex = mesh.vertexCount - model.handVertices; vertex < mesh.vertexCount; vertex += 1) {
      let sum = 0;
      for (let slot = 0; slot < 4; slot += 1) sum += (mesh.skinWeight0[vertex * 4 + slot] as number) + (mesh.skinWeight1[vertex * 4 + slot] as number);
      worst = Math.max(worst, Math.abs(sum - 1));
    }
    expect(worst).toBeLessThan(1e-3);
  });

  it("has every joint of every finger and thumb under some of it", () => {
    const mesh = model.body;
    const led = new Map<number, number>();
    for (let vertex = mesh.vertexCount - model.handVertices; vertex < mesh.vertexCount; vertex += 1) {
      for (let slot = 0; slot < 4; slot += 1) {
        if ((mesh.skinWeight0[vertex * 4 + slot] as number) > 0.5) led.set(mesh.skinIndex0[vertex * 4 + slot] as number, (led.get(mesh.skinIndex0[vertex * 4 + slot] as number) ?? 0) + 1);
        if ((mesh.skinWeight1[vertex * 4 + slot] as number) > 0.5) led.set(mesh.skinIndex1[vertex * 4 + slot] as number, (led.get(mesh.skinIndex1[vertex * 4 + slot] as number) ?? 0) + 1);
      }
    }
    for (const side of SIDES) {
      for (const digit of DIGITS) {
        for (const joint of [1, 2, 3]) {
          const name = `${digit}${joint}.${side}`;
          expect(led.get(model.skeleton.index(name)) ?? 0, name).toBeGreaterThan(20);
        }
      }
    }
  });
});

describe("the shapes of a hand", () => {
  it("shuts into a fist: every fingertip comes in to the palm, which a flat hand's are a long way from", () => {
    const fist = inShape("fist");
    const flat = inShape("flat");
    for (const side of SIDES) {
      for (const finger of FINGERS) {
        expect(fromPalm(fist, side, finger), `${finger} ${side}`).toBeLessThan(0.045);
        expect(fromPalm(flat, side, finger), `${finger} ${side}`).toBeGreaterThan(0.085);
      }
    }
  });

  it("points with one finger and keeps the others shut", () => {
    const body = inShape("point");
    for (const side of SIDES) {
      expect(fromPalm(body, side, "index")).toBeGreaterThan(0.1);
      for (const finger of ["middle", "ring", "little"] as const) expect(fromPalm(body, side, finger), `${finger} ${side}`).toBeLessThan(0.04);
    }
  });

  it("brings the thumb round to meet the fingers on something thin: a pen, a pointer", () => {
    const body = inShape("pen");
    for (const side of SIDES) {
      const thumb = body.rig.fingertip(side, "thumb", tip).clone();
      body.palm(side, palm);
      body.palmFacing(side, facing);
      // In front of the palm, and no further from the first finger than the width of two fingers.
      expect(thumb.clone().sub(palm).dot(facing)).toBeGreaterThan(0.015);
      expect(thumb.distanceTo(body.rig.fingertip(side, "index", tip))).toBeLessThan(0.05);
    }
  });

  it("never bends a finger back through the hand, whatever it is asked for", () => {
    for (const name of Object.keys(HAND_SHAPES) as HandShapeName[]) {
      const body = inShape(name);
      for (const side of SIDES) {
        body.palmFacing(side, facing);
        for (const finger of FINGERS) {
          body.rig.fingertip(side, finger, tip);
          body.rig.fingerJoint(side, finger, 0, knuckle);
          // A splayed hand arches back a little, and that is all.
          expect(tip.sub(knuckle).dot(facing), `${name} ${finger} ${side}`).toBeGreaterThan(-0.015);
        }
      }
    }
  });

  it("makes the left hand the same shape as the right, the other way round", () => {
    for (const name of ["relaxed", "grip", "book", "keys"] as const) {
      const body = inShape(name);
      for (const digit of DIGITS) expect(fromPalm(body, "L", digit), `${name} ${digit}`).toBeCloseTo(fromPalm(body, "R", digit), 4);
    }
  });
});

describe("a hand sent for something", () => {
  it("gets to it on the floor, with them down on their heels and the other hand on a knee", () => {
    const body = reaching(0.047, 0.42);
    expect(short(body)).toBeLessThan(0.02);
    expect(body.crouching).toBeGreaterThan(0.9);
    expect(hips(body)).toBeLessThan(0.45);
    // The left hand is not left hanging: it is on the thigh, between the hip and the knee.
    const hip = body.rig.hip.L;
    const along = knuckle.subVectors(body.rig.knee.L, hip);
    const length = along.length();
    along.normalize();
    const hand = body.palm("L", palm).sub(hip);
    const share = hand.dot(along) / length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(1.05);
    expect(hand.addScaledVector(along, -hand.dot(along)).length()).toBeLessThan(0.12);
  });

  it("gets to it on a low table with a bow and a bend of the knees, not a squat", () => {
    const body = reaching(0.45, 0.45);
    expect(short(body)).toBeLessThan(0.02);
    expect(hips(body)).toBeGreaterThan(0.65);
    expect(hips(body)).toBeLessThan(0.86);
    expect(body.rig.pose.pitch + body.rig.pose.bend).toBeGreaterThan(1);
  });

  it("gets to it on a desk with a bow alone, and on a worktop with less of one", () => {
    const desk = reaching(0.8, 0.5);
    const worktop = reaching(0.95, 0.55);
    for (const body of [desk, worktop]) {
      expect(short(body)).toBeLessThan(0.02);
      // The knees give as they bow, and that is all the legs do about it.
      expect(hips(body)).toBeGreaterThan(0.86);
    }
    expect(worktop.rig.pose.pitch + worktop.rig.pose.bend).toBeLessThan(desk.rig.pose.pitch + desk.rig.pose.bend);
    expect(worktop.rig.pose.pitch + worktop.rig.pose.bend).toBeLessThan(0.6);
  });

  it("leans in over the desk for something at the back of it, where a bow alone would leave the hand short", () => {
    const near = reaching(0.8, 0.5);
    const far = reaching(0.8, 0.85);
    expect(short(far)).toBeLessThan(0.03);
    expect(hips(far)).toBeGreaterThan(0.86);
    // Bowed further, and with the hips forward of where a bow by itself puts them.
    expect(far.rig.pose.pitch + far.rig.pose.bend).toBeGreaterThan(near.rig.pose.pitch + near.rig.pose.bend + 0.3);
    expect(far.rig.pose.pelvis.z).toBeGreaterThan(near.rig.pose.pelvis.z + 0.04);
  });

  it("gets to it on a shelf at the height of their head without the rest of them doing anything about it", () => {
    const body = reaching(1.6, 0.45);
    expect(short(body)).toBeLessThan(0.02);
    expect(body.crouching).toBeLessThan(0.02);
    expect(hips(body)).toBeGreaterThan(0.92);
    expect(body.rig.pose.feet.L.pitch).toBeLessThan(0.05);
  });

  it("goes up on their toes for something over their head", () => {
    const flat = reaching(1.6, 0.45);
    const body = reaching(2, 0.42);
    expect(hips(body)).toBeGreaterThan(hips(flat) + 0.05);
    for (const side of SIDES) {
      expect(body.rig.pose.feet[side].pitch).toBeGreaterThan(0.5);
      expect(body.rig.pose.feet[side].position.y).toBeGreaterThan(flat.rig.pose.feet[side].position.y + 0.05);
    }
    // It is still out of reach, but by less than it would be from flat feet.
    expect(short(body)).toBeLessThan(0.15);
  });

  it("does not tie them in a knot over what is nowhere near", () => {
    const body = reaching(0.4, 2);
    expect(short(body)).toBeGreaterThan(0.5);
    expect(body.crouching).toBeLessThan(0.02);
    expect(hips(body)).toBeGreaterThan(0.92);
  });

  it("is not followed into the furniture: with a bookcase in front of them, it is short of the top sooner than their face is in the shelves", () => {
    const high = (room: number): HumanBody => {
      const body = stand();
      body.room.fill(room);
      body.gesture = "reach";
      body.grasp = MUG;
      body.reach.set(-0.12, 1.95, 0.5);
      run(body, 1);
      return body;
    };
    // With nothing there, they go up on their toes and lean in after it.
    const free = high(Infinity);
    expect(free.rig.pose.pelvis.z).toBeGreaterThan(0.2);
    // With the front of something a step away, they go up on their toes and no further forward than leaves them clear of it.
    const kept = high(0.3);
    expect(kept.rig.pose.feet.L.pitch).toBeGreaterThan(0.5);
    expect(kept.rig.pose.pelvis.z).toBeLessThan(0.3 - 0.12);
    // The middle of the head is a little in front of the joint it turns on, and the face a little in front of that.
    expect(kept.rig.headPosition.z).toBeLessThan(0.3 - 0.15);
    expect(short(kept)).toBeGreaterThan(short(free) + 0.05);
    // What is low in front of them is no bar to bowing over it: a desk does not keep a hand from the back of it.
    const desk = stand();
    desk.room.fill(Infinity);
    desk.room[0] = desk.room[1] = desk.room[2] = 0.3;
    desk.gesture = "reach";
    desk.grasp = MUG;
    desk.reach.set(-0.12, 0.8, 0.85);
    run(desk, 1);
    expect(short(desk)).toBeLessThan(0.03);
    expect(desk.rig.headPosition.z).toBeGreaterThan(0.3);
  });

  it("can be asked how far short it would be of somewhere, before it is sent", () => {
    const body = stand();
    run(body, 0.2);
    expect(body.shortOf(at.set(-0.12, 0.8, 0.5), MUG)).toBeLessThan(0.005);
    expect(body.shortOf(at.set(-0.12, 0.047, 0.42), MUG)).toBeLessThan(0.005);
    expect(body.shortOf(at.set(-0.12, 2.3, 0.42), MUG)).toBeGreaterThan(0.2);
    expect(body.shortOf(at.set(-0.12, 0.8, 1.6), MUG)).toBeGreaterThan(0.3);
    // Asking changes nothing: they are still stood there with their hands by their sides.
    run(body, 0.5);
    expect(body.crouching).toBeLessThan(0.01);
    expect(hips(body)).toBeGreaterThan(0.92);
    expect(body.grasp).toBeNull();
  });

  it("goes with the other one, either side of something too big for one", () => {
    const body = reaching(0.011, 0.45, PLATE);
    expect(short(body)).toBeLessThan(0.02);
    const left = body.palm("L", new THREE.Vector3());
    const right = body.palm("R", new THREE.Vector3());
    // A palm against each edge of it, with it between them, and facing each other across it.
    expect(left.distanceTo(right)).toBeGreaterThan(0.2);
    expect(left.distanceTo(right)).toBeLessThan(0.26);
    expect(left.y).toBeLessThan(0.08);
    expect(right.y).toBeLessThan(0.08);
    expect(body.palmFacing("L", facing).dot(body.palmFacing("R", knuckle))).toBeLessThan(-0.9);
  });

  it("comes down on something flat from above, and round something upright from the side", () => {
    const remote = reaching(0.02, 0.45, REMOTE);
    expect(short(remote)).toBeLessThan(0.02);
    expect(remote.palmFacing("R", facing).y).toBeLessThan(-0.9);
    const mug = reaching(0.047, 0.42);
    expect(Math.abs(mug.palmFacing("R", facing).y)).toBeLessThan(0.2);
    // Round the mug, the fingers are folded; the thumb is on the near side of it.
    expect(fromPalm(mug, "R", "middle")).toBeLessThan(0.1);
  });

  it("brings it up in front of them once they have it, and they stand up", () => {
    const body = reaching(0.047, 0.42);
    body.gesture = "hold";
    run(body, 1.2);
    expect(body.crouching).toBeLessThan(0.03);
    body.held(at, turn);
    expect(at.y).toBeGreaterThan(0.9);
    expect(at.y).toBeLessThan(1.25);
    expect(at.z).toBeGreaterThan(0.2);
    // A mug is carried upright.
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(turn).y).toBeGreaterThan(0.97);
  });
});

describe("something to read", () => {
  it("is out while they read, open in both hands with its pages towards their face, and put away when they stop", () => {
    const body = stand();
    expect(body.book(at, turn)).toBe(0);
    body.gesture = "read";
    run(body, 1.2);
    expect(body.book(at, turn)).toBeGreaterThan(0.95);
    const left = body.palm("L", new THREE.Vector3());
    const right = body.palm("R", new THREE.Vector3());
    // Between the hands, in front of their chest.
    expect(at.distanceTo(left)).toBeLessThan(0.14);
    expect(at.distanceTo(right)).toBeLessThan(0.14);
    expect(at.z).toBeGreaterThan(0.25);
    // Its pages face their eyes, its top is uppermost, and their right is the book's right.
    const pages = new THREE.Vector3(0, 0, 1).applyQuaternion(turn);
    const eyes = body.eyes(new THREE.Vector3()).sub(at).normalize();
    expect(pages.dot(eyes)).toBeGreaterThan(0.6);
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(turn).y).toBeGreaterThan(0.5);
    expect(new THREE.Vector3(1, 0, 0).applyQuaternion(turn).x).toBeLessThan(-0.95);
    // The backs of the fingers are behind it and the thumbs in front.
    for (const side of SIDES) {
      expect(body.rig.fingertip(side, "middle", tip).sub(at).dot(pages)).toBeLessThan(0.02);
      expect(body.rig.fingertip(side, "thumb", tip).sub(at).dot(pages)).toBeGreaterThan(0.02);
    }
    // And they are looking down at it.
    expect(body.rig.pose.headPitch).toBeGreaterThan(0.4);
    body.gesture = "swing";
    run(body, 1);
    expect(body.book(at, turn)).toBeLessThan(0.02);
  });
});
