import { smoothMin, smoothSubtract, type SdfOp } from "./sdf";

/**
 * Naive Surface Nets over a sparse, binned sample grid.
 *
 * The body is the zero level set of a smooth union of anatomical primitives.
 * Surface Nets places one vertex per grid cell the surface passes through and
 * joins them into quads, which gives an evenly tessellated, watertight skin
 * with none of marching cubes' sliver triangles — exactly what skinning and
 * shell fur want.
 *
 * Only grid bins near a primitive are ever sampled, and each sample only
 * evaluates the primitives whose padded bounds reach its bin, so build time
 * scales with the creature's surface rather than its bounding box.
 */

export interface SurfaceMesh {
  /** xyz triples. */
  readonly positions: Float32Array;
  /** Unit normals, xyz triples. */
  readonly normals: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
}

export interface SurfaceNetsOptions {
  /** Edge length of a sample cell, in metres. */
  readonly cell: number;
  /** Laplacian relaxation passes applied after extraction (volume preserving). */
  readonly smoothing?: number;
  /**
   * How many times each vertex is then put back on the surface it was sampled
   * from, and whether the normals are taken from that surface instead of from
   * the triangles. A vertex of Surface Nets is only near the surface, by an
   * amount that depends on how the cell it is in happens to be cut; on
   * anything as thin as a finger lying askew to the grid that shows as ribs.
   * Bare skin wants this. Under fur nobody can tell.
   */
  readonly settle?: number;
}

const FAR = 1e3;
const BIN = 8;

export function extractSurface(ops: readonly SdfOp[], options: SurfaceNetsOptions): SurfaceMesh {
  const cell = options.cell;
  const margin = cell * 2.5;

  // ---- grid extents --------------------------------------------------------
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = 0;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const op of ops) {
    if (op.subtract) continue;
    const s = op.shape;
    const reach = s.radius + op.k * 0.25 + cell * 3;
    maxX = Math.max(maxX, Math.abs(s.cx) + reach);
    minY = Math.min(minY, s.cy - reach);
    maxY = Math.max(maxY, s.cy + reach);
    minZ = Math.min(minZ, s.cz - reach);
    maxZ = Math.max(maxZ, s.cz + reach);
  }
  if (!Number.isFinite(minY)) throw new Error("extractSurface needs at least one additive primitive.");

  // A sample plane sits exactly on x = 0 so a symmetric description produces
  // a symmetric mesh.
  const halfX = Math.ceil(maxX / cell);
  const originX = -halfX * cell;
  const originY = Math.floor(minY / cell) * cell;
  const originZ = Math.floor(minZ / cell) * cell;
  const nx = halfX * 2 + 1;
  const ny = Math.ceil((maxY - originY) / cell) + 1;
  const nz = Math.ceil((maxZ - originZ) / cell) + 1;
  const stride = nx * ny;

  const field = new Float32Array(nx * ny * nz).fill(FAR);

  // ---- bin primitives ------------------------------------------------------
  const bx = Math.ceil(nx / BIN);
  const by = Math.ceil(ny / BIN);
  const bz = Math.ceil(nz / BIN);
  const bins: (number[] | undefined)[] = new Array(bx * by * bz);
  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index] as SdfOp;
    const s = op.shape;
    const reach = s.radius + op.k + margin;
    const i0 = Math.max(0, Math.floor((s.cx - reach - originX) / cell));
    const i1 = Math.min(nx - 1, Math.ceil((s.cx + reach - originX) / cell));
    const j0 = Math.max(0, Math.floor((s.cy - reach - originY) / cell));
    const j1 = Math.min(ny - 1, Math.ceil((s.cy + reach - originY) / cell));
    const k0 = Math.max(0, Math.floor((s.cz - reach - originZ) / cell));
    const k1 = Math.min(nz - 1, Math.ceil((s.cz + reach - originZ) / cell));
    if (i0 > i1 || j0 > j1 || k0 > k1) continue;
    for (let c = Math.floor(k0 / BIN); c <= Math.floor(k1 / BIN); c += 1) {
      for (let b = Math.floor(j0 / BIN); b <= Math.floor(j1 / BIN); b += 1) {
        for (let a = Math.floor(i0 / BIN); a <= Math.floor(i1 / BIN); a += 1) {
          const bin = a + bx * (b + by * c);
          (bins[bin] ??= []).push(index);
        }
      }
    }
  }

  // ---- sample --------------------------------------------------------------
  const activeBins: number[] = [];
  for (let c = 0; c < bz; c += 1) {
    for (let b = 0; b < by; b += 1) {
      for (let a = 0; a < bx; a += 1) {
        const list = bins[a + bx * (b + by * c)];
        if (!list) continue;
        // A bin holding only carving primitives has nothing to carve.
        let additive = false;
        for (const index of list) {
          if (!(ops[index] as SdfOp).subtract) {
            additive = true;
            break;
          }
        }
        if (!additive) continue;
        activeBins.push(a, b, c);
        const iEnd = Math.min(nx, (a + 1) * BIN);
        const jEnd = Math.min(ny, (b + 1) * BIN);
        const kEnd = Math.min(nz, (c + 1) * BIN);
        for (let k = c * BIN; k < kEnd; k += 1) {
          const z = originZ + k * cell;
          for (let j = b * BIN; j < jEnd; j += 1) {
            const y = originY + j * cell;
            let offset = a * BIN + nx * j + stride * k;
            for (let i = a * BIN; i < iEnd; i += 1, offset += 1) {
              const x = originX + i * cell;
              let d = FAR;
              for (let n = 0; n < list.length; n += 1) {
                const op = ops[list[n] as number] as SdfOp;
                const di = op.shape.distance(x, y, z);
                d = op.subtract ? smoothSubtract(d, di, op.k) : smoothMin(d, di, op.k);
              }
              field[offset] = d;
            }
          }
        }
      }
    }
  }

  // ---- vertices ------------------------------------------------------------
  const cx = nx - 1;
  const cy = ny - 1;
  const cz = nz - 1;
  const cellStride = cx * cy;
  const cellVertex = new Int32Array(cx * cy * cz).fill(-1);
  const positions: number[] = [];
  const corner = new Float32Array(8);

  for (let bin = 0; bin < activeBins.length; bin += 3) {
    const a = activeBins[bin] as number;
    const b = activeBins[bin + 1] as number;
    const c = activeBins[bin + 2] as number;
    const iEnd = Math.min(cx, (a + 1) * BIN);
    const jEnd = Math.min(cy, (b + 1) * BIN);
    const kEnd = Math.min(cz, (c + 1) * BIN);
    for (let k = c * BIN; k < kEnd; k += 1) {
      for (let j = b * BIN; j < jEnd; j += 1) {
        for (let i = a * BIN; i < iEnd; i += 1) {
          const base = i + nx * j + stride * k;
          corner[0] = field[base] as number;
          corner[1] = field[base + 1] as number;
          corner[2] = field[base + nx] as number;
          corner[3] = field[base + nx + 1] as number;
          corner[4] = field[base + stride] as number;
          corner[5] = field[base + stride + 1] as number;
          corner[6] = field[base + stride + nx] as number;
          corner[7] = field[base + stride + nx + 1] as number;
          let mask = 0;
          for (let n = 0; n < 8; n += 1) if ((corner[n] as number) < 0) mask |= 1 << n;
          if (mask === 0 || mask === 255) continue;

          let sx = 0;
          let sy = 0;
          let sz = 0;
          let count = 0;
          for (let e = 0; e < 12; e += 1) {
            const p = EDGE_A[e] as number;
            const q = EDGE_B[e] as number;
            const fp = corner[p] as number;
            const fq = corner[q] as number;
            if ((fp < 0) === (fq < 0)) continue;
            const t = fp / (fp - fq);
            sx += (p & 1) + ((q & 1) - (p & 1)) * t;
            sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t;
            sz += ((p >> 2) & 1) + (((q >> 2) & 1) - ((p >> 2) & 1)) * t;
            count += 1;
          }
          cellVertex[i + cx * j + cellStride * k] = positions.length / 3;
          positions.push(
            originX + (i + sx / count) * cell,
            originY + (j + sy / count) * cell,
            originZ + (k + sz / count) * cell,
          );
        }
      }
    }
  }

  // ---- faces ---------------------------------------------------------------
  const indices: number[] = [];
  const quad = (va: number, vb: number, vc: number, vd: number, flip: boolean): void => {
    if (va < 0 || vb < 0 || vc < 0 || vd < 0) return;
    if (flip) {
      const swap = vb;
      vb = vd;
      vd = swap;
    }
    // Split along the shorter diagonal for better-shaped triangles.
    const ac = distanceSquared(positions, va, vc);
    const bd = distanceSquared(positions, vb, vd);
    if (ac <= bd) indices.push(va, vb, vc, va, vc, vd);
    else indices.push(va, vb, vd, vb, vc, vd);
  };

  for (let bin = 0; bin < activeBins.length; bin += 3) {
    const a = activeBins[bin] as number;
    const b = activeBins[bin + 1] as number;
    const c = activeBins[bin + 2] as number;
    const iEnd = Math.min(cx, (a + 1) * BIN);
    const jEnd = Math.min(cy, (b + 1) * BIN);
    const kEnd = Math.min(cz, (c + 1) * BIN);
    for (let k = c * BIN; k < kEnd; k += 1) {
      for (let j = b * BIN; j < jEnd; j += 1) {
        for (let i = a * BIN; i < iEnd; i += 1) {
          const base = i + nx * j + stride * k;
          const f0 = field[base] as number;
          const inside = f0 < 0;
          const cellIndex = i + cx * j + cellStride * k;
          // Edge along +X: shared by the four cells around it in the YZ plane.
          if (j > 0 && k > 0 && inside !== ((field[base + 1] as number) < 0)) {
            quad(
              cellVertex[cellIndex - cx - cellStride] as number,
              cellVertex[cellIndex - cellStride] as number,
              cellVertex[cellIndex] as number,
              cellVertex[cellIndex - cx] as number,
              !inside,
            );
          }
          // Edge along +Y: cells around it in the ZX plane.
          if (i > 0 && k > 0 && inside !== ((field[base + nx] as number) < 0)) {
            quad(
              cellVertex[cellIndex - 1 - cellStride] as number,
              cellVertex[cellIndex - 1] as number,
              cellVertex[cellIndex] as number,
              cellVertex[cellIndex - cellStride] as number,
              !inside,
            );
          }
          // Edge along +Z: cells around it in the XY plane.
          if (i > 0 && j > 0 && inside !== ((field[base + stride] as number) < 0)) {
            quad(
              cellVertex[cellIndex - 1 - cx] as number,
              cellVertex[cellIndex - cx] as number,
              cellVertex[cellIndex] as number,
              cellVertex[cellIndex - 1] as number,
              !inside,
            );
          }
        }
      }
    }
  }

  const vertexCount = positions.length / 3;
  const positionArray = new Float32Array(positions);
  const indexArray = new Uint32Array(indices);
  const passes = options.smoothing ?? 0;
  if (passes > 0) relax(positionArray, indexArray, passes);
  const normals = computeNormals(positionArray, indexArray);
  const settle = options.settle ?? 0;
  if (settle > 0) {
    // The field at any point near the surface, from the same shapes its bin was sampled with.
    const fieldAt = (x: number, y: number, z: number): number => {
      const a = Math.min(bx - 1, Math.max(0, Math.floor((x - originX) / cell / BIN)));
      const b = Math.min(by - 1, Math.max(0, Math.floor((y - originY) / cell / BIN)));
      const c = Math.min(bz - 1, Math.max(0, Math.floor((z - originZ) / cell / BIN)));
      const list = bins[a + bx * (b + by * c)];
      if (!list) return FAR;
      let d = FAR;
      for (let n = 0; n < list.length; n += 1) {
        const op = ops[list[n] as number] as SdfOp;
        const di = op.shape.distance(x, y, z);
        d = op.subtract ? smoothSubtract(d, di, op.k) : smoothMin(d, di, op.k);
      }
      return d;
    };
    const e = cell * 0.2;
    for (let v = 0; v < vertexCount; v += 1) {
      let x = positionArray[v * 3] as number;
      let y = positionArray[v * 3 + 1] as number;
      let z = positionArray[v * 3 + 2] as number;
      let gx = 0;
      let gy = 0;
      let gz = 0;
      for (let pass = 0; pass <= settle; pass += 1) {
        gx = fieldAt(x + e, y, z) - fieldAt(x - e, y, z);
        gy = fieldAt(x, y + e, z) - fieldAt(x, y - e, z);
        gz = fieldAt(x, y, z + e) - fieldAt(x, y, z - e);
        const length = Math.hypot(gx, gy, gz);
        if (length < 1e-12) break;
        gx /= length;
        gy /= length;
        gz /= length;
        // The last time round is only for the normal where it has come to rest.
        if (pass === settle) break;
        // Down the slope to the surface, and never further than a cell: the slope is only a guess that far away.
        const step = Math.max(-cell, Math.min(cell, (fieldAt(x, y, z) * 2 * e) / length));
        x -= gx * step;
        y -= gy * step;
        z -= gz * step;
      }
      positionArray[v * 3] = x;
      positionArray[v * 3 + 1] = y;
      positionArray[v * 3 + 2] = z;
      if (gx !== 0 || gy !== 0 || gz !== 0) {
        normals[v * 3] = gx;
        normals[v * 3 + 1] = gy;
        normals[v * 3 + 2] = gz;
      }
    }
  }
  return { positions: positionArray, normals, indices: indexArray, vertexCount };
}

const EDGE_A = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3];
const EDGE_B = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];

function distanceSquared(positions: number[], a: number, b: number): number {
  const dx = (positions[a * 3] as number) - (positions[b * 3] as number);
  const dy = (positions[a * 3 + 1] as number) - (positions[b * 3 + 1] as number);
  const dz = (positions[a * 3 + 2] as number) - (positions[b * 3 + 2] as number);
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Taubin relaxation: alternating shrink and inflate passes remove the grid's
 * stair-stepping without eroding volume the way plain Laplacian smoothing does.
 */
function relax(positions: Float32Array, indices: Uint32Array, passes: number): void {
  const count = positions.length / 3;
  const sum = new Float32Array(positions.length);
  const degree = new Uint16Array(count);
  const step = (factor: number): void => {
    sum.fill(0);
    degree.fill(0);
    for (let index = 0; index < indices.length; index += 3) {
      const a = indices[index] as number;
      const b = indices[index + 1] as number;
      const c = indices[index + 2] as number;
      accumulate(a, b);
      accumulate(b, c);
      accumulate(c, a);
    }
    for (let v = 0; v < count; v += 1) {
      const n = degree[v] as number;
      if (n === 0) continue;
      for (let axis = 0; axis < 3; axis += 1) {
        const p = positions[v * 3 + axis] as number;
        positions[v * 3 + axis] = p + ((sum[v * 3 + axis] as number) / n - p) * factor;
      }
    }
  };
  const accumulate = (a: number, b: number): void => {
    // Each undirected edge appears once per adjacent triangle; counting both
    // directions keeps the stencil symmetric on a closed manifold.
    sum[a * 3] = (sum[a * 3] as number) + (positions[b * 3] as number);
    sum[a * 3 + 1] = (sum[a * 3 + 1] as number) + (positions[b * 3 + 1] as number);
    sum[a * 3 + 2] = (sum[a * 3 + 2] as number) + (positions[b * 3 + 2] as number);
    degree[a] = (degree[a] as number) + 1;
    sum[b * 3] = (sum[b * 3] as number) + (positions[a * 3] as number);
    sum[b * 3 + 1] = (sum[b * 3 + 1] as number) + (positions[a * 3 + 1] as number);
    sum[b * 3 + 2] = (sum[b * 3 + 2] as number) + (positions[a * 3 + 2] as number);
    degree[b] = (degree[b] as number) + 1;
  };
  for (let pass = 0; pass < passes; pass += 1) {
    step(0.5);
    step(-0.53);
  }
}

/** Area-weighted vertex normals. */
export function computeNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let index = 0; index < indices.length; index += 3) {
    const a = (indices[index] as number) * 3;
    const b = (indices[index + 1] as number) * 3;
    const c = (indices[index + 2] as number) * 3;
    const abx = (positions[b] as number) - (positions[a] as number);
    const aby = (positions[b + 1] as number) - (positions[a + 1] as number);
    const abz = (positions[b + 2] as number) - (positions[a + 2] as number);
    const acx = (positions[c] as number) - (positions[a] as number);
    const acy = (positions[c + 1] as number) - (positions[a + 1] as number);
    const acz = (positions[c + 2] as number) - (positions[a + 2] as number);
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const v of [a, b, c]) {
      normals[v] = (normals[v] as number) + nx;
      normals[v + 1] = (normals[v + 1] as number) + ny;
      normals[v + 2] = (normals[v + 2] as number) + nz;
    }
  }
  for (let v = 0; v < normals.length; v += 3) {
    const length = Math.hypot(normals[v] as number, normals[v + 1] as number, normals[v + 2] as number) || 1;
    normals[v] = (normals[v] as number) / length;
    normals[v + 1] = (normals[v + 1] as number) / length;
    normals[v + 2] = (normals[v + 2] as number) / length;
  }
  return normals;
}
