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
