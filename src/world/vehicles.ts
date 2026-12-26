import * as THREE from "three";
import type { Builder } from "./builder";
import { sign } from "./signs";

/**
 * Cars and vans.
 *
 * What a cat climbs on is a couple of boxes: a bonnet and boot at one
 * height, a roof at another, and nothing to get stuck under. The bodywork
 * is drawn over those: skinned across a row of ribs from one bumper to the
 * other, which is how it comes to be round at the corners and to have
 * arches over its wheels.
 */

const BLACK = 0x17181a;
const CHROME = 0xc4c9ce;
const GLASS = 0x10151a;

/** Skins a row of ribs, each the same number of points from the bottom of one side over the top to the bottom of the other. */
function skin(ribs: readonly (readonly THREE.Vector3[])[], ends = true): THREE.BufferGeometry {
  const across = (ribs[0] as readonly THREE.Vector3[]).length;
  const points: number[] = [];
  const faces: number[] = [];
  for (const rib of ribs) for (const point of rib) points.push(point.x, point.y, point.z);
  for (let rib = 0; rib + 1 < ribs.length; rib += 1) {
    for (let side = 0; side + 1 < across; side += 1) {
      const a = rib * across + side;
      faces.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
    }
  }
  if (ends) {
    for (const [rib, flip] of [[0, true], [ribs.length - 1, false]] as const) {
      const first = points.length / 3;
      for (const point of ribs[rib] as readonly THREE.Vector3[]) points.push(point.x, point.y, point.z);
      for (let side = 0; side < Math.floor(across / 2); side += 1) {
        const a = first + side;
        const c = first + across - 1 - side;
        if (c - 1 <= a) break;
        if (flip) faces.push(a, a + 1, c, a + 1, c - 1, c);
        else faces.push(a, c, a + 1, a + 1, c, c - 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

/** A wheel at a hub, `radius` big, facing out along `side` of the x axis. */
function wheel(b: Builder, x: number, y: number, z: number, radius: number, wide: number, side: 1 | -1, axis: "x" | "z", plain = false): void {
  const face = new THREE.Matrix4();
  // Turned on a lathe about y, and then laid on its side with its face outwards.
  if (axis === "x") face.makeRotationZ((-side * Math.PI) / 2);
  else face.makeRotationX((side * Math.PI) / 2);
  face.setPosition(x, y, z);
  const tyre = [[0.66, -0.5], [0.94, -0.5], [1, -0.34], [1, 0.34], [0.94, 0.5], [0.7, 0.5], [0.66, 0.42]] as const;
  b.shape("matte", BLACK, new THREE.LatheGeometry(tyre.map(([r, h]) => new THREE.Vector2(r * radius, h * wide)), 28), face.clone());
  const hub = [[0, 0.3], [0.14, 0.3], [0.2, 0.22], [0.5, 0.14], [0.6, 0.34], [0.68, 0.42]] as const;
  b.shape("metal", plain ? 0x8a8f94 : CHROME, new THREE.LatheGeometry([...hub].reverse().map(([r, h]) => new THREE.Vector2(r * radius, h * wide)), 24), face.clone(), false);
  for (let hole = 0; hole < 5; hole += 1) {
    const angle = (hole / 5) * Math.PI * 2;
    const dark = new THREE.CylinderGeometry(radius * 0.1, radius * 0.1, 0.004, 10);
    dark.scale(1, 1, plain ? 1 : 1.7);
    dark.rotateY(angle);
    b.shape("matte", 0x1f2123, dark, face.clone().multiply(new THREE.Matrix4().makeTranslation(Math.sin(angle) * radius * 0.38, wide * 0.19 + 0.004, Math.cos(angle) * radius * 0.38)), false);
  }
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * Math.min(1, Math.max(0, t));
const ease = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * A parked car, nose towards +z: a bonnet and a boot to get up on, and a
 * roof above them. Solid all the way to the road, so that there is no
 * getting stuck underneath it.
 */
export function car(b: Builder, x: number, z: number, yaw: number, tint = 0x4f7b83, plate = "CAT 5"): void {
  const width = 1.7;
  const length = 4.0;
  b.at(x, 0, z, yaw);
  b.solid([0, 0.425, 0], [width, 0.85, length]);
  b.solid([0, 1.135, -0.15], [width - 0.16, 0.57, 1.95]);
  if (!b.visual) return;
  const nothing = new THREE.Matrix4();
  const half = length / 2;
  const axles = [1.27, -1.27] as const;
  const arch = 0.37;
  // The body, from the back bumper to the front.
  const ribs: THREE.Vector3[][] = [];
  const stations: number[] = [];
  for (let step = 0; step <= 64; step += 1) stations.push(-half + (length * step) / 64);
  for (const at of stations) {
    const end = Math.max(0, (Math.abs(at) - (half - 0.42)) / 0.42);
    const round = Math.sqrt(Math.max(0, 1 - end * end));
    const wide = (width / 2) * (0.8 + 0.2 * Math.max(0.05, round));
    const belt = 0.86 - 0.13 * ease(end) - (at > 0.9 ? 0.03 * ease((at - 0.9) / 1.0) : 0);
    let foot = 0.2 + 0.05 * ease(end);
    for (const axle of axles) {
      const off = Math.abs(at - axle);
      if (off < arch) foot = Math.max(foot, 0.31 + Math.sqrt(arch * arch - off * off));
    }
    foot = Math.min(foot, belt - 0.12);
    const edge = [
      [0.9, foot], [0.985, foot + 0.012], [1, mix(foot, belt, 0.32)], [1, mix(foot, belt, 0.55)], [0.985, belt - 0.085], [0.955, belt - 0.03], [0.9, belt - 0.004], [0.62, belt + 0.012], [0.3, belt + 0.02],
    ] as const;
    const rib = edge.map(([k, y]) => new THREE.Vector3(-k * wide, y, at));
    ribs.push([...rib, new THREE.Vector3(0, belt + 0.022, at), ...edge.map(([k, y]) => new THREE.Vector3(k * wide, y, at)).reverse()]);
  }
  b.shape("paint", tint, skin(ribs), nothing.clone());
  // Underneath: dark, and in to where the arches are.
  b.box("matte", BLACK, [0, 0.42, 0], [width - 0.36, 0.42, length - 0.5], { collide: false });
  // The glasshouse: raked at the front and the back, and leaning in at the sides.
  const cabin = (from: number, to: number, grow: number): THREE.BufferGeometry => {
    const frames: THREE.Vector3[][] = [];
    for (let step = 0; step <= 12; step += 1) {
      const t = step / 12;
      const y = mix(from, to, t);
      const up = (y - 0.84) / 0.55;
      const wide = mix(0.775, 0.665, up) + grow;
      const front = mix(1.02, 0.4, up ** 1.1) + grow;
      const back = mix(-1.32, -0.92, up ** 1.3) - grow;
      const ring: THREE.Vector3[] = [];
      for (let side = 0; side <= 40; side += 1) {
        const angle = (side / 40) * Math.PI * 2;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const k = 1 / (Math.abs(c) ** 7 + Math.abs(s) ** 7) ** (1 / 7);
        ring.push(new THREE.Vector3(c * k * wide, y, (front + back) / 2 + (s * k * (front - back)) / 2));
      }
      frames.push(ring);
    }
    return skin(frames.reverse(), false);
  };
  b.shape("ceramic", GLASS, cabin(0.84, 1.37, 0), nothing.clone());
  // The roof, and the pillars that hold it up.
  const roof: THREE.Vector3[][] = [];
  for (const [y, k] of [[1.34, 1.0], [1.375, 1.012], [1.4, 0.985], [1.415, 0.93], [1.422, 0.7], [1.424, 0.02]] as const) {
    const ring: THREE.Vector3[] = [];
    for (let side = 0; side <= 40; side += 1) {
      const angle = (side / 40) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const r = 1 / (Math.abs(c) ** 6 + Math.abs(s) ** 6) ** (1 / 6);
      ring.push(new THREE.Vector3(c * r * 0.69 * k, y, -0.25 + s * r * 0.71 * k));
    }
    roof.push(ring);
  }
  b.shape("paint", tint, skin(roof.reverse(), false), nothing.clone());
  const bar = (a: readonly [number, number, number], c: readonly [number, number, number], thick: number, colour = tint, kind: "paint" | "plastic" = "paint"): void => {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...c);
    const long = from.distanceTo(to);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    b.shape(kind, colour, new THREE.CylinderGeometry(thick, thick, long, 8), new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)));
  };
  for (const side of [-1, 1] as const) {
    bar([side * 0.74, 0.86, 0.98], [side * 0.645, 1.37, 0.4], 0.03);
    bar([side * 0.735, 0.86, -1.28], [side * 0.64, 1.37, -0.92], 0.04);
    bar([side * 0.777, 0.86, -0.2], [side * 0.672, 1.38, -0.22], 0.022, BLACK, "plastic");
    // The shut lines of the doors, their handles, a mirror, and a strip along the side.
    for (const at of [0.86, -0.2, -1.02]) b.box("matte", BLACK, [side * (width / 2 - 0.004), 0.58, at], [0.012, 0.46, 0.008], { collide: false, shadow: false });
    b.box("matte", BLACK, [side * (width / 2 - 0.004), 0.355, -0.08], [0.012, 0.008, 1.88], { collide: false, shadow: false });
    for (const at of [-0.06, -0.88]) b.box("metal", CHROME, [side * (width / 2 + 0.008), 0.72, at], [0.022, 0.024, 0.13], { collide: false, round: 0.008, shadow: false });
    b.box("plastic", BLACK, [side * (width / 2 + 0.002), 0.5, -0.08], [0.02, 0.045, 1.8], { collide: false, round: 0.008, shadow: false });
    const mirror = new THREE.SphereGeometry(1, 12, 8);
    b.shape("paint", tint, mirror, new THREE.Matrix4().makeScale(0.085, 0.06, 0.045).setPosition(side * 0.9, 0.95, 0.76));
    b.shape("ceramic", 0x6f7f88, new THREE.CircleGeometry(1, 14), new THREE.Matrix4().makeRotationY(Math.PI).multiply(new THREE.Matrix4().makeScale(0.068, 0.045, 1)).setPosition(side * 0.9, 0.95, 0.712), false);
    for (const axle of axles) wheel(b, side * (width / 2 - 0.1), 0.31, axle, 0.31, 0.19, side, "x");
    // Lamps, front and back.
    const lamp = (at: number, y: number, wide: number, tall: number, colour: number, kind: "ceramic" | "glow"): void => {
      b.shape(kind, colour, new THREE.SphereGeometry(1, 14, 10), new THREE.Matrix4().makeScale(wide, tall, 0.05).setPosition(side * 0.55, y, at), false);
    };
    lamp(half - 0.075, 0.63, 0.15, 0.07, 0xe9eef0, "ceramic");
    lamp(half - 0.05, 0.63, 0.06, 0.045, 0xfff6dc, "glow");
    lamp(-half + 0.07, 0.65, 0.16, 0.06, 0xa3251e, "ceramic");
    b.box("ceramic", 0xd98a2a, [side * 0.72, 0.6, half - 0.17], [0.05, 0.05, 0.08], { collide: false, round: 0.02, shadow: false });
  }
  // Bumpers, a grille, a plate at each end, and the wipers.
  for (const end of [-1, 1]) {
    const bumper = new THREE.CapsuleGeometry(0.075, 1.18, 4, 12);
    b.shape("plastic", 0x2c2e31, bumper, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.37, end * (half - 0.055)));
    sign(b, plate, [0, 0.42 + (end < 0 ? 0.14 : 0), end * (half + 0.026)], 0.42, 0.095, { paper: end > 0 ? 0xf3f1e8 : 0xeac84a, border: true }, end > 0 ? 0 : Math.PI);
  }
  for (let slat = 0; slat < 4; slat += 1) b.box("metal", slat % 2 ? 0x3a3d40 : CHROME, [0, 0.56 + slat * 0.035, half - 0.012 - slat * 0.006], [0.62, 0.014, 0.03], { collide: false, round: 0.005, shadow: false });
  for (const at of [-0.3, 0.22]) bar([at, 0.875, 0.98], [at + 0.36, 0.99, 0.85], 0.007, BLACK, "plastic");
}

export interface VanOptions {
  /** How high the floor of the load space is. */
  readonly floor?: number;
  /** False leaves off the tail lift, for a place that works its own (a `Mover`). */
  readonly lift?: boolean;
  /** What is painted on the side of it, and in what colour. */
  readonly name?: string;
  readonly livery?: number;
  readonly paint?: number;
}

/**
 * A removal van, cab towards -x and its back standing open at +x: a tail
 * lift to get up on, the floor of the load space above that, and inside it
 * packing cases and a heap of the blankets things are wrapped in. Returns
 * the height of the floor inside.
 */
export function van(b: Builder, x: number, z: number, options: VanOptions = {}): number {
  const width = 2.2;
  const cargo = 4.5;
  const floor = options.floor ?? 0.95;
  const top = 2.95;
  const white = options.paint ?? 0xe9e5da;
  const livery = options.livery ?? 0xb5432f;
  b.at(x, 0, z, 0);
  b.solid([-cargo / 2 - 0.95, 1.0, 0], [1.9, 2.0, width - 0.1]);
  // The load space: a floor, three walls and a roof, open at the back.
  b.solid([0, floor / 2, 0], [cargo, floor, width]);
  b.box("planks", 0x8a7760, [0, floor - 0.03, 0], [cargo, 0.06, width], { collide: false, grain: "x" });
  b.box("matte", 0x232426, [0, 0.6, 0], [cargo - 0.1, 0.26, width - 0.7], { collide: false });
  for (const side of [-1, 1]) b.box("paint", white, [0, (floor + top) / 2, side * (width / 2 - 0.03)], [cargo, top - floor, 0.06], { grain: "x" });
  b.box("paint", white, [-cargo / 2 + 0.03, (floor + top) / 2, 0], [0.06, top - floor, width], {});
  b.box("paint", white, [0, top + 0.03, 0], [cargo, 0.06, width], { collide: "obstacle" });
  if (options.lift !== false) {
    // The tail lift, let down half-way and left there.
    b.box("metal", 0x8e9499, [cargo / 2 + 0.55, 0.45, 0], [1.1, 0.06, width - 0.2], { collide: false });
    b.solid([cargo / 2 + 0.55, 0.24, 0], [1.1, 0.48, width - 0.2]);
    if (b.visual) for (const side of [-1, 1]) b.box("metal", 0x5f6468, [cargo / 2 + 0.25, 0.42, side * 0.8], [0.7, 0.09, 0.07], { collide: false });
  }
  // What is in it so far.
  b.box("boards", 0xc9a06f, [-cargo / 2 + 0.5, floor + 0.3, -0.45], [0.8, 0.6, 0.9], { round: 0.01 });
  b.box("matte", 0xc4a074, [-cargo / 2 + 0.5, floor + 0.25, 0.55], [0.7, 0.5, 0.7], { round: 0.01 });
  b.box("matte", 0xcfae84, [-cargo / 2 + 0.45, floor + 0.82, -0.45], [0.55, 0.44, 0.6], { round: 0.01 });
  b.box("fabric", 0x8c98a4, [-0.4, floor + 0.07, 0.25], [1.5, 0.14, 1.2], { round: 0.06 });
  b.box("fabric", 0x3d4a63, [-0.55, floor + 0.17, 0.3], [1.0, 0.08, 0.9], { round: 0.035, collide: false });
  if (!b.visual) return floor;

  // Packing tape on the cases, rails and straps along the walls inside, and a frame round the back of it.
  b.box("ceramic", 0xb08a58, [-cargo / 2 + 0.5, floor + 0.502, 0.55], [0.705, 0.004, 0.06], { collide: false, shadow: false });
  b.box("ceramic", 0xb08a58, [-cargo / 2 + 0.45, floor + 1.042, -0.45], [0.06, 0.004, 0.605], { collide: false, shadow: false });
  for (const side of [-1, 1]) {
    for (const y of [floor + 0.65, floor + 1.25]) b.box("boards", 0xa98a66, [0.1, y, side * (width / 2 - 0.075)], [cargo - 0.4, 0.1, 0.03], { collide: false, grain: "x" });
    b.box("metal", 0x9aa0a4, [cargo / 2 - 0.02, (floor + top) / 2, side * (width / 2 - 0.04)], [0.07, top - floor + 0.08, 0.1], { collide: false });
    // The outside of it: ribs, a rail along the bottom, lights, and the firm's name.
    for (let rib = 0; rib < 7; rib += 1) b.box("metal", 0xb9bdc0, [-cargo / 2 + 0.05 + rib * ((cargo - 0.1) / 6), (floor + top) / 2, side * (width / 2 + 0.004)], [0.03, top - floor, 0.01], { collide: false, shadow: false });
    b.box("metal", 0x8e9499, [0, floor - 0.02, side * (width / 2 + 0.004)], [cargo, 0.1, 0.03], { collide: false });
    b.box("metal", 0x8e9499, [0, top + 0.03, side * (width / 2 + 0.004)], [cargo + 0.02, 0.09, 0.03], { collide: false });
    b.box("matte", livery, [0, 1.62 + (floor - 0.95) * 0.4, side * (width / 2 + 0.012)], [cargo - 0.2, 0.12, 0.004], { collide: false, shadow: false });
    sign(b, options.name ?? "HARKER & DAUGHTER\nremovals · near and far", [0, 2.3, side * (width / 2 + 0.024)], 3.6, 0.95, { ink: livery, bare: true, font: "serif" }, side > 0 ? 0 : Math.PI);
    b.box("plastic", 0x2c2e31, [0.1, 0.5, side * (width / 2 - 0.1)], [1.7, 0.34, 0.04], { collide: false, round: 0.01 });
    for (const [at, colour] of [[cargo / 2 - 0.3, 0xa3251e], [-cargo / 2 + 0.3, 0xd98a2a]] as const) b.box("ceramic", colour, [at, floor - 0.12, side * (width / 2 + 0.0)], [0.12, 0.05, 0.03], { collide: false, round: 0.01, shadow: false });
    b.box("ceramic", 0xa3251e, [cargo / 2 + 0.03, floor - 0.1, side * (width / 2 - 0.2)], [0.03, 0.09, 0.26], { collide: false, round: 0.01, shadow: false });
    for (const end of [-cargo / 2 - 1.1, cargo / 2 - 0.9]) {
      wheel(b, end, 0.36, side * (width / 2 - 0.15), 0.36, 0.24, side as 1 | -1, "z", true);
      // An arch over each.
      const guard = new THREE.TorusGeometry(0.43, 0.035, 6, 16, Math.PI);
      b.shape("plastic", 0x26282b, guard, new THREE.Matrix4().makeTranslation(end, 0.36, side * (width / 2 - 0.05)));
    }
  }

  // The cab, cut out in profile and rounded at the edges: nose at -x.
  const back = -cargo / 2 - 0.02;
  const nose = -cargo / 2 - 1.9;
  const profile = new THREE.Shape();
  const wheelAt = -cargo / 2 - 1.1;
  profile.moveTo(back, 0.42);
  profile.lineTo(wheelAt + 0.45, 0.42);
  profile.absarc(wheelAt, 0.36, 0.45, 0.13, Math.PI - 0.13, false);
  profile.lineTo(nose + 0.06, 0.4);
  profile.quadraticCurveTo(nose, 0.4, nose, 0.5);
  profile.lineTo(nose + 0.02, 1.0);
  profile.quadraticCurveTo(nose + 0.04, 1.14, nose + 0.16, 1.19);
  profile.lineTo(nose + 0.42, 1.26);
  profile.lineTo(nose + 0.86, 1.88);
  profile.quadraticCurveTo(nose + 0.94, 1.99, nose + 1.1, 2.0);
  profile.lineTo(back, 2.0);
  profile.closePath();
  const wide = width - 0.14;
  const bevel = 0.07;
  const cab = new THREE.ExtrudeGeometry(profile, { depth: wide - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.6, bevelOffset: -bevel * 0.6, bevelSegments: 4, curveSegments: 12 });
  b.shape("paint", white, cab, new THREE.Matrix4().makeTranslation(0, 0, -(wide - bevel * 2) / 2));
  // The windscreen lies on the slope of it, and the side windows follow.
  const slope = Math.atan2(1.88 - 1.26, 0.44);
  const screen = new THREE.BoxGeometry(0.7, 0.012, wide - 0.22);
  b.shape("ceramic", GLASS, screen, new THREE.Matrix4().makeRotationZ(slope).setPosition(nose + 0.635, 1.575, 0), false);
  for (const side of [-1, 1]) {
    const light = new THREE.Shape();
    light.moveTo(nose + 0.62, 1.3);
    light.lineTo(nose + 0.98, 1.84);
    light.lineTo(nose + 1.6, 1.84);
    light.lineTo(nose + 1.6, 1.3);
    light.closePath();
    const window = new THREE.ShapeGeometry(light);
    if (side < 0) window.scale(1, 1, -1);
    const placed = new THREE.Matrix4().makeTranslation(0, 0, side * (wide / 2 + 0.002));
    b.shape("ceramic", GLASS, side < 0 ? flipped(window) : window, placed, false);
    for (const at of [nose + 0.52, nose + 1.66]) b.box("matte", BLACK, [at, 1.1, side * (wide / 2 + 0.001)], [0.008, 1.3, 0.006], { collide: false, shadow: false });
    b.box("metal", 0x3a3d40, [nose + 1.48, 1.12, side * (wide / 2 + 0.012)], [0.15, 0.03, 0.03], { collide: false, round: 0.01, shadow: false });
    b.box("plastic", 0x26282b, [nose + 0.62, 1.5, side * (wide / 2 + 0.14)], [0.07, 0.34, 0.16], { collide: false, round: 0.03 });
    b.box("plastic", 0x26282b, [nose + 0.62, 1.36, side * (wide / 2 + 0.06)], [0.03, 0.03, 0.14], { collide: false });
    b.box("matte", livery, [nose + 1.0, 0.98, side * (wide / 2 + 0.002)], [1.5, 0.1, 0.004], { collide: false, shadow: false });
    // Headlamps.
    b.shape("ceramic", 0xe9eef0, new THREE.SphereGeometry(1, 14, 10), new THREE.Matrix4().makeScale(0.05, 0.09, 0.15).setPosition(nose + 0.02, 0.82, side * (wide / 2 - 0.26)), false);
    b.shape("glow", 0xfff6dc, new THREE.SphereGeometry(1, 10, 8), new THREE.Matrix4().makeScale(0.045, 0.055, 0.055).setPosition(nose + 0.008, 0.82, side * (wide / 2 - 0.26)), false);
    const wiper = new THREE.BoxGeometry(0.5, 0.012, 0.012);
    b.shape("plastic", BLACK, wiper, new THREE.Matrix4().makeRotationZ(slope).setPosition(nose + 0.56, 1.5, side * 0.32), false);
  }
  for (let slat = 0; slat < 5; slat += 1) b.box("plastic", 0x2c2e31, [nose + 0.0, 0.7 + slat * 0.055, 0], [0.03, 0.026, 1.0], { collide: false, shadow: false });
  b.box("plastic", 0x26282b, [nose + 0.0, 0.47, 0], [0.12, 0.17, wide - 0.02], { collide: false, round: 0.05 });
  sign(b, "MOV 1NG", [nose - 0.064, 0.47, 0], 0.46, 0.1, { border: true }, -Math.PI / 2);
  return floor;
}

/** The same shape seen from the other side. */
function flipped(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const at = flat.getAttribute("position");
  const normal = flat.getAttribute("normal");
  const a = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let index = 0; index < at.count; index += 3) {
    a.fromBufferAttribute(at, index + 1);
    c.fromBufferAttribute(at, index + 2);
    at.setXYZ(index + 1, c.x, c.y, c.z);
    at.setXYZ(index + 2, a.x, a.y, a.z);
  }
  for (let index = 0; index < normal.count; index += 1) normal.setXYZ(index, 0, 0, -1);
  return flat;
}
