import { describe, expect, it } from "vitest";
import { classifyRelease, stickGait } from "./input";

/** The touch prototype's gestures are told apart by these two alone; the rest is wiring. */
describe("touch gestures", () => {
  it("tells a tap from a flick, a stroke and a drag", () => {
    expect(classifyRelease(3, -4, 0.12)).toBe("tap");
    expect(classifyRelease(6, -70, 0.18)).toBe("flick");
    // Slow, or mostly sideways, is the camera being looked round with.
    expect(classifyRelease(6, -70, 0.6)).toBe("none");
    expect(classifyRelease(80, -50, 0.18)).toBe("none");
    expect(classifyRelease(-8, 60, 0.4)).toBe("stroke");
    // A finger held still is not a tap: it was gathering for a leap.
    expect(classifyRelease(2, 2, 0.8)).toBe("none");
  });

  it("walks, trots, gallops past the ring, and creeps when the thumb was rested first", () => {
    expect(stickGait(0.05, false)).toBe("none");
    expect(stickGait(0.4, false)).toBe("walk");
    expect(stickGait(0.8, false)).toBe("trot");
    expect(stickGait(1.3, false)).toBe("run");
    expect(stickGait(1.3, true)).toBe("creep");
  });
});
