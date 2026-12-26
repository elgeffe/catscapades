import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type RAPIER from "@dimforge/rapier3d-compat";
import type { Physics, ShapeSpec } from "../physics/physics";
import { plantLeaves, sowGrass, type Footprint, type GrassSpec, type Sprig } from "./greenery";
import { COURSED, REPEAT, surfaceMaterial, type SurfaceKind } from "./surfaces";

export type { SurfaceKind } from "./surfaces";

/**
 * Builds the fixed part of the world.
 *
 * The house and its furniture are described as boxes and cylinders in the
 * frame of the piece being built (`at`). Every solid piece gets its collider
 * from the same call that makes its mesh, so what you see is what you bump
 * into. At the end everything of one surface kind is merged into a single
 * mesh, so the whole house costs a dozen draw calls.
 */

type Vec3 = readonly [number, number, number];
type Axis = "x" | "y" | "z";

export interface PieceOptions {
  /** Whether it is solid, and whether the cat can stand on it. Default "ground". */
  readonly collide?: "ground" | "obstacle" | false;
  /** Edge radius, metres. */
  readonly round?: number;
  /** Direction the grain (or weave) runs. Defaults to the longest side. */
  readonly grain?: Axis;
  /** Extra turn about the vertical, within the piece's frame. */
  readonly yaw?: number;
  readonly shadow?: boolean;
}

const AXES: readonly Axis[] = ["x", "y", "z"];
const colour = new THREE.Color();
const matrix = new THREE.Matrix4();
const local = new THREE.Matrix4();
const position = new THREE.Vector3();
const quaternion = new THREE.Quaternion();
const scale = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Builder {
  readonly group = new THREE.Group();
  private readonly buckets = new Map<SurfaceKind, THREE.BufferGeometry[]>();
  private readonly frame = new THREE.Matrix4();
  private frameYaw = 0;
  private pieces = 0;
  private readonly sprigs: Sprig[] = [];
  private readonly fields: GrassSpec[] = [];
  /** What stands on, or lies on, the ground: where nothing grows. */
  private readonly footprints: Footprint[] = [];

  /**
   * `visual: false` builds colliders only (for tests and headless simulation).
   * Given a `carrier`, what is built is a part of the place that moves: its
   * colliders are the carrier's, and it is described about the carrier's own
   * origin (see `Mover`).
   */
  constructor(readonly physics: Physics, readonly visual = true, private readonly carrier: RAPIER.RigidBody | null = null) {}

  private collider(spec: ShapeSpec, at: THREE.Vector3, yaw: number, layer: "ground" | "obstacle"): void {
    if (this.carrier) this.physics.attach(this.carrier, spec, at, yaw, layer);
    else this.physics.addStatic(spec, at, yaw, layer);
  }

  /** Sets the frame the next pieces are described in: an origin on the floor and a heading. */
  at(x: number, y: number, z: number, yaw = 0): this {
    this.frame.compose(position.set(x, y, z), quaternion.setFromAxisAngle(UP, yaw), scale);
    this.frameYaw = yaw;
    return this;
  }

  /** Carries a point from the current frame into the world. */
  toWorld(point: Vec3, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(point[0], point[1], point[2]).applyMatrix4(this.frame);
  }

  get yaw(): number {
    return this.frameYaw;
  }

  /** A box centred on `centre` (in the current frame) measuring `size`. */
  box(kind: SurfaceKind, tint: number, centre: Vec3, size: Vec3, options: PieceOptions = {}): this {
    const yaw = options.yaw ?? 0;
    const collide = options.collide ?? "ground";
    if (collide) {
      this.toWorld(centre, position);
      this.collider({ type: "box", half: [size[0] / 2, size[1] / 2, size[2] / 2] }, position, this.frameYaw + yaw, collide);
    }
    if (!this.visual) return this;
    const round = Math.min(options.round ?? 0, size[0] / 2 - 1e-4, size[1] / 2 - 1e-4, size[2] / 2 - 1e-4);
    const geometry = round > 0.001
      ? new RoundedBoxGeometry(size[0], size[1], size[2], 2, round)
      : new THREE.BoxGeometry(size[0], size[1], size[2]);
    const longest = size[0] >= size[1] && size[0] >= size[2] ? "x" : size[2] >= size[1] ? "z" : "y";
    this.projectUv(geometry, kind, options.grain ?? longest, centre);
    local.compose(position.set(centre[0], centre[1], centre[2]), quaternion.setFromAxisAngle(UP, yaw), scale);
    this.push(kind, tint, geometry, local, options.shadow ?? true);
    return this;
  }

  /** An invisible solid: a simple collider standing in for something whose mesh is more detailed. */
  solid(centre: Vec3, size: Vec3, layer: "ground" | "obstacle" = "ground", yaw = 0): this {
    this.toWorld(centre, position);
    this.collider({ type: "box", half: [size[0] / 2, size[1] / 2, size[2] / 2] }, position, this.frameYaw + yaw, layer);
    return this;
  }

  /** The same for something round and upright: a trunk, a post. */
  post(centre: Vec3, radius: number, height: number, layer: "ground" | "obstacle" = "obstacle"): this {
    this.toWorld(centre, position);
    this.collider({ type: "cylinder", halfHeight: height / 2, radius }, position, 0, layer);
    return this;
  }

  /** An upright cylinder (or cone, with `radiusTop`) centred on `centre`. */
  cylinder(
    kind: SurfaceKind,
    tint: number,
    centre: Vec3,
    radius: number,
    height: number,
    options: PieceOptions & { readonly radiusTop?: number; readonly segments?: number; readonly open?: boolean } = {},
  ): this {
    const collide = options.collide ?? "ground";
    if (collide) {
      this.toWorld(centre, position);
      this.collider({ type: "cylinder", halfHeight: height / 2, radius: Math.max(radius, options.radiusTop ?? radius) }, position, 0, collide);
    }
    if (!this.visual) return this;
    const geometry = new THREE.CylinderGeometry(options.radiusTop ?? radius, radius, height, options.segments ?? 20, 1, options.open ?? false);
    this.scaleUv(geometry, kind, Math.PI * 2 * radius, height);
    local.makeTranslation(centre[0], centre[1], centre[2]);
    this.push(kind, tint, geometry, local, options.shadow ?? true);
    return this;
  }

  /** Any other geometry, placed by a matrix within the current frame. No collider. */
  shape(kind: SurfaceKind, tint: number, geometry: THREE.BufferGeometry, placement: THREE.Matrix4, shadow = true): this {
    if (!this.visual) return this;
    this.push(kind, tint, geometry, placement, shadow);
    return this;
  }

  /** Something with a material of its own (a sign, with its lettering), placed by a matrix within the current frame. */
  add(object: THREE.Object3D, placement: THREE.Matrix4): this {
    if (!this.visual) return this;
    object.applyMatrix4(matrix.multiplyMatrices(this.frame, placement));
    this.group.add(object);
    return this;
  }

  /** Sprigs of leaves, in the world's frame. */
  leaves(sprigs: readonly Sprig[]): this {
    if (this.visual) for (const sprig of sprigs) this.sprigs.push(sprig);
    return this;
  }

  /** Has grass grow over a stretch of ground, in the world's frame, round whatever is built there before or after. */
  grass(field: GrassSpec): this {
    if (this.visual) this.fields.push(field);
    return this;
  }

  /** Keeps the grass off a stretch of ground that nothing is standing on. */
  bare(min: readonly [number, number], max: readonly [number, number]): this {
    this.footprints.push({ x0: min[0], z0: min[1], x1: max[0], z1: max[1] });
    return this;
  }

  private push(kind: SurfaceKind, tint: number, geometry: THREE.BufferGeometry, placement: THREE.Matrix4, shadow: boolean): void {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    matrix.multiplyMatrices(this.frame, placement);
    flat.applyMatrix4(matrix);
    if (kind !== "turf") {
      flat.computeBoundingBox();
      const box = flat.boundingBox!;
      if (box.min.y < 0.12 && box.max.y > 0.0015 && box.min.y > -0.5) this.footprints.push({ x0: box.min.x, z0: box.min.z, x1: box.max.x, z1: box.max.z });
    }
    const count = flat.getAttribute("position").count;
    colour.setHex(tint);
    const colours = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      colours[index * 3] = colour.r;
      colours[index * 3 + 1] = colour.g;
      colours[index * 3 + 2] = colour.b;
    }
    flat.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    if (!flat.getAttribute("uv")) flat.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    for (const name of Object.keys(flat.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv" && name !== "color") flat.deleteAttribute(name);
    }
    const key = (shadow || kind === "glass" || kind === "pane" || kind === "water" || kind === "glow" ? kind : `${kind}:flat`) as SurfaceKind;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(flat);
    this.pieces += 1;
  }

  /** Box-projects texture coordinates in real units, so grain is the same size on every piece. */
  private projectUv(geometry: THREE.BufferGeometry, kind: SurfaceKind, grain: Axis, centre: Vec3): void {
    const repeat = REPEAT[kind];
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const uv = geometry.getAttribute("uv");
    // A different patch of the texture for every piece.
    const offsetU = ((this.pieces * 0.6180339887) % 1);
    const offsetV = ((this.pieces * 0.7548776662) % 1);
    const p: [number, number, number] = [0, 0, 0];
    for (let index = 0; index < positions.count; index += 1) {
      p[0] = positions.getX(index);
      p[1] = positions.getY(index);
      p[2] = positions.getZ(index);
      const nx = Math.abs(normals.getX(index));
      const ny = Math.abs(normals.getY(index));
      const nz = Math.abs(normals.getZ(index));
      const facing = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
      const inPlane = [0, 1, 2].filter((axis) => axis !== facing) as [number, number];
      const along = AXES.indexOf(grain);
      const uAxis = inPlane.includes(along) ? along : inPlane[0];
      const vAxis = inPlane[0] === uAxis ? inPlane[1] : inPlane[0];
      if (COURSED.has(kind) && facing !== 1) {
        // And the courses of one piece run on into the next: a wall is built in several, round its windows.
        const run = facing === 0 ? 2 : 0;
        uv.setXY(index, ((p[run] as number) + centre[run]) / repeat, ((p[1] as number) + centre[1]) / repeat);
        continue;
      }
      uv.setXY(index, (p[uAxis] as number) / repeat + offsetU, (p[vAxis] as number) / repeat + offsetV);
    }
  }

  private scaleUv(geometry: THREE.BufferGeometry, kind: SurfaceKind, width: number, height: number): void {
    const repeat = REPEAT[kind];
    const uv = geometry.getAttribute("uv");
    for (let index = 0; index < uv.count; index += 1) uv.setXY(index, (uv.getX(index) * width) / repeat, (uv.getY(index) * height) / repeat);
  }

  /** Merges everything built so far into one mesh per surface kind. */
  finish(): THREE.Group {
    for (const [key, geometries] of this.buckets) {
      if (geometries.length === 0) continue;
      const [kind, flag] = key.split(":") as [SurfaceKind, string | undefined];
      const merged = mergeGeometries(geometries, false);
      if (!merged) continue;
      for (const geometry of geometries) geometry.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, surfaceMaterial(kind));
      mesh.name = `static:${key}`;
      const clear = kind === "glass" || kind === "pane" || kind === "water";
      const lit = !clear && kind !== "glow";
      mesh.castShadow = lit && flag !== "flat";
      mesh.receiveShadow = lit;
      if (kind === "water") mesh.receiveShadow = true;
      if (clear) mesh.renderOrder = kind === "water" ? 1 : 5;
      this.group.add(mesh);
    }
    this.buckets.clear();
    for (const mesh of plantLeaves(this.sprigs)) this.group.add(mesh);
    for (const plot of this.fields.length > 0 ? sowGrass(this.fields, this.footprints) : []) this.group.add(plot);
    this.sprigs.length = 0;
    this.fields.length = 0;
    return this.group;
  }
}
