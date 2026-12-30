/**
 * A cat's pupils: slits in the sun, almonds indoors, and round in the dark or
 * when something has got into it.
 */
import { describe, expect, it } from "vitest";
import { Cat } from "./cat";
import { BoxEnvironment } from "./environment";

const STEP = 1 / 60;

function after(cat: Cat, seconds: number, each?: () => void): number {
  for (let time = 0; time < seconds; time += STEP) {
    each?.();
    cat.update(STEP);
  }
  return cat.pupils;
}

describe("the pupils", () => {
  it("are slits in the sun, almonds indoors and wide in the dark", () => {
    const at = (light: number): number => {
      const cat = new Cat(new BoxEnvironment());
      cat.light = light;
      return after(cat, 4);
    };
    const sun = at(1);
    const indoors = at(0.42);
    const night = at(0.06);
    expect(sun).toBeLessThan(0.25);
    expect(indoors).toBeGreaterThan(sun + 0.1);
    expect(indoors).toBeLessThan(0.65);
    expect(night).toBeGreaterThan(0.65);
  });

  it("go right out when it is hunting or has had a fright, whatever the light, and come back", () => {
    const hunting = new Cat(new BoxEnvironment());
    hunting.light = 1;
    expect(after(hunting, 2, () => { hunting.mood.hunting = 1; })).toBeGreaterThan(0.9);
    hunting.mood.hunting = 0;
    expect(after(hunting, 4)).toBeLessThan(0.3);

    const frightened = new Cat(new BoxEnvironment());
    frightened.light = 1;
    after(frightened, 1);
    frightened.thrill = 1;
    expect(after(frightened, 0.6)).toBeGreaterThan(0.85);
    expect(after(frightened, 9)).toBeLessThan(0.3);
  });

  it("go right out now and then for no reason at all", () => {
    const cat = new Cat(new BoxEnvironment());
    cat.light = 1;
    let wide = 0;
    let looked = 0;
    after(cat, 90, () => {
      looked += 1;
      if (cat.pupils > 0.85) wide += 1;
    });
    expect(wide).toBeGreaterThan(60);
    expect(wide / looked).toBeLessThan(0.4);
  });
});
