import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { buildBody, type BodyMesh } from "../creature/body-builder";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildCatAnatomy, type CatAnatomy } from "./anatomy";
import { Cat } from "./cat";
import { coatById, createCoat } from "./coat";
import { CatController, createCommand } from "./controller";
import { BoxEnvironment } from "./environment";
import { CatRig } from "./rig";

/**
 * The cat breathes with its body wall: ribs, flank and belly swing out from
 * the spine and back. These check that this is all that moves, that it moves
 * by about as much as a cat's side does, and that the cat breathes as hard as
 * what it has been doing calls for.
 */

const STEP = 1 / 60;

/** How often and how deeply the cat breathed over a stretch of time, from how full its lungs were at every step. */
function breathing(samples: readonly number[]): { perMinute: number; depth: number } {
  let low = Infinity;
  let high = -Infinity;
  for (const sample of samples) {
    low = Math.min(low, sample);
    high = Math.max(high, sample);
  }
  // A breath is counted as the lungs fill past half way; the rate is taken from first to last.
  const middle = (low + high) / 2;
  const breaths: number[] = [];
  for (let index = 1; index < samples.length; index += 1) {
    if ((samples[index - 1] as number) < middle && (samples[index] as number) >= middle) breaths.push(index * STEP);
  }
  const span = (breaths[breaths.length - 1] ?? 0) - (breaths[0] ?? 0);
  return { perMinute: span > 0 ? ((breaths.length - 1) / span) * 60 : 0, depth: high - low };
}

/** Lets a cat be for a while and writes down how full its lungs were at every step. */
function listen(cat: Cat, seconds: number, step: () => void = () => cat.update(STEP)): number[] {
  const samples: number[] = [];
  for (let time = 0; time < seconds - 1e-9; time += STEP) {
    step();
    samples.push(cat.rig.pose.breath);
  }
  return samples;
}

describe("the rig's body wall", () => {
  function build(): { rig: CatRig; skeleton: CreatureSkeleton; anatomy: CatAnatomy } {
    const anatomy = buildCatAnatomy();
    const skeleton = new CreatureSkeleton(anatomy);
    return { rig: new CatRig(skeleton, anatomy), skeleton, anatomy };
  }

  it("lies on the spine exactly when the cat is as it was modelled", () => {
    const { rig, skeleton, anatomy } = build();
    // A body that is bent, so that lying on the spine means something.
    rig.pose.chestPosition.y -= 0.04;
    rig.pose.chestRotation.setFromEuler(new THREE.Euler(0.1, 0.25, -0.06));
    rig.solve();
    expect(anatomy.landmarks.bodyWall.length).toBeGreaterThan(4);
    for (const { bone, host } of anatomy.landmarks.bodyWall) {
      const wall = skeleton.bone(bone).matrixWorld.elements;
      const spine = skeleton.bone(host).matrixWorld.elements;
      for (let element = 0; element < 16; element += 1) expect(wall[element], `${bone} [${element}]`).toBeCloseTo(spine[element] as number, 9);
    }
  });

  it("swells out sideways and downwards with a breath, and moves no other bone", () => {
    const { rig, skeleton, anatomy } = build();
    rig.solve();
    const before = skeleton.bones.slice(0, skeleton.jointCount).map((bone) => bone.matrixWorld.clone());
    rig.pose.breath = 1;
    rig.solve();

    const wall = new Map(anatomy.landmarks.bodyWall.map((entry) => [entry.bone, entry]));
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    let widest = 0;
    for (let index = 0; index < skeleton.jointCount; index += 1) {
      const bone = skeleton.bones[index] as THREE.Bone;
      const was = (before[index] as THREE.Matrix4).elements;
      const entry = wall.get(bone.name);
      if (!entry) {
        // Legs, head, tail, and the spine itself: all exactly where they were.
        for (let element = 0; element < 16; element += 1) expect(bone.matrixWorld.elements[element], `${bone.name} [${element}]`).toBe(was[element]);
        continue;
      }
      bone.matrixWorld.decompose(position, rotation, scale);
      // Still on its bone of the spine, and no longer or shorter along it.
      expect(position.distanceTo(new THREE.Vector3().setFromMatrixPosition(skeleton.bone(entry.host).matrixWorld)), bone.name).toBeLessThan(1e-9);
      expect(scale.x, bone.name).toBeCloseTo(1 + entry.swell[0], 9);
      expect(scale.y, bone.name).toBeCloseTo(1 + entry.swell[1], 9);
      expect(scale.z, bone.name).toBeCloseTo(1, 9);
      // Nothing hangs from the wall that would be stretched with it.
      expect(bone.children.length, bone.name).toBe(0);
      widest = Math.max(widest, entry.swell[0], entry.swell[1]);
    }
    // A full breath is a few parts in a hundred, not a balloon.
    expect(widest).toBeGreaterThan(0.03);
    expect(widest).toBeLessThan(0.09);

    // Breathed out, it draws in instead.
    rig.pose.breath = -0.4;
    rig.solve();
    for (const { bone, swell } of anatomy.landmarks.bodyWall) {
      skeleton.bone(bone).matrixWorld.decompose(position, rotation, scale);
      expect(scale.x, bone).toBeCloseTo(1 - 0.4 * swell[0], 9);
      expect(scale.y, bone).toBeCloseTo(1 - 0.4 * swell[1], 9);
    }
  });
});

describe("the cat's skin as it breathes", () => {
  let body: BodyMesh;
  /** Two cats alike in everything but how full their lungs are: the skin of each, x y z. */
  let empty: Float32Array;
  let full: Float32Array;
  /** For each vertex, how much of it the body wall owns, and how much the muscles slung from the wall. */
  let ofWall: Float32Array;
  let ofSling: Float32Array;
  /** The bone that owns most of each vertex. */
  let owner: string[];
  let spine = 0;

  /** Where the skin is on a cat as it stands, worked out the way the renderer does it. */
  function skinned(cat: Cat): Float32Array {
    const { bones, boneInverses } = cat.skeleton.skeleton;
    const matrices = bones.map((bone, index) => new THREE.Matrix4().multiplyMatrices(bone.matrixWorld, boneInverses[index] as THREE.Matrix4));
    const out = new Float32Array(body.vertexCount * 3);
    const rest = new THREE.Vector3();
    const moved = new THREE.Vector3();
    for (let vertex = 0; vertex < body.vertexCount; vertex += 1) {
      rest.fromArray(body.positions, vertex * 3);
      for (let slot = 0; slot < 8; slot += 1) {
        const weight = (slot < 4 ? body.skinWeight0[vertex * 4 + slot] : body.skinWeight1[vertex * 4 + slot - 4]) as number;
        if (weight === 0) continue;
        const bone = (slot < 4 ? body.skinIndex0[vertex * 4 + slot] : body.skinIndex1[vertex * 4 + slot - 4]) as number;
        moved.copy(rest).applyMatrix4(matrices[bone] as THREE.Matrix4);
        out[vertex * 3] = (out[vertex * 3] as number) + moved.x * weight;
        out[vertex * 3 + 1] = (out[vertex * 3 + 1] as number) + moved.y * weight;
        out[vertex * 3 + 2] = (out[vertex * 3 + 2] as number) + moved.z * weight;
      }
    }
    return out;
  }

  beforeAll(() => {
    const anatomy = buildCatAnatomy();
    const { landmarks } = anatomy;
    const coat = createCoat(coatById("tabby"), landmarks, landmarks.skull, landmarks.headScale);
    // A coarse skin is enough to see where it goes.
    body = buildBody({
      parts: anatomy.parts,
      boneCount: anatomy.boneCount,
      regionCount: anatomy.regionCount,
      cell: 0.006,
      smoothing: 2,
      relaxReach: 0.025,
      coat: coat.paint,
    });

    const cats = [0, 1].map((breath) => {
      const cat = new Cat(new BoxEnvironment());
      cat.breathOverride = breath;
      // Long enough for the flesh to hang still on both.
      for (let step = 0; step < 120; step += 1) cat.update(STEP);
      return cat;
    }) as [Cat, Cat];
    empty = skinned(cats[0]);
    full = skinned(cats[1]);
    spine = cats[0].rig.pose.chestPosition.y;

    // Which skinning bones are the wall, or flesh that sits on it, and which are muscles with one end on it.
    const skeleton = cats[0].skeleton;
    const walls = new Set(landmarks.bodyWall.map((entry) => entry.bone));
    const wall = new Set<number>();
    const sling = new Set<number>();
    for (const name of walls) wall.add(skeleton.index(name));
    anatomy.softMasses.forEach((mass, index) => {
      if (walls.has(mass.hostBone)) wall.add(skeleton.jointCount + anatomy.muscles.length + index);
    });
    anatomy.muscles.forEach((muscle, index) => {
      if (walls.has(muscle.originBone) || walls.has(muscle.insertionBone)) sling.add(skeleton.jointCount + index);
    });
    ofWall = new Float32Array(body.vertexCount);
    ofSling = new Float32Array(body.vertexCount);
    owner = [];
    for (let vertex = 0; vertex < body.vertexCount; vertex += 1) {
      let most = 0;
      let mostBone = 0;
      for (let slot = 0; slot < 8; slot += 1) {
        const weight = (slot < 4 ? body.skinWeight0[vertex * 4 + slot] : body.skinWeight1[vertex * 4 + slot - 4]) as number;
        const bone = (slot < 4 ? body.skinIndex0[vertex * 4 + slot] : body.skinIndex1[vertex * 4 + slot - 4]) as number;
        if (wall.has(bone)) ofWall[vertex] = (ofWall[vertex] as number) + weight;
        if (sling.has(bone)) ofSling[vertex] = (ofSling[vertex] as number) + weight;
        if (weight > most) {
          most = weight;
          mostBone = bone;
        }
      }
      owner.push((skeleton.bones[mostBone] as THREE.Bone).name);
    }
  }, 60_000);

  const shift = (vertex: number): [number, number, number] => [
    (full[vertex * 3] as number) - (empty[vertex * 3] as number),
    (full[vertex * 3 + 1] as number) - (empty[vertex * 3 + 1] as number),
    (full[vertex * 3 + 2] as number) - (empty[vertex * 3 + 2] as number),
  ];

  it("moves the ribs, flank and belly out by millimetres", () => {
    let count = 0;
    let least = Infinity;
    let most = 0;
    let flank = 0;
    let belly = 0;
    let widest = 0;
    let lowest = 0;
    for (let vertex = 0; vertex < body.vertexCount; vertex += 1) {
      // Skin that is the body wall's and nobody else's.
      if ((ofWall[vertex] as number) < 0.9) continue;
      count += 1;
      const [dx, dy, dz] = shift(vertex);
      const moved = Math.hypot(dx, dy, dz);
      least = Math.min(least, moved);
      most = Math.max(most, moved);
      // Out and down, never along the body.
      expect(Math.abs(dz)).toBeLessThan(0.0003);
      const x = empty[vertex * 3] as number;
      if (Math.abs(x) > 0.03) {
        flank += 1;
        expect(dx * Math.sign(x)).toBeGreaterThan(0);
        widest = Math.max(widest, Math.abs(dx));
      }
      if ((empty[vertex * 3 + 1] as number) < spine - 0.06) {
        belly += 1;
        expect(dy).toBeLessThan(0);
        lowest = Math.max(lowest, -dy);
      }
    }
    expect(count).toBeGreaterThan(500);
    expect(flank).toBeGreaterThan(250);
    expect(belly).toBeGreaterThan(150);
    // All of it moves, and none of it by more than a cat's side does in a deep breath.
    expect(least).toBeGreaterThan(0.0004);
    expect(most).toBeGreaterThan(0.004);
    expect(most).toBeLessThan(0.009);
    expect(widest).toBeGreaterThan(0.0015);
    expect(lowest).toBeGreaterThan(0.004);
  });

  it("leaves the paws, lower legs, tail and face where they were", () => {
    const still = /^(metacarpus|metatarsus|toesF|toesH|tail\d+|jaw|ear|eyelid|whisker)/;
    let checked = 0;
    let untouched = 0;
    let headMost = 0;
    for (let vertex = 0; vertex < body.vertexCount; vertex += 1) {
      const [dx, dy, dz] = shift(vertex);
      const moved = Math.hypot(dx, dy, dz);
      const name = owner[vertex] as string;
      if (still.test(name)) {
        checked += 1;
        // Not by a thousandth of a millimetre.
        expect(moved, name).toBeLessThan(1e-6);
      }
      if (name === "head") headMost = Math.max(headMost, moved);
      // Skin with no share in the wall, or in a muscle slung from it, has nothing to move it.
      if ((ofWall[vertex] as number) + (ofSling[vertex] as number) === 0) {
        untouched += 1;
        expect(moved, name).toBe(0);
      }
    }
    expect(checked).toBeGreaterThan(1500);
    expect(untouched).toBeGreaterThan(2500);
    // The skin of the neck runs up onto the back of the head; a twentieth of a millimetre of it comes along.
    expect(headMost).toBeLessThan(0.0001);
  });
});

describe("how hard the cat breathes", () => {
  it("breathes as a resting cat does when it has done nothing", () => {
    const cat = new Cat(new BoxEnvironment());
    const { perMinute, depth } = breathing(listen(cat, 60));
    // Twenty to thirty breaths a minute, and shallow.
    expect(perMinute).toBeGreaterThanOrEqual(20);
    expect(perMinute).toBeLessThanOrEqual(30);
    expect(depth).toBeGreaterThan(0.35);
    expect(depth).toBeLessThan(0.65);
    expect(cat.exertion).toBe(0);
  });

  it("blows after a run and gets its breath back", () => {
    const cat = new Cat(new BoxEnvironment());
    const rested = breathing(listen(cat, 20));
    cat.locomotion.desiredVelocity.set(0, 0, 3.6);
    listen(cat, 8);
    expect(cat.exertion).toBeGreaterThan(0.9);
    cat.locomotion.desiredVelocity.set(0, 0, 0);
    const blown = breathing(listen(cat, 5));
    expect(blown.perMinute).toBeGreaterThan(rested.perMinute * 2.5);
    expect(blown.depth).toBeGreaterThan(rested.depth * 1.6);
    // Half a minute later it is still a little quick; a minute later it is not.
    listen(cat, 55);
    const after = breathing(listen(cat, 20));
    expect(after.perMinute).toBeLessThanOrEqual(rested.perMinute + 3);
    expect(cat.exertion).toBeLessThan(0.01);
  });

  it("fills its lungs for a yawn, lets it all go, and breathes on as before", () => {
    const rested = breathing(listen(new Cat(new BoxEnvironment()), 20));
    const cat = new Cat(new BoxEnvironment());
    const controller = new CatController(cat);
    const command = createCommand();
    const step = (): void => controller.update(STEP, command);
    listen(cat, 2, step);
    controller.leisure.begin("yawn");
    const yawn = listen(cat, 3.2, step);
    expect(controller.leisure.act).toBe("none");
    // Fuller than any breath it takes otherwise, and then all the way back down.
    expect(Math.max(...yawn)).toBeGreaterThan(1.1);
    expect(yawn[yawn.length - 1] as number).toBeLessThan(0.4);
    // It sits down and has a wash in this time, and breathes through both.
    const after = breathing(listen(cat, 12, step));
    expect(Math.abs(after.perMinute - rested.perMinute)).toBeLessThan(2);
    expect(Math.abs(after.depth - rested.depth)).toBeLessThan(0.05);
  });

  it("breathes slowly and deeply asleep, and its back rises with it", () => {
    const cat = new Cat(new BoxEnvironment());
    const controller = new CatController(cat);
    const command = createCommand();
    const step = (): void => controller.update(STEP, command);
    const awake = breathing(listen(cat, 9, step));
    listen(cat, 36, step);
    expect(controller.leisure.asleep).toBe(true);
    let low = Infinity;
    let high = -Infinity;
    const asleep = breathing(
      listen(cat, 20, () => {
        step();
        low = Math.min(low, cat.rig.pose.chestPosition.y);
        high = Math.max(high, cat.rig.pose.chestPosition.y);
      }),
    );
    expect(controller.leisure.asleep).toBe(true);
    expect(asleep.perMinute).toBeGreaterThanOrEqual(12);
    expect(asleep.perMinute).toBeLessThanOrEqual(19);
    expect(asleep.perMinute).toBeLessThan(awake.perMinute);
    expect(asleep.depth).toBeGreaterThan(awake.depth * 1.4);
    // Lying on its chest, the breath has to lift the cat: a millimetre or two.
    expect(high - low).toBeGreaterThan(0.001);
    expect(high - low).toBeLessThan(0.003);
  });
});
