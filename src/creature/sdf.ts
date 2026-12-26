/**
 * Signed-distance primitives for building bodies out of anatomy.
 *
 * A creature is described the way a sculptor blocks one out: a rib cage here,
 * a muscle belly there, a tapered limb between two joints. Each of those is a
 * primitive below; `surface-nets.ts` turns their smooth union into one
 * watertight skin. Because every primitive is owned by a bone or a muscle, the
 * same description later yields skin weights, fur grooming and the soft-tissue
 * bindings — the body is literally generated from its skeleton and muscles.
 *
 * Distances are approximate (first-order accurate near the surface), which is
 * all smooth blending and surface extraction need.
 */

import { smoothstep } from "../core/math";

export type V3 = readonly [number, number, number];

export interface SdfShape {
  /** Bounding sphere centre. */
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  /** Bounding sphere radius. */
  readonly radius: number;
  distance(x: number, y: number, z: number): number;
  /**
   * Preferred fur/groom flow at a point: the direction hair lies along this
   * mass. Limbs flow from the proximal to the distal joint.
   */
  flow(x: number, y: number, z: number, out: [number, number, number]): void;
}

function normalize(v: V3): [number, number, number] {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function cross(a: V3, b: V3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Rotation matrix columns for Euler angles (radians) applied about the world
 * X axis first, then Y, then Z (`THREE.Euler` order "ZYX").
 */
export function eulerBasis(rx: number, ry: number, rz: number): [V3, V3, V3] {
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  // R = Rz * Ry * Rx; its columns are the rotated local axes.
  const u: V3 = [cy * cz, cy * sz, -sy];
  const v: V3 = [sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy];
  const w: V3 = [cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy];
  return [u, v, w];
}

/** An oriented ellipsoid: rib cages, skulls, muscle bellies, fat pads. */
export class Ellipsoid implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;
  /** Local axes as unit vectors in rest space. */
  readonly u: V3;
  readonly v: V3;
  readonly w: V3;
  readonly radii: V3;
  private readonly ux: number; private readonly uy: number; private readonly uz: number;
  private readonly vx: number; private readonly vy: number; private readonly vz: number;
  private readonly wx: number; private readonly wy: number; private readonly wz: number;
  private readonly irx: number;
  private readonly iry: number;
  private readonly irz: number;
  private readonly minRadius: number;
  private readonly fx: number;
  private readonly fy: number;
  private readonly fz: number;

  /**
   * @param center  centre in rest space
   * @param radii   semi-axes along the local x, y, z axes
   * @param basis   local axes; defaults to the rest-space axes
   * @param flowDir groom direction; defaults to "towards the tail"
   */
  constructor(center: V3, radii: V3, basis?: readonly [V3, V3, V3], flowDir: V3 = [0, 0, -1]) {
    [this.cx, this.cy, this.cz] = center;
    const [u, v, w] = basis ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    this.u = u;
    this.v = v;
    this.w = w;
    this.radii = radii;
    [this.ux, this.uy, this.uz] = u;
    [this.vx, this.vy, this.vz] = v;
    [this.wx, this.wy, this.wz] = w;
    this.irx = 1 / radii[0];
    this.iry = 1 / radii[1];
    this.irz = 1 / radii[2];
    this.minRadius = Math.min(radii[0], radii[1], radii[2]);
    this.radius = Math.max(radii[0], radii[1], radii[2]);
    [this.fx, this.fy, this.fz] = normalize(flowDir);
  }

  /** Ellipsoid rotated by Euler angles about world X, then Y, then Z. */
  static euler(center: V3, radii: V3, euler: V3, flowDir?: V3): Ellipsoid {
    return new Ellipsoid(center, radii, eulerBasis(euler[0], euler[1], euler[2]), flowDir);
  }

  /**
   * A spindle between two points — the natural shape of a muscle belly.
   * `radii` are the `[side, front]` semi-axes; the long axis spans `a`..`b`
   * scaled by `lengthScale`. Fur flows from `a` towards `b`.
   */
  static along(a: V3, b: V3, radii: readonly [number, number], sideHint: V3 = [1, 0, 0], lengthScale = 1): Ellipsoid {
    const basis = spanBasis(a, b, sideHint);
    const half = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2;
    return new Ellipsoid(
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [radii[0], radii[1], Math.max(1e-4, half * lengthScale)],
      basis,
      basis[2],
    );
  }

  distance(x: number, y: number, z: number): number {
    const dx = x - this.cx;
    const dy = y - this.cy;
    const dz = z - this.cz;
    const px = (dx * this.ux + dy * this.uy + dz * this.uz) * this.irx;
    const py = (dx * this.vx + dy * this.vy + dz * this.vz) * this.iry;
    const pz = (dx * this.wx + dy * this.wy + dz * this.wz) * this.irz;
    const k0 = Math.sqrt(px * px + py * py + pz * pz);
    if (k0 < 1e-9) return -this.minRadius;
    const qx = px * this.irx;
    const qy = py * this.iry;
    const qz = pz * this.irz;
    const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return k0 * (k0 - 1) / k1;
  }

  flow(_x: number, _y: number, _z: number, out: [number, number, number]): void {
    out[0] = this.fx;
    out[1] = this.fy;
    out[2] = this.fz;
  }
}

/**
 * Right-handed frame for something spanning `a`..`b`: local z runs along the
 * span, local x follows `sideHint` as closely as it can, local y completes it.
 */
export function spanBasis(a: V3, b: V3, sideHint: V3 = [1, 0, 0]): [V3, V3, V3] {
  const d = normalize([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  let hint: V3 = sideHint;
  const along = hint[0] * d[0] + hint[1] * d[1] + hint[2] * d[2];
  if (Math.abs(along) > 0.95 * Math.hypot(hint[0], hint[1], hint[2])) hint = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
  const dot = hint[0] * d[0] + hint[1] * d[1] + hint[2] * d[2];
  const u = normalize([hint[0] - d[0] * dot, hint[1] - d[1] * dot, hint[2] - d[2] * dot]);
  const v = cross(d, u);
  return [u, v, d];
}

/**
 * A tapered capsule with an elliptical cross-section: limb segments, the
 * neck, tail vertebrae, the long back muscles.
 *
 * `ra`/`rb` are `[side, front]` semi-axes at each end, where "side" lies along
 * `sideHint` (default world X, the lateral axis) and "front" is perpendicular
 * to both it and the bone. A single number makes a round cross-section.
 */
export class Limb implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;
  private readonly ax: number; private readonly ay: number; private readonly az: number;
  private readonly dx: number; private readonly dy: number; private readonly dz: number;
  private readonly ux: number; private readonly uy: number; private readonly uz: number;
  private readonly vx: number; private readonly vy: number; private readonly vz: number;
  private readonly length: number;
  private readonly rau: number;
  private readonly rav: number;
  private readonly rbu: number;
  private readonly rbv: number;
  private readonly cap: number;

  constructor(
    a: V3,
    b: V3,
    ra: number | readonly [number, number],
    rb: number | readonly [number, number],
    sideHint: V3 = [1, 0, 0],
    capScale = 1,
  ) {
    [this.ax, this.ay, this.az] = a;
    this.length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1e-6;
    const [u, v, d] = spanBasis(a, b, sideHint);
    [this.dx, this.dy, this.dz] = d;
    [this.ux, this.uy, this.uz] = u;
    [this.vx, this.vy, this.vz] = v;
    const [rau, rav] = typeof ra === "number" ? [ra, ra] : ra;
    const [rbu, rbv] = typeof rb === "number" ? [rb, rb] : rb;
    this.rau = rau;
    this.rav = rav;
    this.rbu = rbu;
    this.rbv = rbv;
    this.cap = capScale;
    this.cx = (a[0] + b[0]) / 2;
    this.cy = (a[1] + b[1]) / 2;
    this.cz = (a[2] + b[2]) / 2;
    this.radius = this.length / 2 + Math.max(rau, rav, rbu, rbv) * Math.max(1, capScale);
  }

  distance(x: number, y: number, z: number): number {
    const qx = x - this.ax;
    const qy = y - this.ay;
    const qz = z - this.az;
    const t = (qx * this.dx + qy * this.dy + qz * this.dz) / this.length;
    const h = t < 0 ? 0 : t > 1 ? 1 : t;
    const ru = this.rau + (this.rbu - this.rau) * h;
    const rv = this.rav + (this.rbv - this.rav) * h;
    const rc = (ru < rv ? ru : rv) * this.cap;
    const pu = (qx * this.ux + qy * this.uy + qz * this.uz) / ru;
    const pv = (qx * this.vx + qy * this.vy + qz * this.vz) / rv;
    const pc = ((t - h) * this.length) / rc;
    const k0 = Math.sqrt(pu * pu + pv * pv + pc * pc);
    if (k0 < 1e-9) return -(ru < rv ? ru : rv);
    const qu = pu / ru;
    const qv = pv / rv;
    const qc = pc / rc;
    const k1 = Math.sqrt(qu * qu + qv * qv + qc * qc);
    return k0 * (k0 - 1) / k1;
  }

  flow(_x: number, _y: number, _z: number, out: [number, number, number]): void {
    out[0] = this.dx;
    out[1] = this.dy;
    out[2] = this.dz;
  }
}

export interface LoftStation {
  /** Centre of this cross-section. */
  readonly at: V3;
  /** `[side, front]` semi-axes of this cross-section. */
  readonly radii: readonly [number, number];
}

/**
 * A lofted tube through a series of elliptical cross-sections: the trunk and
 * the neck. Unlike a chain of `Limb`s there are no interior end caps, and
 * radii follow a Catmull-Rom curve through the stations, so the silhouette is
 * as smooth as a spline profile while still being an implicit surface that
 * limbs and muscles can blend into.
 */
export class Loft implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;
  private readonly px: Float64Array;
  private readonly py: Float64Array;
  private readonly pz: Float64Array;
  private readonly ru: Float64Array;
  private readonly rv: Float64Array;
  private readonly sideX: number;
  private readonly sideY: number;
  private readonly sideZ: number;
  private readonly cap: number;
  private readonly count: number;

  constructor(stations: readonly LoftStation[], sideHint: V3 = [1, 0, 0], capScale = 0.8) {
    if (stations.length < 2) throw new Error("A loft needs at least two stations.");
    const n = stations.length;
    this.count = n;
    this.px = new Float64Array(n);
    this.py = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.ru = new Float64Array(n);
    this.rv = new Float64Array(n);
    let minX = Infinity; let minY = Infinity; let minZ = Infinity;
    let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
    let maxRadius = 0;
    stations.forEach((station, index) => {
      this.px[index] = station.at[0];
      this.py[index] = station.at[1];
      this.pz[index] = station.at[2];
      this.ru[index] = station.radii[0];
      this.rv[index] = station.radii[1];
      minX = Math.min(minX, station.at[0]); maxX = Math.max(maxX, station.at[0]);
      minY = Math.min(minY, station.at[1]); maxY = Math.max(maxY, station.at[1]);
      minZ = Math.min(minZ, station.at[2]); maxZ = Math.max(maxZ, station.at[2]);
      maxRadius = Math.max(maxRadius, station.radii[0], station.radii[1]);
    });
    [this.sideX, this.sideY, this.sideZ] = normalize(sideHint);
    this.cap = capScale;
    this.cx = (minX + maxX) / 2;
    this.cy = (minY + maxY) / 2;
    this.cz = (minZ + maxZ) / 2;
    this.radius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2 + maxRadius * 1.15;
  }

  distance(x: number, y: number, z: number): number {
    const n = this.count;
    // Closest point on the centre polyline.
    let best = Infinity;
    let segment = 0;
    let param = 0;
    let rawParam = 0;
    for (let index = 0; index < n - 1; index += 1) {
      const ax = this.px[index] as number;
      const ay = this.py[index] as number;
      const az = this.pz[index] as number;
      const dx = (this.px[index + 1] as number) - ax;
      const dy = (this.py[index + 1] as number) - ay;
      const dz = (this.pz[index + 1] as number) - az;
      const raw = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz);
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const ex = x - (ax + dx * t);
      const ey = y - (ay + dy * t);
      const ez = z - (az + dz * t);
      const d2 = ex * ex + ey * ey + ez * ez;
      if (d2 < best) {
        best = d2;
        segment = index;
        param = t;
        rawParam = raw;
      }
    }
    const ax = this.px[segment] as number;
    const ay = this.py[segment] as number;
    const az = this.pz[segment] as number;
    let dx = (this.px[segment + 1] as number) - ax;
    let dy = (this.py[segment + 1] as number) - ay;
    let dz = (this.pz[segment + 1] as number) - az;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx /= length;
    dy /= length;
    dz /= length;
    // Local frame: side hint orthogonalised against the segment.
    const dot = this.sideX * dx + this.sideY * dy + this.sideZ * dz;
    let ux = this.sideX - dx * dot;
    let uy = this.sideY - dy * dot;
    let uz = this.sideZ - dz * dot;
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = dy * uz - dz * uy;
    const vy = dz * ux - dx * uz;
    const vz = dx * uy - dy * ux;

    const ru = catmullRom(this.ru, segment, param, n);
    const rv = catmullRom(this.rv, segment, param, n);
    const qx = x - (ax + dx * length * param);
    const qy = y - (ay + dy * length * param);
    const qz = z - (az + dz * length * param);
    const rc = (ru < rv ? ru : rv) * this.cap;
    // Only the two real ends are capped; interior joints are seamless.
    let overshoot = 0;
    if (segment === 0 && rawParam < 0) overshoot = rawParam * length;
    else if (segment === n - 2 && rawParam > 1) overshoot = (rawParam - 1) * length;
    const pu = (qx * ux + qy * uy + qz * uz) / ru;
    const pv = (qx * vx + qy * vy + qz * vz) / rv;
    const pc = overshoot / rc;
    const k0 = Math.sqrt(pu * pu + pv * pv + pc * pc);
    if (k0 < 1e-9) return -(ru < rv ? ru : rv);
    const qu = pu / ru;
    const qv = pv / rv;
    const qc = pc / rc;
    const k1 = Math.sqrt(qu * qu + qv * qv + qc * qc);
    return k0 * (k0 - 1) / k1;
  }

  flow(x: number, y: number, z: number, out: [number, number, number]): void {
    // Fur runs back along the tube, i.e. from the last station to the first.
    const n = this.count;
    let best = Infinity;
    let segment = 0;
    for (let index = 0; index < n - 1; index += 1) {
      const mx = ((this.px[index] as number) + (this.px[index + 1] as number)) / 2 - x;
      const my = ((this.py[index] as number) + (this.py[index + 1] as number)) / 2 - y;
      const mz = ((this.pz[index] as number) + (this.pz[index + 1] as number)) / 2 - z;
      const d2 = mx * mx + my * my + mz * mz;
      if (d2 < best) {
        best = d2;
        segment = index;
      }
    }
    const dx = (this.px[segment] as number) - (this.px[segment + 1] as number);
    const dy = (this.py[segment] as number) - (this.py[segment + 1] as number);
    const dz = (this.pz[segment] as number) - (this.pz[segment + 1] as number);
    const length = Math.hypot(dx, dy, dz) || 1;
    out[0] = dx / length;
    out[1] = dy / length;
    out[2] = dz / length;
  }
}

function catmullRom(values: Float64Array, segment: number, t: number, count: number): number {
  const p1 = values[segment] as number;
  const p2 = values[segment + 1] as number;
  const p0 = segment > 0 ? (values[segment - 1] as number) : p1 * 2 - p2;
  const p3 = segment + 2 < count ? (values[segment + 2] as number) : p2 * 2 - p1;
  const t2 = t * t;
  const t3 = t2 * t;
  const value = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
  // Never undershoot below a sliver of the smaller neighbour.
  const floor = Math.min(p1, p2) * 0.7;
  return value < floor ? floor : value;
}

/**
 * Wraps a shape so its fur radiates away from a point instead of following a
 * fixed direction — a face grooms outward from the nose, a paw from the wrist.
 */
export class RadialFlow implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;

  constructor(private readonly inner: SdfShape, private readonly origin: V3) {
    this.cx = inner.cx;
    this.cy = inner.cy;
    this.cz = inner.cz;
    this.radius = inner.radius;
  }

  distance(x: number, y: number, z: number): number {
    return this.inner.distance(x, y, z);
  }

  flow(x: number, y: number, z: number, out: [number, number, number]): void {
    const dx = x - this.origin[0];
    const dy = y - this.origin[1];
    const dz = z - this.origin[2];
    const length = Math.hypot(dx, dy, dz) || 1;
    out[0] = dx / length;
    out[1] = dy / length;
    out[2] = dz / length;
  }
}

/**
 * The part of a shape in front of a plane: a bar that stops short, a mass
 * sliced flat where it meets another.
 */
export class Cut implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;
  private readonly nx: number;
  private readonly ny: number;
  private readonly nz: number;
  private readonly offset: number;

  /** Keeps what lies on the side of `point` that `normal` points to. */
  constructor(private readonly inner: SdfShape, point: V3, normal: V3) {
    this.cx = inner.cx;
    this.cy = inner.cy;
    this.cz = inner.cz;
    this.radius = inner.radius;
    [this.nx, this.ny, this.nz] = normalize(normal);
    this.offset = point[0] * this.nx + point[1] * this.ny + point[2] * this.nz;
  }

  distance(x: number, y: number, z: number): number {
    const shape = this.inner.distance(x, y, z);
    const behind = this.offset - (x * this.nx + y * this.ny + z * this.nz);
    return shape > behind ? shape : behind;
  }

  flow(x: number, y: number, z: number, out: [number, number, number]): void {
    this.inner.flow(x, y, z, out);
  }
}

/** Two shapes run together into one, with a fillet where they meet. */
export class Fused implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;

  /** @param k how far from the join the fillet reaches, in metres */
  constructor(private readonly a: SdfShape, private readonly b: SdfShape, private readonly k: number) {
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const dz = b.cz - a.cz;
    const apart = Math.hypot(dx, dy, dz);
    if (apart + b.radius <= a.radius || apart < 1e-9) {
      [this.cx, this.cy, this.cz, this.radius] = [a.cx, a.cy, a.cz, Math.max(a.radius, b.radius)];
    } else if (apart + a.radius <= b.radius) {
      [this.cx, this.cy, this.cz, this.radius] = [b.cx, b.cy, b.cz, b.radius];
    } else {
      // The smallest sphere round both.
      this.radius = (apart + a.radius + b.radius) / 2;
      const t = (this.radius - a.radius) / apart;
      this.cx = a.cx + dx * t;
      this.cy = a.cy + dy * t;
      this.cz = a.cz + dz * t;
    }
  }

  distance(x: number, y: number, z: number): number {
    return smoothMin(this.a.distance(x, y, z), this.b.distance(x, y, z), this.k);
  }

  flow(x: number, y: number, z: number, out: [number, number, number]): void {
    if (this.a.distance(x, y, z) <= this.b.distance(x, y, z)) this.a.flow(x, y, z, out);
    else this.b.flow(x, y, z, out);
  }
}

/**
 * A shape that something has since moved or bent: a jaw let fall open, a lip
 * dragged part of the way with it. `home` takes a point of space back to where
 * it lay before the move, and the shape is asked there. A bend shears the
 * distances a little, which the surface drawn from them does not mind.
 */
export class Moved implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;
  private readonly at: [number, number, number] = [0, 0, 0];

  /** `centre` and `radius` must take in the shape wherever the move has put it. */
  constructor(
    private readonly inner: SdfShape,
    private readonly home: (x: number, y: number, z: number, out: [number, number, number]) => void,
    centre: V3,
    radius: number,
  ) {
    [this.cx, this.cy, this.cz] = centre;
    this.radius = radius;
  }

  distance(x: number, y: number, z: number): number {
    const at = this.at;
    this.home(x, y, z, at);
    return this.inner.distance(at[0], at[1], at[2]);
  }

  flow(x: number, y: number, z: number, out: [number, number, number]): void {
    const at = this.at;
    this.home(x, y, z, at);
    this.inner.flow(at[0], at[1], at[2], out);
  }
}

/**
 * The flesh to take off round the rim of a hollow carved into a body.
 *
 * Where the hollow comes out through the skin, its wall and the skin meet in
 * an edge. If they meet at a shallow angle, the flesh between them thins away
 * finer than any skin can be drawn. If they meet squarely, the edge is sharper
 * than the skin can follow. Either way what is drawn of it is ragged. Real
 * flesh has no such edges: a lip is as thick at its rim as a lip is, and
 * blunt. This shape is the flesh where wall and skin together are nearer than
 * `thickness`, along with everything that was never flesh. Carve it away as
 * well, and a thin wedge stops at an edge of that thickness, and a square
 * corner is bevelled about that wide.
 *
 * It looks at the wall of the hollow and at the nearest skin as two flat
 * faces. That is true enough over the width of a lip.
 */
export class Feather implements SdfShape {
  // How wall and skin face each other (see `distance`) where the skin runs
  // beside the wall closely enough to make an edge with it, and where it lies
  // behind the wall and makes none.
  private static readonly BESIDE = 0.6;
  private static readonly BEHIND = 0.9;

  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;

  /**
   * @param body    the body as it was before the hollow was carved. Only the
   *                flesh within three thicknesses of the hollow is looked at,
   *                so parts that come nowhere near it can be left out.
   * @param hollow  the shape carved out of it
   * @param centre  with `radius`, a sphere that takes in the hollow and three
   *                thicknesses round it
   */
  constructor(
    private readonly body: readonly SdfOp[],
    private readonly hollow: SdfShape,
    private readonly thickness: number,
    centre: V3,
    radius: number,
  ) {
    [this.cx, this.cy, this.cz] = centre;
    this.radius = radius;
  }

  /**
   * Above zero in flesh that is kept, by how far it is from the cut or from
   * the nearer of wall and skin; below zero in what goes and in what was
   * never flesh.
   */
  distance(x: number, y: number, z: number): number {
    const body = this.body;
    const hollow = this.hollow;
    const thickness = this.thickness;
    const wall = hollow.distance(x, y, z);
    // Nowhere near the hollow, so nowhere near its rim. Most points asked
    // about are these, and they need not be looked up in the body.
    if (wall >= 3 * thickness || wall <= -thickness) return wall;
    const skin = -evaluateOps(body, x, y, z);
    const nearer = wall < skin ? wall : skin;
    // Nowhere near an edge.
    if (wall + skin >= 2 * thickness || skin <= -thickness) return nearer;
    // Which way the wall faces, and which way is in from the skin.
    const e = 0.0003;
    let wx = hollow.distance(x + e, y, z) - hollow.distance(x - e, y, z);
    let wy = hollow.distance(x, y + e, z) - hollow.distance(x, y - e, z);
    let wz = hollow.distance(x, y, z + e) - hollow.distance(x, y, z - e);
    const wl = Math.hypot(wx, wy, wz) || 1;
    wx /= wl;
    wy /= wl;
    wz /= wl;
    let sx = evaluateOps(body, x - e, y, z) - evaluateOps(body, x + e, y, z);
    let sy = evaluateOps(body, x, y - e, z) - evaluateOps(body, x, y + e, z);
    let sz = evaluateOps(body, x, y, z - e) - evaluateOps(body, x, y, z + e);
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl;
    sy /= sl;
    sz /= sl;
    // -1 where wall and skin look straight at each other, as the two sides of
    // a thin sheet do; 0 where they meet squarely; 1 where they look the same
    // way. That last is skin the hollow itself took away: the hollow is cut in
    // from somewhere, and the skin it came in through lies just behind its
    // wall. Flesh is not thin for being near that.
    const facing = wx * sx + wy * sy + wz * sz;
    // The flesh goes where wall and skin together are nearer than this.
    const least = thickness * smoothstep(Feather.BEHIND, Feather.BESIDE, facing);
    // Going straight away from the edge, wall and skin together draw off at
    // this rate, so this is how far the point is past the cut.
    const spread = Math.sqrt(Math.max(0, 2 + 2 * facing));
    const past = (wall + skin - least) / Math.max(spread, 0.25);
    return past < nearer ? past : nearer;
  }

  flow(_x: number, _y: number, _z: number, out: [number, number, number]): void {
    out[0] = 0;
    out[1] = 0;
    out[2] = -1;
  }
}

/** One step of the body's construction: add or carve a shape with a blend radius. */
/**
 * A shape with its surface let in and out a little by a rule: folds in cloth,
 * locks of hair. `ripple` says how far out the surface is moved at a point,
 * metres, and never by more than `most`.
 */
export class Rippled implements SdfShape {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly radius: number;

  constructor(private readonly inner: SdfShape, most: number, private readonly ripple: (x: number, y: number, z: number) => number) {
    this.cx = inner.cx;
    this.cy = inner.cy;
    this.cz = inner.cz;
    this.radius = inner.radius + most;
  }

  distance(x: number, y: number, z: number): number {
    return this.inner.distance(x, y, z) - this.ripple(x, y, z);
  }

  flow(x: number, y: number, z: number, out: [number, number, number]): void {
    this.inner.flow(x, y, z, out);
  }
}

export interface SdfOp {
  readonly shape: SdfShape;
  readonly subtract: boolean;
  /** Blend radius in metres; 0 is a hard boolean. */
  readonly k: number;
}

/** Quadratic polynomial smooth minimum. */
export function smoothMin(a: number, b: number, k: number): number {
  if (k <= 0) return a < b ? a : b;
  const diff = a - b;
  const h = k - (diff < 0 ? -diff : diff);
  if (h <= 0) return a < b ? a : b;
  return (a < b ? a : b) - (h * h) / (4 * k);
}

/** Smooth subtraction: carve `b` out of `a`. */
export function smoothSubtract(a: number, b: number, k: number): number {
  const nb = -b;
  if (k <= 0) return a > nb ? a : nb;
  const diff = a - nb;
  const h = k - (diff < 0 ? -diff : diff);
  if (h <= 0) return a > nb ? a : nb;
  return (a > nb ? a : nb) + (h * h) / (4 * k);
}

/** Evaluates a full construction sequence at a point. */
export function evaluateOps(ops: readonly SdfOp[], x: number, y: number, z: number): number {
  let d = 1e3;
  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index] as SdfOp;
    const di = op.shape.distance(x, y, z);
    d = op.subtract ? smoothSubtract(d, di, op.k) : smoothMin(d, di, op.k);
  }
  return d;
}
