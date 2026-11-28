import { describe, expect, it } from "vitest";
import { Cut, Ellipsoid, evaluateOps, Feather, Fused, Moved, type SdfOp, type V3 } from "./sdf";

/**
 * The shapes that are made out of other shapes: cut, run together, moved, and
 * trimmed where a hollow leaves them too thin.
 */

const ball = (centre: V3, radius: number): Ellipsoid => new Ellipsoid(centre, [radius, radius, radius]);

/**
 * A ball so big that near the origin its skin is as good as flat. The skin
 * passes `offset` out from the origin along `facing`, and the ball lies behind it.
 */
function wall(facing: V3, offset = 0): Ellipsoid {
  const size = 5;
  const length = Math.hypot(facing[0], facing[1], facing[2]);
  const reach = (offset - size) / length;
  return ball([facing[0] * reach, facing[1] * reach, facing[2] * reach], size);
}

describe("Cut", () => {
  it("keeps the side of the plane its normal points to", () => {
    const half = new Cut(ball([0, 0, 0], 0.05), [0, 0, 0], [0, 0, 1]);
    expect(half.distance(0, 0, 0.02)).toBeLessThan(0);
    expect(half.distance(0, 0, -0.02)).toBeCloseTo(0.02, 6);
    // Off to the side it is still the ball's own skin that is nearest.
    expect(half.distance(0.07, 0, 0.02)).toBeCloseTo(Math.hypot(0.07, 0.02) - 0.05, 6);
  });
});

describe("Fused", () => {
  const a = ball([-0.03, 0, 0], 0.04);
  const b = ball([0.03, 0, 0], 0.04);
  const fused = new Fused(a, b, 0.01);

  it("is each shape where the other is far off", () => {
    expect(fused.distance(-0.09, 0, 0)).toBeCloseTo(a.distance(-0.09, 0, 0), 6);
    expect(fused.distance(0.09, 0, 0)).toBeCloseTo(b.distance(0.09, 0, 0), 6);
  });

  it("fills the crease between them", () => {
    // On the ring where the two skins cross, either alone says "on the skin".
    const ring = Math.sqrt(0.04 * 0.04 - 0.03 * 0.03);
    expect(a.distance(0, ring, 0)).toBeCloseTo(0, 6);
    expect(fused.distance(0, ring, 0)).toBeLessThan(-0.002);
  });

  it("is bounded by a sphere round both", () => {
    for (const shape of [a, b]) {
      const off = Math.hypot(shape.cx - fused.cx, shape.cy - fused.cy, shape.cz - fused.cz);
      expect(off + shape.radius).toBeLessThanOrEqual(fused.radius + 1e-9);
    }
  });
});

describe("Moved", () => {
  it("asks the shape where the point was before the move", () => {
    const inner = ball([0, 0, 0], 0.03);
    const moved = new Moved(inner, (x, y, z, out) => {
      out[0] = x;
      out[1] = y - 0.1;
      out[2] = z;
    }, [0, 0.1, 0], 0.03);
    expect(moved.distance(0, 0.1, 0)).toBeCloseTo(-0.03, 6);
    expect(moved.distance(0, 0.14, 0)).toBeCloseTo(0.01, 6);
    expect(moved.distance(0, 0, 0)).toBeCloseTo(0.07, 6);
  });
});

describe("Feather", () => {
  const THICKNESS = 0.004;
  // Flesh is everything below the plane y = 0.
  const flesh: SdfOp[] = [{ shape: wall([0, 1, 0]), subtract: false, k: 0 }];

  /** The flesh with a hollow carved out of it, and with the hollow's rim trimmed as well. */
  function carve(hollow: Ellipsoid): { carved: SdfOp[]; trimmed: SdfOp[]; feather: Feather } {
    const feather = new Feather(flesh, hollow, THICKNESS, [0, 0, 0], 0.05);
    const carved: SdfOp[] = [...flesh, { shape: hollow, subtract: true, k: 0 }];
    return { carved, trimmed: [...carved, { shape: feather, subtract: true, k: 0 }], feather };
  }

  /** How far along a ray from the origin the flesh begins. */
  function begins(ops: readonly SdfOp[], direction: V3): number {
    let gone = 0;
    let kept = 0.03;
    expect(evaluateOps(ops, direction[0] * kept, direction[1] * kept, direction[2] * kept)).toBeLessThan(0);
    for (let pass = 0; pass < 40; pass += 1) {
      const middle = (gone + kept) / 2;
      if (evaluateOps(ops, direction[0] * middle, direction[1] * middle, direction[2] * middle) < 0) kept = middle;
      else gone = middle;
    }
    return kept;
  }

  it("cuts a thin wedge back to where it is as thick as it should be", () => {
    // The hollow's wall leans thirty degrees from the skin, so the flesh
    // between them comes to a feather edge along the z axis.
    const lean = Math.PI / 6;
    const { carved, trimmed } = carve(wall([Math.sin(lean), Math.cos(lean), 0]));
    const middle: V3 = [Math.cos(lean / 2), -Math.sin(lean / 2), 0];
    // Untrimmed, there is flesh right up to the edge.
    expect(begins(carved, middle)).toBeLessThan(0.0001);
    // Trimmed, it begins where wall and skin are a thickness apart.
    const along = begins(trimmed, middle);
    expect(2 * along * Math.sin(lean / 2)).toBeCloseTo(THICKNESS, 4);
  });

  it("bevels a square corner about as wide as the thickness", () => {
    const { trimmed } = carve(wall([1, 0, 0]));
    const along = begins(trimmed, [Math.SQRT1_2, -Math.SQRT1_2, 0]);
    // Wall and skin are each `along / sqrt 2` away there.
    expect(along * Math.SQRT2).toBeCloseTo(THICKNESS, 4);
  });

  it("leaves flesh alone where the only skin near it is skin the hollow took away", () => {
    // The hollow comes down through the skin and stops two millimetres under
    // it. The flesh below is near that skin, but the skin is gone.
    const { carved, trimmed, feather } = carve(wall([0, -1, 0], 0.002));
    for (const depth of [0.0021, 0.0025, 0.003, 0.004]) {
      expect(feather.distance(0, -depth, 0)).toBeGreaterThan(0);
      expect(evaluateOps(trimmed, 0, -depth, 0)).toBeCloseTo(evaluateOps(carved, 0, -depth, 0), 9);
    }
  });

  it("takes nothing far from the hollow, whatever flesh is or is not there", () => {
    const { feather } = carve(wall([1, 0, 0]));
    // Deep in the flesh, at its skin, and in the open air beyond it.
    for (const y of [-0.02, 0, 0.02]) expect(feather.distance(0.04, y, 0)).toBeGreaterThan(0);
  });
});
