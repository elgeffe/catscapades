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
 *
 * Ownership alone gives hard borders: where a thigh meets a flank the weights
 * change over a centimetre, and the thigh moves like a flap laid on the body.
 * Hide is not like that. So where a part says its skin is loose (`relax`), the
 * weights are then let run across the surface from vertex to vertex, which
 * turns each border into a slope several centimetres wide. Because they
 * travel along the skin and not through space, the inside of one leg never
 * picks up the other.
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
  /**
   * Claim the skin nearby (its bones, fur and region) without adding any
   * flesh. A cut has two faces and they are bound to belong to different
   * bones; a ghost on each side says which is whose.
   */
  readonly ghost?: boolean;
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
  /**
   * How loose the skin over this part is, 0..1: how freely its bone weights
   * spread into the skin around it. 0 (the default) keeps the part crisp,
   * which is right for a face or a toe; 1 suits a haunch or a shoulder.
   */
  readonly relax?: number;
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
  /** How many times each vertex is put back on the surface afterwards: see `SurfaceNetsOptions.settle`. */
  readonly settle?: number;
  /**
   * How far bone weights spread across fully loose skin, in metres. 0 leaves
   * every border as hard as the parts made it.
   */
  readonly relaxReach?: number;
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
  /**
   * What the coat was asked about each vertex, kept so that it can be asked
   * again: how much of the vertex each coat region has (`regionCount` to a
   * vertex), and how long the fur there is before the coat has its say.
   */
  readonly regions: Float32Array;
  readonly furLength: Float32Array;
  /** Seconds spent in each build stage, for the lab's diagnostics. */
  readonly timings: Record<string, number>;
}

const INFLUENCES = 8;

export function buildBody(options: BodyBuildOptions): BodyMesh {
  const { parts, boneCount, regionCount } = options;
  const timings: Record<string, number> = {};
  let stamp = now();

  const ops: SdfOp[] = parts.filter((part) => !part.ghost).map((part) => ({ shape: part.shape, subtract: part.subtract ?? false, k: part.k }));
  const surface = extractSurface(ops, { cell: options.cell, smoothing: options.smoothing ?? 0, settle: options.settle ?? 0 });
  timings.surface = (now() - stamp) / 1000;
  stamp = now();

  const count = surface.vertexCount;
  const skinIndex0 = new Uint16Array(count * 4);
  const skinWeight0 = new Float32Array(count * 4);
  const skinIndex1 = new Uint16Array(count * 4);
  const skinWeight1 = new Float32Array(count * 4);
  const colors = new Float32Array(count * 3);
  const fur = new Float32Array(count * 4);
  const regionShares = new Float32Array(count * regionCount);
  const furLengths = new Float32Array(count);
  const skinBone = new Uint16Array(count * INFLUENCES);
  const skinWeight = new Float32Array(count * INFLUENCES);
  const looseness = new Float32Array(count);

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
    let relax = 0;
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
      const influence = claim(part, x, y, z);
      if (influence <= 0) continue;

      total += influence;
      regions[part.region] = (regions[part.region] as number) + influence;
      furLength += part.fur * influence;
      lean += (part.lean ?? DEFAULT_LEAN) * influence;
      relax += (part.relax ?? 0) * influence;
      shape.flow(x, y, z, flow);
      gx += flow[0] * influence;
      gy += flow[1] * influence;
      gz += flow[2] * influence;

      tally(part, influence, x, y, z, boneAccumulator, touched, scratchWeights);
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
    for (let n = 0; n < INFLUENCES; n += 1) {
      skinBone[v * INFLUENCES + n] = Math.max(0, best[n] as number);
      skinWeight[v * INFLUENCES + n] = (bestWeight[n] as number) / weightSum;
    }

    // ---- fur: blend length and groom, keep the groom in the tangent plane --
    const inverse = total > 0 ? 1 / total : 0;
    looseness[v] = relax * inverse;
    for (let r = 0; r < regionCount; r += 1) regionShares[v * regionCount + r] = (regions[r] as number) * inverse;
    furLengths[v] = furLength * inverse;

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
  }
  const painted = { ...surface, colors, fur, regions: regionShares, furLength: furLengths };
  paintBody(painted, regionCount, options.coat);
  timings.skin = (now() - stamp) / 1000;
  stamp = now();

  relaxWeights(surface, boneCount, skinBone, skinWeight, looseness, options.relaxReach ?? 0);
  for (let v = 0; v < count; v += 1) {
    for (let n = 0; n < 4; n += 1) {
      skinIndex0[v * 4 + n] = skinBone[v * INFLUENCES + n] as number;
      skinWeight0[v * 4 + n] = skinWeight[v * INFLUENCES + n] as number;
      skinIndex1[v * 4 + n] = skinBone[v * INFLUENCES + n + 4] as number;
      skinWeight1[v * 4 + n] = skinWeight[v * INFLUENCES + n + 4] as number;
    }
  }
  timings.relax = (now() - stamp) / 1000;

  return { ...painted, skinIndex0, skinWeight0, skinIndex1, skinWeight1, timings };
}

/**
 * Asks the coat what colour every vertex is and how long its fur, and writes
 * the answers into `colors` and the length of each strand in `fur`. This is
 * how a body gets its coat when it is built, and how it is given another
 * afterwards: the animal underneath is the same one.
 */
export function paintBody(
  body: Pick<BodyMesh, "positions" | "normals" | "vertexCount" | "colors" | "fur" | "regions" | "furLength">,
  regionCount: number,
  coat: CoatFunction,
): void {
  const regions = new Float32Array(regionCount);
  const sample = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, regions, region: 0 };
  const out: CoatResult = { r: 1, g: 1, b: 1, furScale: 1 };
  for (let v = 0; v < body.vertexCount; v += 1) {
    let dominant = 0;
    for (let r = 0; r < regionCount; r += 1) {
      regions[r] = body.regions[v * regionCount + r] as number;
      if ((regions[r] as number) > (regions[dominant] as number)) dominant = r;
    }
    sample.x = body.positions[v * 3] as number;
    sample.y = body.positions[v * 3 + 1] as number;
    sample.z = body.positions[v * 3 + 2] as number;
    sample.nx = body.normals[v * 3] as number;
    sample.ny = body.normals[v * 3 + 1] as number;
    sample.nz = body.normals[v * 3 + 2] as number;
    sample.region = dominant;
    out.r = 1;
    out.g = 1;
    out.b = 1;
    out.furScale = 1;
    coat(sample, out);
    body.colors[v * 3] = out.r;
    body.colors[v * 3 + 1] = out.g;
    body.colors[v * 3 + 2] = out.b;
    body.fur[v * 4 + 3] = (body.furLength[v] as number) * out.furScale;
  }
}

/**
 * How strongly a part claims the skin at a point of the rest pose: wholly on
 * or inside it, and less and less out to its falloff, where it has no say.
 */
function claim(part: BodyPart, x: number, y: number, z: number): number {
  const falloff = part.falloff ?? DEFAULT_FALLOFF;
  const distance = part.shape.distance(x, y, z);
  if (distance >= falloff) return 0;
  const t = 1 - Math.max(0, distance) / falloff;
  return t * t * t * (part.strength ?? 1);
}

/**
 * Adds what a part's claim on a point is worth to each of the bones the part
 * hangs from. `touched` lists the bones that have anything against them so
 * far, so that the tally can be read and wiped without going through them all.
 */
function tally(
  part: BodyPart,
  influence: number,
  x: number,
  y: number,
  z: number,
  accumulator: Float32Array,
  touched: number[],
  scratch: BoneWeight[],
): void {
  if (part.bind === undefined) return;
  if (typeof part.bind === "number") {
    if ((accumulator[part.bind] as number) === 0) touched.push(part.bind);
    accumulator[part.bind] = (accumulator[part.bind] as number) + influence;
    return;
  }
  const written = part.bind(x, y, z, scratch);
  for (let w = 0; w < written; w += 1) {
    const entry = scratch[w] as BoneWeight;
    if (entry.weight <= 0) continue;
    if ((accumulator[entry.bone] as number) === 0) touched.push(entry.bone);
    accumulator[entry.bone] = (accumulator[entry.bone] as number) + influence * entry.weight;
  }
}

/**
 * Which bones carry the skin at a point of the rest pose, and how much of it
 * each: strongest first, adding up to one. It is the answer every vertex of a
 * body starts from, so that something which is no part of the skin but has to
 * go where the skin goes (a line for a hand to follow) can be carried the way
 * the skin under it is.
 *
 * It is the answer before the weights are spread over loose skin, which takes
 * the whole surface to do. That spreading moves a point on a bent body by a
 * few millimetres at most.
 */
export function skinBinding(parts: readonly BodyPart[], boneCount: number, x: number, y: number, z: number): BoneWeight[] {
  const accumulator = new Float32Array(boneCount);
  const touched: number[] = [];
  const scratch: BoneWeight[] = [];
  for (let index = 0; index < INFLUENCES; index += 1) scratch.push({ bone: 0, weight: 0 });
  for (const part of parts) {
    if (part.subtract) continue;
    const influence = claim(part, x, y, z);
    if (influence > 0) tally(part, influence, x, y, z, accumulator, touched, scratch);
  }
  const out = touched.map((bone) => ({ bone, weight: accumulator[bone] as number }));
  out.sort((a, b) => b.weight - a.weight);
  out.length = Math.min(out.length, INFLUENCES);
  let sum = 0;
  for (const entry of out) sum += entry.weight;
  for (const entry of out) entry.weight /= sum;
  return out;
}

/**
 * Lets bone weights spread across the skin. Each pass, every vertex of loose
 * skin moves towards the average of itself and its neighbours, by as much as
 * it is loose, and keeps its eight strongest bones. Weights stay sorted
 * strongest first and summing to one.
 *
 * A pass only carries a weight as far as the next vertex, so a slope several
 * centimetres wide would take hundreds of them. Most of the distance is
 * covered in long strides instead (neighbours four edges away, then two), and
 * only the last few passes use the mesh's own edges, to smooth what the
 * strides left behind. `reach` is the standard deviation of the whole blur
 * over fully loose skin, in metres.
 */
function relaxWeights(
  surface: SurfaceMesh,
  boneCount: number,
  bone: Uint16Array,
  weight: Float32Array,
  looseness: Float32Array,
  reach: number,
): void {
  if (reach <= 0) return;
  const count = surface.vertexCount;
  const indices = surface.indices;
  const active: number[] = [];
  for (let v = 0; v < count; v += 1) if ((looseness[v] as number) > 0.02) active.push(v);
  if (active.length === 0) return;

  // Who touches whom. A triangle gives each corner the next corner round; on a
  // closed surface wound one way, that names every neighbour exactly once.
  const start = new Uint32Array(count + 1);
  for (let i = 0; i < indices.length; i += 1) start[(indices[i] as number) + 1] = (start[(indices[i] as number) + 1] as number) + 1;
  for (let v = 0; v < count; v += 1) start[v + 1] = (start[v + 1] as number) + (start[v] as number);
  const cursor = start.slice(0, count);
  const edges = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] as number;
    const b = indices[i + 1] as number;
    const c = indices[i + 2] as number;
    edges[cursor[a] as number] = b;
    cursor[a] = (cursor[a] as number) + 1;
    edges[cursor[b] as number] = c;
    cursor[b] = (cursor[b] as number) + 1;
    edges[cursor[c] as number] = a;
    cursor[c] = (cursor[c] as number) + 1;
  }

  // Finest first. Three passes at each of the two finer strides are enough to
  // smooth over the coarser one; whatever distance is left goes to the longest.
  const FINE_PASSES = 3;
  const STRIDES = 3;
  const plan: { readonly neighbours: Uint32Array; readonly passes: number }[] = [];
  let variance = reach * reach;
  let neighbours: Uint32Array = edges;
  for (let level = 0; level < STRIDES && variance > 0; level += 1) {
    if (level > 0) neighbours = further(start, neighbours, surface.positions, count);
    const each = spreadOf(start, neighbours, surface.positions, active);
    if (each <= 0) break;
    const wanted = variance / each;
    const passes = level < STRIDES - 1 ? Math.min(FINE_PASSES, Math.ceil(wanted)) : Math.round(wanted);
    plan.push({ neighbours, passes });
    variance -= passes * each;
  }

  let fromBone: Uint16Array = bone;
  let fromWeight: Float32Array = weight;
  let toBone: Uint16Array = bone.slice();
  let toWeight: Float32Array = weight.slice();
  const sum = new Float32Array(boneCount);
  const seen = new Int32Array(boneCount).fill(-1);
  const touched = new Int32Array(boneCount);
  let mark = 0;

  for (let level = plan.length - 1; level >= 0; level -= 1) {
    const stride = plan[level] as (typeof plan)[number];
    const around = stride.neighbours;
    for (let pass = 0; pass < stride.passes; pass += 1) {
      for (let a = 0; a < active.length; a += 1) {
        const v = active[a] as number;
        const begin = start[v] as number;
        const end = start[v + 1] as number;
        const loose = looseness[v] as number;
        const each = loose / (end - begin + 1);
        const own = 1 - loose + each;
        let found = 0;
        mark += 1;

        let base = v * INFLUENCES;
        for (let n = 0; n < INFLUENCES; n += 1) {
          const w = fromWeight[base + n] as number;
          if (w <= 0) break;
          const b = fromBone[base + n] as number;
          seen[b] = mark;
          touched[found] = b;
          found += 1;
          sum[b] = w * own;
        }
        for (let e = begin; e < end; e += 1) {
          base = (around[e] as number) * INFLUENCES;
          for (let n = 0; n < INFLUENCES; n += 1) {
            const w = fromWeight[base + n] as number;
            if (w <= 0) break;
            const b = fromBone[base + n] as number;
            if (seen[b] !== mark) {
              seen[b] = mark;
              touched[found] = b;
              found += 1;
              sum[b] = w * each;
            } else {
              sum[b] = (sum[b] as number) + w * each;
            }
          }
        }

        // Keep the eight strongest, strongest first.
        base = v * INFLUENCES;
        let kept = 0;
        for (let n = 0; n < INFLUENCES; n += 1) {
          let top = -1;
          let topWeight = 0;
          for (let t = 0; t < found; t += 1) {
            const w = sum[touched[t] as number] as number;
            if (w > topWeight) {
              topWeight = w;
              top = t;
            }
          }
          if (top < 0) {
            toBone[base + n] = 0;
            toWeight[base + n] = 0;
            continue;
          }
          const b = touched[top] as number;
          toBone[base + n] = b;
          toWeight[base + n] = topWeight;
          kept += topWeight;
          sum[b] = 0;
        }
        const scale = kept > 0 ? 1 / kept : 0;
        for (let n = 0; n < INFLUENCES; n += 1) toWeight[base + n] = (toWeight[base + n] as number) * scale;
      }
      const swapBone = fromBone;
      fromBone = toBone;
      toBone = swapBone;
      const swapWeight = fromWeight;
      fromWeight = toWeight;
      toWeight = swapWeight;
    }
  }
  if (fromBone !== bone) {
    bone.set(fromBone);
    weight.set(fromWeight);
  }
}

/**
 * Neighbours about twice as far away: for each neighbour of a vertex, whichever
 * of that neighbour's own neighbours lies furthest from the vertex. The list
 * keeps the shape of the one it was made from, so the same offsets index both.
 */
function further(start: Uint32Array, neighbours: Uint32Array, positions: Float32Array, count: number): Uint32Array {
  const out = new Uint32Array(neighbours.length);
  for (let v = 0; v < count; v += 1) {
    const x = positions[v * 3] as number;
    const y = positions[v * 3 + 1] as number;
    const z = positions[v * 3 + 2] as number;
    for (let e = start[v] as number; e < (start[v + 1] as number); e += 1) {
      const near = neighbours[e] as number;
      let best = near;
      let bestDistance = -1;
      for (let f = start[near] as number; f < (start[near + 1] as number); f += 1) {
        const far = neighbours[f] as number;
        const dx = (positions[far * 3] as number) - x;
        const dy = (positions[far * 3 + 1] as number) - y;
        const dz = (positions[far * 3 + 2] as number) - z;
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance > bestDistance) {
          bestDistance = distance;
          best = far;
        }
      }
      out[e] = best;
    }
  }
  return out;
}

/**
 * How much one pass of averaging over these neighbours widens the blur: the
 * variance it adds along any one direction on the skin, in square metres.
 */
function spreadOf(start: Uint32Array, neighbours: Uint32Array, positions: Float32Array, active: readonly number[]): number {
  let total = 0;
  for (let a = 0; a < active.length; a += 1) {
    const v = active[a] as number;
    const x = positions[v * 3] as number;
    const y = positions[v * 3 + 1] as number;
    const z = positions[v * 3 + 2] as number;
    const begin = start[v] as number;
    const end = start[v + 1] as number;
    let squared = 0;
    for (let e = begin; e < end; e += 1) {
      const n = neighbours[e] as number;
      const dx = (positions[n * 3] as number) - x;
      const dy = (positions[n * 3 + 1] as number) - y;
      const dz = (positions[n * 3 + 2] as number) - z;
      squared += dx * dx + dy * dy + dz * dz;
    }
    // The vertex itself is one of the things averaged, at no distance.
    total += squared / (end - begin + 1);
  }
  // The skin is a surface: half of the squared distance lies along each of its two directions.
  return total / active.length / 2;
}

const DEFAULT_FALLOFF = 0.02;
const DEFAULT_LEAN = 0.65;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Skinned geometry in the same layout as a generated body, for hand-built parts. */
export type BodyAttributes = Omit<BodyMesh, "timings" | "regions" | "furLength">;
/** Several of them in one set of buffers. */
export type MergedBody = BodyAttributes & Pick<BodyMesh, "timings">;

/**
 * Concatenates skinned meshes into one buffer set so a whole creature renders
 * (and grows fur) in a single draw call per shell.
 */
export function mergeBodies(base: BodyMesh, extras: readonly BodyAttributes[]): MergedBody {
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
