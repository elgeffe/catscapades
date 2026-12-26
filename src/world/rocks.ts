import * as THREE from "three";
import { fbm3 } from "../core/math";
import type { Builder } from "./builder";
import { REPEAT, type SurfaceKind } from "./surfaces";

/**
 * Rock: crags, boulders and stones.
 *
 * What there is to bump into is a box, as it is for most things. What is
 * seen is that box broken up: cut into pieces a hand or two across, pushed
 * in and out, and textured from whichever side each piece faces. Where a
 * cat stands on it the top is left level, so that its feet are on it.
 */

type Vec3 = readonly [number, number, number];

/** Lays a texture over a broken surface from whichever side each triangle faces, in metres. */
function project(geometry: THREE.BufferGeometry, repeat: number): void {
  const at = geometry.getAttribute("position");
  const uv = new Float32Array(at.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let index = 0; index < at.count; index += 3) {
    a.fromBufferAttribute(at, index);
    b.fromBufferAttribute(at, index + 1);
    c.fromBufferAttribute(at, index + 2);
    normal.copy(b).sub(a).cross(c.clone().sub(a));
    const x = Math.abs(normal.x);
    const y = Math.abs(normal.y);
    const z = Math.abs(normal.z);
    [a, b, c].forEach((corner, offset) => {
      const into = (index + offset) * 2;
      uv[into] = (y > x && y > z ? corner.x : x > z ? corner.z : corner.x) / repeat;
      uv[into + 1] = (y > x && y > z ? corner.z : corner.y) / repeat;
    });
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Turns each corner part of the way to where the pieces round it face between them: small breaks are rounded off, and big ones stay sharp. */
function soften(geometry: THREE.BufferGeometry): void {
  const at = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const met = new Map<string, THREE.Vector3>();
  const keys: string[] = [];
  const normal = new THREE.Vector3();
  for (let index = 0; index < at.count; index += 1) {
    const key = `${Math.round(at.getX(index) * 500)},${Math.round(at.getY(index) * 500)},${Math.round(at.getZ(index) * 500)}`;
    keys.push(key);
    const sum = met.get(key) ?? new THREE.Vector3();
    met.set(key, sum.add(normal.fromBufferAttribute(normals, index)));
  }
  for (const sum of met.values()) sum.normalize();
  for (let index = 0; index < at.count; index += 1) {
    normal.fromBufferAttribute(normals, index).multiplyScalar(0.55).add(met.get(keys[index] as string) as THREE.Vector3).normalize();
    normals.setXYZ(index, normal.x, normal.y, normal.z);
  }
}

export interface RockOptions {
  readonly tint?: number;
  /** How far in and out it is broken, metres. */
  readonly rough?: number;
  /** How big the pieces are, metres. */
  readonly grain?: number;
  /** Leave the top as level as it was: something stands on it. */
  readonly level?: boolean;
  /** How rounded it is, 0 a block .. 1 a ball. */
  readonly round?: number;
  readonly yaw?: number;
  readonly kind?: SurfaceKind;
}

/** A block of rock, for show: `centre` and `size` as for a box. In the builder's current frame. */
export function rock(b: Builder, centre: Vec3, size: Vec3, options: RockOptions = {}): void {
  if (!b.visual) return;
  const rough = options.rough ?? 0.12;
  const grain = options.grain ?? 0.24;
  const round = options.round ?? 0.15;
  const cuts = size.map((side) => Math.max(2, Math.min(40, Math.round(side / grain)))) as [number, number, number];
  const box = new THREE.BoxGeometry(size[0], size[1], size[2], cuts[0], cuts[1], cuts[2]);
  const at = box.getAttribute("position");
  const p = new THREE.Vector3();
  const out = new THREE.Vector3();
  const world = b.toWorld(centre);
  for (let index = 0; index < at.count; index += 1) {
    p.fromBufferAttribute(at, index);
    const u = out.set((p.x / size[0]) * 2, (p.y / size[1]) * 2, (p.z / size[2]) * 2);
    // Pulled in towards a ball at the corners.
    const far = u.length();
    const most = Math.max(Math.abs(u.x), Math.abs(u.y), Math.abs(u.z));
    const pull = 1 - round * (1 - most / far) * 1.2;
    const topped = options.level === true && u.y > 0.999;
    const wx = p.x + world.x;
    const wy = p.y + world.y;
    const wz = p.z + world.z;
    // Two sizes of break: big slabs with a step between them, and what has crumbled off their edges.
    const slab = fbm3(wx * 0.9, wy * 1.7, wz * 0.9, 2, 5);
    const step = Math.floor(slab * 7) / 7;
    const push = ((step - 0.5) * 1.5 + (fbm3(wx * 3.1, wy * 3.1, wz * 3.1, 3, 9) - 0.5) * 0.9) * rough * 2;
    const away = out.normalize();
    if (topped) {
      p.set(p.x * pull + away.x * push * 0.5, p.y - (most > 0.999 && Math.max(Math.abs(p.x / size[0]), Math.abs(p.z / size[2])) > 0.499 ? rough * 0.35 : 0), p.z * pull + away.z * push * 0.5);
    } else {
      p.multiplyScalar(pull).addScaledVector(away, push);
      if (options.level === true) p.y = Math.min(p.y, size[1] / 2 - 0.01);
    }
    at.setXYZ(index, p.x, p.y, p.z);
  }
  const broken = box.toNonIndexed();
  broken.deleteAttribute("normal");
  broken.computeVertexNormals();
  soften(broken);
  const kind = options.kind ?? "rock";
  project(broken, REPEAT[kind]);
  const placement = new THREE.Matrix4().makeRotationY(options.yaw ?? 0).setPosition(centre[0], centre[1], centre[2]);
  b.shape(kind, options.tint ?? 0x9a958c, broken, placement);
}

/** A scatter of stones on the ground, for show. In the world's frame. */
export function stones(b: Builder, min: readonly [number, number], max: readonly [number, number], y: number, count: number, size: number, tint: number, seed = 1): void {
  if (!b.visual) return;
  b.at(0, 0, 0, 0);
  for (let index = 0; index < count; index += 1) {
    const u = Math.abs(Math.sin((index + seed * 31) * 12.9898) * 43758.5453) % 1;
    const v = Math.abs(Math.sin((index + seed * 17) * 78.233) * 12543.123) % 1;
    const w = Math.abs(Math.sin((index + seed * 7) * 39.42) * 9871.7) % 1;
    const s = size * (0.45 + w * w * 1.3);
    const geometry = new THREE.IcosahedronGeometry(1, 1);
    const at = geometry.getAttribute("position");
    for (let corner = 0; corner < at.count; corner += 1) {
      const x = at.getX(corner);
      const yy = at.getY(corner);
      const z = at.getZ(corner);
      const k = 0.8 + 0.4 * fbm3(x * 1.3 + index * 7, yy * 1.3, z * 1.3, 2, 3);
      at.setXYZ(corner, x * k, yy * k, z * k);
    }
    geometry.computeVertexNormals();
    geometry.scale(s, s * 0.6, s * 0.8);
    project(geometry, REPEAT.rock);
    const tone = 0.82 + v * 0.3;
    const colour = new THREE.Color(tint).multiplyScalar(tone).getHex();
    b.shape("rock", colour, geometry, new THREE.Matrix4().makeRotationY(u * 6).setPosition(min[0] + u * (max[0] - min[0]), y + s * 0.22, min[1] + v * (max[1] - min[1])));
  }
}
