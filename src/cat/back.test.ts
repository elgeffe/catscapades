import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { buildBody, type BodyMesh } from "../creature/body-builder";
import { buildCatAnatomy, LEG_IDS } from "./anatomy";
import { Cat } from "./cat";
import { coatById, createCoat } from "./coat";
import { BoxEnvironment } from "./environment";

/**
 * The top of the cat, as a hand would find it: a line from between its ears
 * to the root of its tail, wherever the cat has got to and whatever shape it
 * is in. And what the cat can do with that line when there is a hand on it.
 */

const STEP = 1 / 60;

function settle(cat: Cat, seconds: number, each?: () => void): void {
  for (let time = 0; time < seconds; time += STEP) {
    each?.();
    cat.update(STEP);
  }
}

/** The line at a hundred and one places: where it is, which way it runs and which way the skin faces. */
function trace(cat: Cat): { point: THREE.Vector3; normal: THREE.Vector3; run: THREE.Vector3 }[] {
  const samples = [];
  for (let step = 0; step <= 100; step += 1) {
    const sample = { point: new THREE.Vector3(), normal: new THREE.Vector3(), run: new THREE.Vector3() };
    cat.backPoint(step / 100, sample.point, sample.normal, sample.run);
    samples.push(sample);
  }
  return samples;
}

describe("the line down the cat's back", () => {
  it("runs from between its ears to the root of its tail, evenly, with the skin facing up along the back", () => {
    const cat = new Cat(new BoxEnvironment());
    settle(cat, 1);
    const line = trace(cat);
    const first = line[0]!;
    const last = line[100]!;
    // A cat at the origin faces +Z: its head is in front of its tail, and higher.
    expect(first.point.z - last.point.z).toBeGreaterThan(0.25);
    expect(first.point.y).toBeGreaterThan(last.point.y + 0.04);
    expect(Math.abs(first.point.x)).toBeLessThan(0.01);
    expect(cat.backLength).toBeGreaterThan(0.33);
    expect(cat.backLength).toBeLessThan(0.45);
    // On the head and at the tail it is where the bones are: under the fur, not inside the cat.
    const head = cat.rig.pose.headPosition;
    expect(first.point.distanceTo(head)).toBeLessThan(0.09);
    expect(first.point.y).toBeGreaterThan(head.y);
    const stride = cat.backLength / 100;
    for (let index = 1; index <= 100; index += 1) {
      const sample = line[index]!;
      const before = line[index - 1]!;
      // Evenly by distance: a hand going at a steady pace does not hurry over the neck.
      expect(sample.point.distanceTo(before.point) / stride, `step ${index}`).toBeGreaterThan(0.5);
      expect(sample.point.distanceTo(before.point) / stride, `step ${index}`).toBeLessThan(1.5);
      expect(sample.normal.length()).toBeCloseTo(1, 5);
      expect(Math.abs(sample.normal.dot(sample.run)), `square at ${index}`).toBeLessThan(1e-5);
      // Towards the tail all the way.
      expect(sample.run.z, `run at ${index}`).toBeLessThan(0);
      if (index > 35) expect(sample.normal.y, `up at ${index}`).toBeGreaterThan(0.9);
    }
  });

  it("does not twist anywhere along it, whatever the cat is doing with its head", () => {
    // Looking up over its shoulder, as at a hand: the neck bent right back is where a line through the joints turns sharpest.
    for (const look of [null, new THREE.Vector3(0.5, 1.1, -0.3), new THREE.Vector3(-0.6, 0.05, 0.3), new THREE.Vector3(0, 1.4, 0.05)]) {
      const cat = new Cat(new BoxEnvironment());
      settle(cat, 1.2, () => {
        cat.locomotion.lookAt = look;
      });
      const line = trace(cat);
      let sharpest = 0;
      for (let index = 1; index <= 100; index += 1) sharpest = Math.max(sharpest, line[index]!.normal.angleTo(line[index - 1]!.normal));
      // A hundredth of the cat is four millimetres. Where the neck is thrown right back the skin itself turns a
      // corner between the neck and the shoulders, and a hand turns ten or a dozen degrees in that distance going
      // over it. It never turns thirty: that is a line that has left the skin and doubled back on itself.
      expect(sharpest, `looking at ${look ? look.toArray().join(",") : "nothing"}`).toBeLessThan(0.3);
    }
  });

  it("goes where the cat goes: down at the hips when it sits, and round with it when it turns", () => {
    const cat = new Cat(new BoxEnvironment());
    settle(cat, 1);
    const stood = trace(cat);
    const length = cat.backLength;
    cat.locomotion.sit = 1;
    settle(cat, 2);
    const sat = trace(cat);
    expect(sat[100]!.point.y).toBeLessThan(stood[100]!.point.y - 0.06);
    expect(sat[30]!.point.y).toBeGreaterThan(sat[100]!.point.y + 0.08);
    // It is the same cat: no longer, and not much shorter for being folded.
    expect(cat.backLength / length).toBeGreaterThan(0.85);
    expect(cat.backLength / length).toBeLessThan(1.1);

    const turned = new Cat(new BoxEnvironment());
    turned.place(new THREE.Vector3(2, 0, -1), Math.PI / 2);
    settle(turned, 1);
    const line = trace(turned);
    // Facing +X now, a couple of metres off.
    expect(line[0]!.point.x - line[100]!.point.x).toBeGreaterThan(0.25);
    expect(Math.abs(line[50]!.point.z + 1)).toBeLessThan(0.02);
    expect(line[50]!.point.x).toBeGreaterThan(1.8);
  });
});

describe("the line down the cat's back and its skin", () => {
  let body: BodyMesh;
  /** The vertices of the skin that lie along the middle of the cat's top, from its brow to behind the root of its tail. */
  let ridge: number[];
  const CELL = 0.006;

  beforeAll(() => {
    const anatomy = buildCatAnatomy();
    const { landmarks } = anatomy;
    const coat = createCoat(coatById("tabby"), landmarks, landmarks.skull, landmarks.headScale);
    // A coarse skin is enough to see where it goes.
    body = buildBody({ parts: anatomy.parts, boneCount: anatomy.boneCount, regionCount: anatomy.regionCount, cell: CELL, smoothing: 2, relaxReach: 0.025, coat: coat.paint });
    const along: { z: number; vertex: number }[] = [];
    for (let vertex = 0; vertex < body.vertexCount; vertex += 1) {
      const x = body.positions[vertex * 3] as number;
      const y = body.positions[vertex * 3 + 1] as number;
      const z = body.positions[vertex * 3 + 2] as number;
      // The row of vertices on either side of the middle, on top, and facing up or nearly.
      if (Math.abs(x) > CELL * 0.62 || y < 0.22 || z < -0.19 || z > 0.24 || (body.normals[vertex * 3 + 1] as number) < 0.2) continue;
      along.push({ z, vertex });
    }
    along.sort((a, b) => b.z - a.z);
    ridge = along.map((entry) => entry.vertex);
  });

  /** Where those vertices are on a cat as it stands, worked out the way the renderer does it. */
  function skinned(cat: Cat): THREE.Vector3[] {
    const { bones, boneInverses } = cat.skeleton.skeleton;
    const matrices = bones.map((bone, index) => new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, boneInverses[index] as THREE.Matrix4));
    const rest = new THREE.Vector3();
    const moved = new THREE.Vector3();
    return ridge.map((vertex) => {
      rest.fromArray(body.positions, vertex * 3);
      const out = new THREE.Vector3();
      for (let slot = 0; slot < 8; slot += 1) {
        const weight = (slot < 4 ? body.skinWeight0[vertex * 4 + slot] : body.skinWeight1[vertex * 4 + slot - 4]) as number;
        if (weight === 0) continue;
        const bone = (slot < 4 ? body.skinIndex0[vertex * 4 + slot] : body.skinIndex1[vertex * 4 + slot - 4]) as number;
        out.addScaledVector(moved.copy(rest).applyMatrix4(matrices[bone] as THREE.Matrix4), weight);
      }
      return out;
    });
  }

  /** How far a point is from the skin's own ridge: from the nearest place on the line through those vertices. */
  function offSkin(point: THREE.Vector3, skin: readonly THREE.Vector3[]): number {
    let nearest = Infinity;
    const from = new THREE.Vector3();
    const span = new THREE.Vector3();
    const to = new THREE.Vector3();
    for (let index = 1; index < skin.length; index += 1) {
      from.copy(skin[index - 1] as THREE.Vector3);
      span.copy(skin[index] as THREE.Vector3).sub(from);
      const t = Math.max(0, Math.min(1, to.copy(point).sub(from).dot(span) / Math.max(1e-12, span.lengthSq())));
      nearest = Math.min(nearest, from.addScaledVector(span, t).distanceTo(point));
    }
    return nearest;
  }

  it("is on the skin that is drawn, however the cat is bent", () => {
    // What a cat on a lap gets up to, and the two that used to take the line off the skin: a head thrown right
    // back, which swings the back of the skull in behind the top of the neck, and a tail held straight up.
    const shapes: { name: string; seconds: number; pose: (cat: Cat) => void }[] = [
      { name: "standing", seconds: 1.2, pose: () => undefined },
      { name: "looking straight up", seconds: 1.2, pose: (cat) => (cat.locomotion.lookAt = new THREE.Vector3(0, 1.4, 0.05)) },
      { name: "looking up over its shoulder", seconds: 1.2, pose: (cat) => (cat.locomotion.lookAt = new THREE.Vector3(0.5, 1.1, -0.3)) },
      { name: "looking at its paws", seconds: 1.2, pose: (cat) => (cat.locomotion.lookAt = new THREE.Vector3(0, 0, 0.2)) },
      { name: "sitting, looking up", seconds: 2.5, pose: (cat) => { cat.locomotion.sit = 1; cat.locomotion.lookAt = new THREE.Vector3(0, 1.4, -0.2); } },
      { name: "lying", seconds: 2.5, pose: (cat) => (cat.locomotion.lie = 1) },
      { name: "crouching", seconds: 1.2, pose: (cat) => (cat.locomotion.crouch = 1) },
      { name: "arching", seconds: 1.2, pose: (cat) => (cat.locomotion.arch = 1) },
      { name: "rump and tail in the air", seconds: 1.2, pose: (cat) => { cat.locomotion.arch = -0.8; cat.locomotion.heave.rear = 0.04; cat.tailOverride = { lift: 1.4, curl: 0.1, sway: 0, hook: 0.4 }; } },
      { name: "with its lungs full", seconds: 1.2, pose: (cat) => (cat.breathOverride = 1) },
    ];
    const point = new THREE.Vector3();
    for (const shape of shapes) {
      const cat = new Cat(new BoxEnvironment());
      settle(cat, shape.seconds, () => shape.pose(cat));
      const skin = skinned(cat);
      let furthest = 0;
      let total = 0;
      for (let step = 0; step <= 100; step += 1) {
        const off = offSkin(cat.backPoint(step / 100, point), skin);
        furthest = Math.max(furthest, off);
        total += off;
      }
      // The vertices are a couple of millimetres either side of the middle, and the skin's weights are spread a
      // little after the line's are taken: a millimetre on the whole, and nowhere as much as six.
      expect(furthest, shape.name).toBeLessThan(0.006);
      expect(total / 101, shape.name).toBeLessThan(0.002);
    }
  });
});

describe("a cat with a hand on its back", () => {
  it("arches up under it or hollows away from it, and pushes either end of itself up on its legs, without moving a paw", () => {
    const cat = new Cat(new BoxEnvironment());
    const locomotion = cat.locomotion;
    settle(cat, 1);
    const paws = LEG_IDS.map((id) => locomotion.feet[id].position.clone());
    const middle = (): number => cat.backPoint(0.62, new THREE.Vector3()).y;
    const stood = { middle: middle(), chest: locomotion.chest.y, pelvis: locomotion.pelvis.y, length: locomotion.chest.distanceTo(locomotion.pelvis) };

    // Like a bridge: the middle of the back up, and the two ends of it a little nearer each other.
    locomotion.arch = 1;
    settle(cat, 1.2);
    expect(middle() - stood.middle).toBeGreaterThan(0.008);
    expect(locomotion.chest.distanceTo(locomotion.pelvis)).toBeLessThan(stood.length - 0.003);
    // The other way: hollow in the middle, and no shorter for it.
    locomotion.arch = -1;
    settle(cat, 1.2);
    expect(middle() - stood.middle).toBeLessThan(-0.006);
    expect(locomotion.chest.distanceTo(locomotion.pelvis)).toBeGreaterThan(stood.length - 0.004);
    locomotion.arch = 0;
    settle(cat, 1);
    expect(middle()).toBeCloseTo(stood.middle, 2);

    // Its hips up on its hind legs, by as much as was asked.
    locomotion.heave.rear = 0.03;
    settle(cat, 1);
    expect(locomotion.pelvis.y - stood.pelvis).toBeGreaterThan(0.024);
    expect(locomotion.pelvis.y - stood.pelvis).toBeLessThan(0.034);
    expect(Math.abs(locomotion.chest.y - stood.chest)).toBeLessThan(0.006);
    // Asked for more than its legs are long, it gets what its legs are long, and its paws stay on the floor.
    locomotion.heave.rear = 0.3;
    locomotion.heave.front = 0.3;
    settle(cat, 1);
    expect(locomotion.pelvis.y - stood.pelvis).toBeLessThan(0.06);
    expect(locomotion.chest.y - stood.chest).toBeLessThan(0.04);
    expect(locomotion.pelvis.y - stood.pelvis).toBeGreaterThan(0.03);
    for (const id of LEG_IDS) expect(cat.rig.reachError[id], `${id} on the floor`).toBeLessThan(0.008);
    locomotion.heave.rear = 0;
    locomotion.heave.front = 0;
    settle(cat, 1);
    expect(locomotion.pelvis.y).toBeCloseTo(stood.pelvis, 2);

    // Through all of that, not a paw has moved.
    LEG_IDS.forEach((id, index) => {
      const foot = locomotion.feet[id];
      expect(foot.planted, id).toBe(true);
      expect(foot.position.distanceTo(paws[index]!), id).toBeLessThan(0.002);
    });
  });

  it("has its loose skin taken along by the hand, and gets it back when the hand has gone", () => {
    const cat = new Cat(new BoxEnvironment());
    settle(cat, 1.5);
    const moved = new THREE.Vector3();
    expect(cat.flesh.displacement("scruff", moved).length()).toBeLessThan(0.0005);
    // Down from the head to the middle of the back, at the pace a hand strokes at.
    let furthest = 0;
    let towardsTail = 0;
    const length = cat.backLength;
    for (let along = 0.05; along < 0.6; along += (0.27 * STEP) / length) {
      cat.stroked(along, 1, STEP);
      cat.update(STEP);
      const scruff = cat.flesh.displacement("scruff", moved);
      if (scruff.length() > furthest) {
        furthest = scruff.length();
        towardsTail = -scruff.z;
      }
    }
    // Millimetres of it, the way the hand was going, and no further than skin stretches.
    expect(furthest).toBeGreaterThan(0.003);
    expect(furthest).toBeLessThan(0.012);
    expect(towardsTail).toBeGreaterThan(0.002);
    // The rump is nowhere near that hand.
    expect(cat.flesh.displacement("rump.L", moved).length()).toBeLessThan(0.001);
    // A hand that only lies there drags nothing.
    for (let index = 0; index < 90; index += 1) {
      cat.stroked(0.6, 1, STEP);
      cat.update(STEP);
    }
    expect(cat.flesh.displacement("scruff", moved).length()).toBeLessThan(0.001);
    // And taken away, it leaves the cat as it found it.
    for (let index = 0; index < 90; index += 1) {
      cat.stroked(0.6, 0, STEP);
      cat.update(STEP);
    }
    for (const name of ["scruff", "rump.L", "gluteus.L"]) expect(cat.flesh.displacement(name, moved).length(), name).toBeLessThan(0.0005);
  });
});
