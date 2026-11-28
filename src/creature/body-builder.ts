import { extractSurface, type SurfaceMesh } from "./surface-nets";
import type { SdfOp, SdfShape } from "./sdf";

/**
 * Turns an anatomical description into a skinned, groomed body.
 *
 * Every `BodyPart` is a mass of tissue with an owner: a bone, a muscle, or a
 * blend of bones along a spine. Once the union of all parts has been skinned
 * by Surface Nets, each vertex asks "which masses am I the surface of?" and
 * inherits their bone weights, fur length, groom direction and coat region.
 * There is no hand-painted weight map anywhere: change a muscle and the
 * silhouette, the skinning and the jiggle all follow.
 */

export interface BoneWeight {
  bone: number;
  weight: number;
}

/** Writes bone weights for a point into `out` and returns how many it wrote. */
export type BindFunction = (x: number, y: number, z: number, out: BoneWeight[]) => number;

export interface BodyPart {
  readonly name: string;
  readonly shape: SdfShape;
  /** Carve this shape out instead of adding it (eye sockets, mouth, ear cups). */
  readonly subtract?: boolean;
  /** Blend radius with the body built so far, in metres. */
  readonly k: number;
  /**
   * Skeleton ownership. A bone index, or a function for masses that span a
   * chain. Omit on purely sculptural parts that should not pull on the skin.
   */
  readonly bind?: number | BindFunction;
  /** Distance over which this part's influence on nearby skin fades out. */
  readonly falloff?: number;
  /** Relative pull on the skin compared with overlapping parts. */
  readonly strength?: number;
  /** Coat region id, interpreted by the creature's coat function. */
  readonly region: number;
  /** Fur length in metres over this mass. */
  readonly fur: number;
  /** 0 = fur stands straight out, 1 = fur lies flat along the groom flow. */
  readonly lean?: number;
}

export interface CoatSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Influence of each coat region at this vertex; sums to 1. */
  readonly regions: Float32Array;
  /** Region with the largest influence. */
  readonly region: number;
}

export interface CoatResult {
  r: number;
  g: number;
  b: number;
  /** Multiplier on the fur length (bare skin such as nose leather uses 0). */
  furScale: number;
}

export type CoatFunction = (sample: CoatSample, out: CoatResult) => void;

export interface BodyBuildOptions {
  readonly parts: readonly BodyPart[];
  readonly boneCount: number;
  readonly regionCount: number;
  /** Sample cell size in metres: the body's tessellation density. */
  readonly cell: number;
  readonly smoothing?: number;
  readonly coat: CoatFunction;
}

export interface BodyMesh extends SurfaceMesh {
  /** Two sets of four bone indices per vertex (eight influences). */
  readonly skinIndex0: Uint16Array;
  readonly skinWeight0: Float32Array;
  readonly skinIndex1: Uint16Array;
  readonly skinWeight1: Float32Array;
  /** Linear RGB coat colour. */
  readonly colors: Float32Array;
  /** xyz = rest-space strand direction (unit), w = strand length in metres. */
  readonly fur: Float32Array;
  /** Seconds spent in each build stage, for the lab's diagnostics. */
  readonly timings: Record<string, number>;
}

const INFLUENCES = 8;

export function buildBody(options: BodyBuildOptions): BodyMesh {
  const { parts, boneCount, regionCount } = options;
  const timings: Record<string, number> = {};
  let stamp = now();

  const ops: SdfOp[] = parts.map((part) => ({ shape: part.shape, subtract: part.subtract ?? false, k: part.k }));
  const surface = extractSurface(ops, { cell: options.cell, smoothing: options.smoothing ?? 0 });
  timings.surface = (now() - stamp) / 1000;
  stamp = now();

  const count = surface.vertexCount;
  const skinIndex0 = new Uint16Array(count * 4);
  const skinWeight0 = new Float32Array(count * 4);
  const skinIndex1 = new Uint16Array(count * 4);
  const skinWeight1 = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const fur = new Float32Array(count * 4);

  // Parts that own skin, with their influence radius precomputed.
  const owners = parts.filter((part) => !part.subtract);
  const ownerReach = owners.map((part) => part.shape.radius + (part.falloff ?? DEFAULT_FALLOFF));

  const boneAccumulator = new Float32Array(boneCount);
  const touched: number[] = [];
  const regions = new Float32Array(regionCount);
  const scratchWeights: BoneWeight[] = [];
  for (let index = 0; index < 8; index += 1) scratchWeights.push({ bone: 0, weight: 0 });
  const flow: [number, number, number] = [0, 0, 0];
  const best = new Int32Array(INFLUENCES);
  const bestWeight = new Float32Array(INFLUENCES);
  const coatOut: CoatResult = { r: 1, g: 1, b: 1, furScale: 1 };
  const sample = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, regions, region: 0 };

  for (let v = 0; v < count; v += 1) {
    const x = surface.positions[v * 3] as number;
    const y = surface.positions[v * 3 + 1] as number;
    const z = surface.positions[v * 3 + 2] as number;
    const nx = surface.normals[v * 3] as number;
    const ny = surface.normals[v * 3 + 1] as number;
    const nz = surface.normals[v * 3 + 2] as number;

    touched.length = 0;
    regions.fill(0);
    let total = 0;
    let furLength = 0;
    let lean = 0;
    let gx = 0;
    let gy = 0;
    let gz = 0;

    for (let p = 0; p < owners.length; p += 1) {
      const part = owners[p] as BodyPart;
      const shape = part.shape;
      const dx = x - shape.cx;
      const dy = y - shape.cy;
      const dz = z - shape.cz;
      const reach = ownerReach[p] as number;
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const falloff = part.falloff ?? DEFAULT_FALLOFF;
      const distance = shape.distance(x, y, z);
      if (distance >= falloff) continue;
      const t = 1 - Math.max(0, distance) / falloff;
      const influence = t * t * t * (part.strength ?? 1);
      if (influence <= 0) continue;

      total += influence;
      regions[part.region] = (regions[part.region] as number) + influence;
      furLength += part.fur * influence;
      lean += (part.lean ?? DEFAULT_LEAN) * influence;
      shape.flow(x, y, z, flow);
      gx += flow[0] * influence;
      gy += flow[1] * influence;
      gz += flow[2] * influence;

      if (part.bind === undefined) continue;
      if (typeof part.bind === "number") {
        if ((boneAccumulator[part.bind] as number) === 0) touched.push(part.bind);
        boneAccumulator[part.bind] = (boneAccumulator[part.bind] as number) + influence;
      } else {
        const written = part.bind(x, y, z, scratchWeights);
        for (let w = 0; w < written; w += 1) {
          const entry = scratchWeights[w] as BoneWeight;
          if (entry.weight <= 0) continue;
          if ((boneAccumulator[entry.bone] as number) === 0) touched.push(entry.bone);
          boneAccumulator[entry.bone] = (boneAccumulator[entry.bone] as number) + influence * entry.weight;
        }
      }
    }

    // ---- skin weights: keep the eight strongest bones ----------------------
    best.fill(-1);
    bestWeight.fill(0);
    for (const bone of touched) {
      const weight = boneAccumulator[bone] as number;
      boneAccumulator[bone] = 0;
      let slot = -1;
      let smallest = weight;
      for (let n = 0; n < INFLUENCES; n += 1) {
        if ((bestWeight[n] as number) < smallest) {
          smallest = bestWeight[n] as number;
          slot = n;
        }
      }
      if (slot >= 0) {
        best[slot] = bone;
        bestWeight[slot] = weight;
      }
    }
    let weightSum = 0;
    for (let n = 0; n < INFLUENCES; n += 1) weightSum += bestWeight[n] as number;
    if (weightSum <= 0) {
      // Orphaned vertex (should not happen): pin it to the root bone.
      best[0] = 0;
      bestWeight[0] = 1;
      weightSum = 1;
    }
    // Strongest influences first, so a four-influence fallback stays usable.
    for (let n = 0; n < INFLUENCES - 1; n += 1) {
      for (let m = n + 1; m < INFLUENCES; m += 1) {
        if ((bestWeight[m] as number) > (bestWeight[n] as number)) {
          const w = bestWeight[n] as number;
          bestWeight[n] = bestWeight[m] as number;
          bestWeight[m] = w;
          const b = best[n] as number;
          best[n] = best[m] as number;
          best[m] = b;
        }
      }
    }
    for (let n = 0; n < 4; n += 1) {
      skinIndex0[v * 4 + n] = Math.max(0, best[n] as number);
      skinWeight0[v * 4 + n] = (bestWeight[n] as number) / weightSum;
      skinIndex1[v * 4 + n] = Math.max(0, best[n + 4] as number);
      skinWeight1[v * 4 + n] = (bestWeight[n + 4] as number) / weightSum;
    }

    // ---- fur: blend length and groom, keep the groom in the tangent plane --
    const inverse = total > 0 ? 1 / total : 0;
    for (let r = 0; r < regionCount; r += 1) regions[r] = (regions[r] as number) * inverse;
    let dominant = 0;
    for (let r = 1; r < regionCount; r += 1) if ((regions[r] as number) > (regions[dominant] as number)) dominant = r;

    sample.x = x;
    sample.y = y;
    sample.z = z;
    sample.nx = nx;
    sample.ny = ny;
    sample.nz = nz;
    sample.region = dominant;
    coatOut.r = 1;
    coatOut.g = 1;
    coatOut.b = 1;
    coatOut.furScale = 1;
    options.coat(sample, coatOut);
    colors[v * 3] = coatOut.r;
    colors[v * 3 + 1] = coatOut.g;
    colors[v * 3 + 2] = coatOut.b;

    const along = gx * nx + gy * ny + gz * nz;
    let tx = gx - nx * along;
    let ty = gy - ny * along;
    let tz = gz - nz * along;
    const tangentLength = Math.hypot(tx, ty, tz);
    const leanAmount = tangentLength > 1e-5 ? lean * inverse : 0;
    if (tangentLength > 1e-5) {
      tx /= tangentLength;
      ty /= tangentLength;
      tz /= tangentLength;
    }
    let sx = nx * (1 - leanAmount) + tx * leanAmount;
    let sy = ny * (1 - leanAmount) + ty * leanAmount;
    let sz = nz * (1 - leanAmount) + tz * leanAmount;
    const strandLength = Math.hypot(sx, sy, sz) || 1;
    sx /= strandLength;
    sy /= strandLength;
    sz /= strandLength;
    fur[v * 4] = sx;
    fur[v * 4 + 1] = sy;
    fur[v * 4 + 2] = sz;
    fur[v * 4 + 3] = furLength * inverse * coatOut.furScale;
  }
  timings.skin = (now() - stamp) / 1000;

  return { ...surface, skinIndex0, skinWeight0, skinIndex1, skinWeight1, colors, fur, timings };
}

const DEFAULT_FALLOFF = 0.02;
const DEFAULT_LEAN = 0.65;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Skinned geometry in the same layout as a generated body, for hand-built parts. */
export type BodyAttributes = Omit<BodyMesh, "timings">;

/**
 * Concatenates skinned meshes into one buffer set so a whole creature renders
 * (and grows fur) in a single draw call per shell.
 */
export function mergeBodies(base: BodyMesh, extras: readonly BodyAttributes[]): BodyMesh {
  const all: BodyAttributes[] = [base, ...extras];
  const vertexCount = all.reduce((total, mesh) => total + mesh.vertexCount, 0);
  const indexCount = all.reduce((total, mesh) => total + mesh.indices.length, 0);
  const merged = {
    positions: new Float32Array(vertexCount * 3),
    normals: new Float32Array(vertexCount * 3),
    indices: new Uint32Array(indexCount),
    vertexCount,
    skinIndex0: new Uint16Array(vertexCount * 4),
    skinWeight0: new Float32Array(vertexCount * 4),
    skinIndex1: new Uint16Array(vertexCount * 4),
    skinWeight1: new Float32Array(vertexCount * 4),
    colors: new Float32Array(vertexCount * 3),
    fur: new Float32Array(vertexCount * 4),
    timings: base.timings,
  };
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const mesh of all) {
    merged.positions.set(mesh.positions, vertexOffset * 3);
    merged.normals.set(mesh.normals, vertexOffset * 3);
    merged.colors.set(mesh.colors, vertexOffset * 3);
    merged.skinIndex0.set(mesh.skinIndex0, vertexOffset * 4);
    merged.skinWeight0.set(mesh.skinWeight0, vertexOffset * 4);
    merged.skinIndex1.set(mesh.skinIndex1, vertexOffset * 4);
    merged.skinWeight1.set(mesh.skinWeight1, vertexOffset * 4);
    merged.fur.set(mesh.fur, vertexOffset * 4);
    for (let index = 0; index < mesh.indices.length; index += 1) {
      merged.indices[indexOffset + index] = (mesh.indices[index] as number) + vertexOffset;
    }
    vertexOffset += mesh.vertexCount;
    indexOffset += mesh.indices.length;
  }
  return merged;
}
