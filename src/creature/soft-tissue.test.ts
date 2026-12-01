import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Cat } from "../cat/cat";
import { BoxEnvironment } from "../cat/environment";

const STEP = 1 / 60;

describe("SoftTissue", () => {
  it("leaves the flesh on the bones while the cat stands still", () => {
    const cat = new Cat(new BoxEnvironment());
    for (let index = 0; index < 120; index += 1) cat.update(STEP);
    const offset = new THREE.Vector3();
    for (const name of ["bellyPouch", "rump.L", "cheek.R", "bicepsFemoris.L", "triceps.R"]) {
      expect(cat.flesh.displacement(name, offset).length(), name).toBeLessThan(0.0005);
    }
  });

  it("swings the belly and rump when the cat brakes hard, then settles", () => {
    const cat = new Cat(new BoxEnvironment());
    const offset = new THREE.Vector3();
    let peakBelly = 0;
    let peakRump = 0;
    let peakThigh = 0;
    for (let time = 0; time < 4; time += STEP) {
      cat.locomotion.desiredVelocity.set(0, 0, time < 2 ? 3.6 : 0);
      cat.update(STEP);
      if (time > 1) {
        peakBelly = Math.max(peakBelly, cat.flesh.displacement("bellyPouch", offset).length());
        peakRump = Math.max(peakRump, cat.flesh.displacement("rump.L", offset).length());
        peakThigh = Math.max(peakThigh, cat.flesh.displacement("bicepsFemoris.L", offset).length());
      }
    }
    // Loose tissue moves by millimetres to a centimetre or two, never more than its slack.
    expect(peakBelly).toBeGreaterThan(0.004);
    expect(peakBelly).toBeLessThan(0.03);
    expect(peakRump).toBeGreaterThan(0.002);
    expect(peakThigh).toBeGreaterThan(0.001);
    for (let index = 0; index < 150; index += 1) cat.update(STEP);
    expect(cat.flesh.displacement("bellyPouch", offset).length()).toBeLessThan(0.001);
  });

  it("rides out on a bone that swells, and swells with it", () => {
    // Two cats alike but for the breath they hold: the body wall is wider and deeper on one.
    const [empty, full] = [0, 1].map((breath) => {
      const cat = new Cat(new BoxEnvironment());
      cat.breathOverride = breath;
      for (let index = 0; index < 120; index += 1) cat.update(STEP);
      return cat;
    }) as [Cat, Cat];
    const { anatomy } = empty;
    const mass = anatomy.softMasses.find((entry) => entry.name === "bellyMid");
    const host = anatomy.landmarks.bodyWall.find((entry) => entry.bone === mass?.hostBone);
    if (!mass || !host) throw new Error("the belly is expected to hang from the body wall");
    const [wide, deep] = host.swell;
    const below = mass.restCentre[1] - empty.skeleton.rest(mass.hostBone).y;
    expect(below).toBeLessThan(-0.05);

    const at = (cat: Cat, name: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(cat.skeleton.bone(name).matrixWorld);
    const offset = new THREE.Vector3();
    // The belly hangs from its host just as far again as the host has grown downwards...
    expect(at(full, "s:bellyMid").y - at(empty, "s:bellyMid").y).toBeCloseTo(below * deep, 5);
    // ...it has been carried there, not left behind to catch up...
    expect(full.flesh.displacement("bellyMid", offset).length()).toBeLessThan(0.0002);
    // ...and it is itself as much wider and deeper as the wall it is part of.
    const elements = full.skeleton.bone("s:bellyMid").matrixWorld.elements;
    expect(Math.hypot(elements[0] as number, elements[1] as number, elements[2] as number)).toBeCloseTo(1 + wide, 4);
    expect(Math.hypot(elements[4] as number, elements[5] as number, elements[6] as number)).toBeCloseTo(1 + deep, 4);
    expect(Math.hypot(elements[8] as number, elements[9] as number, elements[10] as number)).toBeCloseTo(1, 4);

    // A muscle from the wall to a leg has one end carried out and the other left alone.
    const moved = at(full, "m:latissimus.L").distanceTo(at(empty, "m:latissimus.L"));
    expect(moved).toBeGreaterThan(0.0002);
    expect(moved).toBeLessThan(0.004);
    // One with neither end on the wall does not know the cat is breathing.
    expect(at(full, "m:triceps.L").distanceTo(at(empty, "m:triceps.L"))).toBe(0);
  });

  it("stays finite and bounded through a violent teleport-free shake", () => {
    const cat = new Cat(new BoxEnvironment());
    const offset = new THREE.Vector3();
    for (let time = 0; time < 3; time += STEP) {
      const angle = Math.sin(time * 23) * 2.5;
      cat.locomotion.desiredVelocity.set(Math.sin(angle) * 3, 0, Math.cos(angle) * 3);
      cat.update(time % 0.5 < STEP ? 0.05 : STEP);
      for (const name of ["bellyPouch", "rump.R", "gluteus.L"]) {
        const length = cat.flesh.displacement(name, offset).length();
        expect(Number.isFinite(length)).toBe(true);
        expect(length).toBeLessThan(0.04);
      }
    }
  });
});
