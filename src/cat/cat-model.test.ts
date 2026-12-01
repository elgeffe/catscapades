import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { MAX_CHONK } from "./anatomy";
import { Cat } from "./cat";
import { CatModel } from "./cat-model";
import { BoxEnvironment } from "./environment";

/**
 * A cat changed where it stands, in its coat or in its build, has to come
 * out as the cat that would have been built that way to begin with: there
 * is only one way of making a cat, and this is a second way into it.
 */

/** Coarse, so that a cat is grown in a fraction of a second: these are about which cat it is, not how fine. */
const CELL = 0.009;
const STEP = 1 / 60;

function sameArrays(got: ArrayLike<number>, want: ArrayLike<number>, what: string): void {
  expect(got.length, `${what}: length`).toBe(want.length);
  for (let index = 0; index < want.length; index += 1) {
    if (got[index] !== want[index]) throw new Error(`${what} differs at ${index}: ${got[index]} for ${want[index]}`);
  }
}

/** Everything of a model that is drawn: skin, fur, bindings, the colours of its lids and gums. */
function sameCat(got: CatModel, want: CatModel): void {
  const a = got.body;
  const b = want.body;
  expect(a.vertexCount).toBe(b.vertexCount);
  for (const name of ["positions", "normals", "indices", "colors", "fur", "skinIndex0", "skinWeight0", "skinIndex1", "skinWeight1"] as const) {
    sameArrays(a[name], b[name], name);
  }
  for (const mesh of [got.skinMesh, got.shellMesh]) {
    // What is drawn is what the body holds now, and not what it held before.
    expect(mesh.geometry.getAttribute("position").array).toBe(a.positions);
    expect(mesh.geometry.getAttribute("color").array).toBe(a.colors);
    expect(mesh.geometry.getAttribute("furData").array).toBe(a.fur);
    expect(mesh.geometry.getIndex()?.array).toBe(a.indices);
  }
  for (const jaw of ["upper", "lower"] as const) {
    sameArrays(got.teeth[jaw].geometry.getAttribute("color").array, want.teeth[jaw].geometry.getAttribute("color").array, `${jaw} gums`);
  }
  const lids = (model: CatModel): THREE.BufferAttribute[] => {
    const found: THREE.BufferAttribute[] = [];
    model.skeleton.bone("head").traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh !== model.teeth.upper && mesh.geometry.hasAttribute("color")) found.push(mesh.geometry.getAttribute("color") as THREE.BufferAttribute);
    });
    return found;
  };
  const gotLids = lids(got);
  const wantLids = lids(want);
  expect(gotLids.length).toBeGreaterThanOrEqual(4);
  expect(gotLids.length).toBe(wantLids.length);
  gotLids.forEach((lid, index) => sameArrays(lid.array, (wantLids[index] as THREE.BufferAttribute).array, `lid ${index}`));
}

describe("CatModel", () => {
  it("given another coat, is the cat that would have been built in that coat", () => {
    const model = new CatModel({ coat: "tabby", cell: CELL, shells: 4 });
    const before = Array.from(model.body.colors);
    const positions = Array.from(model.body.positions);
    model.setCoat("tuxedo");
    expect(model.coat.style.id).toBe("tuxedo");
    expect(Array.from(model.body.colors)).not.toEqual(before);
    // The same animal under it.
    sameArrays(model.body.positions, positions, "positions");
    sameCat(model, new CatModel({ coat: "tuxedo", cell: CELL, shells: 4 }));
    // And back again.
    model.setCoat("tabby");
    sameArrays(model.body.colors, before, "colours back in the first coat");
  });

  it("grown again fatter, is the cat that would have been built fat: flesh, coat and all", () => {
    const model = new CatModel({ build: { chonk: 0.1 }, coat: "calico", cell: CELL, shells: 4 });
    const lean = model.body.vertexCount;
    const bones = model.skeleton.restPositions.slice(0, model.skeleton.jointCount).map((rest) => rest.clone());
    model.regrow({ chonk: 0.95 });
    expect(model.anatomy.build.chonk).toBe(0.95);
    expect(model.body.vertexCount).not.toBe(lean);

    const fat = new CatModel({ build: { chonk: 0.95 }, coat: "calico", cell: CELL, shells: 4 });
    sameCat(model, fat);
    // Its bones are where they were, and its flesh hangs where a fat cat's does.
    bones.forEach((rest, index) => expect(model.skeleton.restPositions[index]?.distanceTo(rest)).toBe(0));
    model.skeleton.restPositions.forEach((rest, index) => expect(rest.distanceTo(fat.skeleton.restPositions[index] as THREE.Vector3), `rest of bone ${index}`).toBe(0));
    model.skeleton.skeleton.boneInverses.forEach((inverse, index) => {
      sameArrays(inverse.elements, (fat.skeleton.skeleton.boneInverses[index] as THREE.Matrix4).elements, `inverse of bone ${index}`);
    });
    const moved = model.skeleton.rest("s:bellyPouch").y - new CatModel({ build: { chonk: 0.1 }, cell: 0.02, shells: 0 }).skeleton.rest("s:bellyPouch").y;
    expect(moved).toBeLessThan(-0.005);
  });

  it("at the most chonk, is an absolute unit on the same bones: wider, deeper and lower slung", () => {
    const extent = (model: CatModel): { wide: number; low: number } => {
      const positions = model.body.positions;
      let wide = 0;
      let low = Infinity;
      for (let index = 0; index < positions.length; index += 3) {
        wide = Math.max(wide, Math.abs(positions[index] as number));
        // Only the trunk, between the legs, where the belly hangs.
        const z = positions[index + 2] as number;
        if (Math.abs(positions[index] as number) < 0.012 && z > -0.1 && z < 0.06) low = Math.min(low, positions[index + 1] as number);
      }
      return { wide, low };
    };
    const round = new CatModel({ build: { chonk: 1 }, cell: CELL, shells: 0 });
    const unit = new CatModel({ build: { chonk: MAX_CHONK }, cell: CELL, shells: 0 });
    const r = extent(round);
    const u = extent(unit);
    expect(u.wide).toBeGreaterThan(r.wide * 1.25);
    expect(u.low).toBeLessThan(r.low - 0.01);
    // Still clear of the floor it stands on.
    expect(u.low).toBeGreaterThan(0.05);
    // The hands that pick it up are told it is bigger round the ribs.
    expect(unit.anatomy.landmarks.ribs.half).toBeGreaterThan(round.anatomy.landmarks.ribs.half * 1.3);
    unit.skeleton.restPositions.slice(0, unit.skeleton.jointCount).forEach((rest, index) => expect(rest.distanceTo(round.skeleton.restPositions[index] as THREE.Vector3), `rest of bone ${index}`).toBe(0));
    // And no more than that, however much it is asked for.
    sameCat(new CatModel({ build: { chonk: MAX_CHONK + 3 }, cell: CELL, shells: 0 }), unit);
  });

  it("grown again at another density, is the same cat more finely made", () => {
    const model = new CatModel({ cell: 0.012, shells: 4 });
    const coarse = model.body.vertexCount;
    model.regrow({}, CELL);
    expect(model.cell).toBe(CELL);
    expect(model.body.vertexCount).toBeGreaterThan(coarse * 1.4);
    sameCat(model, new CatModel({ cell: CELL, shells: 4 }));
  });

  it("carries a cat that was already up and about through being regrown", () => {
    // Two cats do the same things. One was fat from the start; the other was grown fat on the way, standing where
    // it stood. From then on they are the same cat.
    const walk = (cat: Cat, seconds: number, speed: number): void => {
      for (let time = 0; time < seconds; time += STEP) {
        cat.locomotion.desiredVelocity.set(0, 0, speed);
        cat.update(STEP);
      }
    };
    const fatModel = new CatModel({ build: { chonk: 0.9 }, cell: 0.012, shells: 4 });
    const fat = new Cat(new BoxEnvironment(), { model: fatModel });
    const grownModel = new CatModel({ build: { chonk: 0.2 }, cell: 0.012, shells: 4 });
    const grown = new Cat(new BoxEnvironment(), { model: grownModel });
    walk(fat, 1.5, 3.2);
    walk(grown, 1.5, 3.2);
    const leanBack = grown.backLength;
    const offset = new THREE.Vector3();
    expect(grown.flesh.displacement("bellyPouch", offset).length()).toBeGreaterThan(0);

    // Stop them both dead, flesh and all, so that they start level.
    for (const cat of [fat, grown]) cat.flesh.reset();
    grownModel.regrow({ chonk: 0.9 });
    grown.regrown();
    fat.flesh.step(0);

    const place = (cat: Cat, name: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(cat.skeleton.bone(name).matrixWorld);
    const compare = (when: string): void => {
      for (const name of ["s:bellyPouch", "s:bellyMid", "s:rump.L", "m:gluteus.R", "m:bicepsFemoris.L", "m:triceps.R"]) {
        expect(place(grown, name).distanceTo(place(fat, name)), `${name} ${when}`).toBeLessThan(1e-9);
      }
      for (const along of [0, 0.3, 0.6, 1]) {
        expect(grown.backPoint(along, new THREE.Vector3()).distanceTo(fat.backPoint(along, new THREE.Vector3())), `back at ${along} ${when}`).toBeLessThan(1e-9);
      }
      expect(grown.backLength).toBeCloseTo(fat.backLength, 9);
    };
    // At once, before anything has moved: the flesh is already where it belongs on the pose as it stands.
    compare("at once");
    expect(grown.anatomy.build.chonk).toBe(0.9);
    expect(Math.abs(grown.backLength - leanBack)).toBeGreaterThan(1e-5);
    // And through braking hard, which is when a fat cat's belly is seen to be one.
    walk(fat, 0.5, 0);
    walk(grown, 0.5, 0);
    compare("after braking");
    let swung = 0;
    for (let time = 0; time < 1; time += STEP) {
      fat.locomotion.desiredVelocity.set(0, 0, 3.4);
      grown.locomotion.desiredVelocity.set(0, 0, 3.4);
      fat.update(STEP);
      grown.update(STEP);
      swung = Math.max(swung, grown.flesh.displacement("bellyPouch", offset).length());
    }
    compare("at a run");
    expect(swung).toBeGreaterThan(0.002);
  });
});
