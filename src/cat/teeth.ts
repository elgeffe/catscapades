import * as THREE from "three";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import { SKIN_SURFACE } from "../creature/fur";
import type { SkinColor } from "../creature/skin-color";
import type { CatAnatomy, Tooth } from "./anatomy";

/**
 * Teeth: fangs, incisors and a few cheek teeth.
 *
 * The upper ones ride on the head and the lower ones on the jaw. With the
 * mouth shut each is buried in the flesh opposite, so they only show in a
 * meow or a yawn, or round something being carried.
 *
 * Each tooth wears its gum as far up as the anatomy says the gum goes, and
 * is enamel from there on. The gum on a tooth is made to look like the skin
 * it rises from: the same colour, the same dull surface, and lit as if it
 * faced the same way.
 */

const SIDES = 8;
// Where the rings of enamel are, from the edge of the gum to just short of the tip.
const ENAMEL_RINGS = [0, 0.3, 0.56, 0.78, 0.93];
const ENAMEL = 0xf7f3e6;
// Enamel is a little stained where it leaves the gum.
const ENAMEL_AT_GUM = 0xe6d8b6;

/** The teeth of one jaw as one mesh's worth of triangles, in rest space. */
export interface ToothRow {
  readonly positions: number[];
  readonly normals: number[];
  readonly colors: number[];
  /** The triangles of gum, and then those of enamel. */
  readonly indices: number[];
  /** How many of `indices` are gum. */
  readonly gumCount: number;
  /** For each vertex, whether it is bare enamel and not gum. */
  readonly enamel: boolean[];
}

/**
 * Builds a row of teeth where the anatomy stands them.
 *
 * @param gum how far a point of a tooth is from the edge of its gum, above zero under the gum
 * @param skin the colour of the skin beside a point of a tooth's gum
 */
export function buildToothRow(teeth: readonly Tooth[], gum: (x: number, y: number, z: number) => number, skin: SkinColor): ToothRow {
  const positions: number[] = [];
  const colors: number[] = [];
  const gumIndices: number[] = [];
  const enamelIndices: number[] = [];
  const enamel: boolean[] = [];
  /** For each vertex, the tooth it belongs to. */
  const owner: number[] = [];
  const white = new THREE.Color().setHex(ENAMEL, THREE.SRGBColorSpace);
  const stained = new THREE.Color().setHex(ENAMEL_AT_GUM, THREE.SRGBColorSpace);
  const shade = new THREE.Color();
  const root = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const along = new THREE.Vector3();
  const across = new THREE.Vector3();
  const spot = new THREE.Vector3();

  teeth.forEach((tooth, number) => {
    const start = positions.length / 3;
    root.fromArray(tooth.root);
    axis.fromArray(tooth.tip).sub(root);
    // Across the jaw is the cat's left and right; along it is square to that and to the tooth.
    along.set(1, 0, 0).cross(axis).normalize();
    across.crossVectors(axis, along).normalize();
    /** The place `t` of the way up the tooth, on the side of it that `corner` names. */
    const place = (t: number, corner: number): THREE.Vector3 => {
      const angle = (corner / SIDES) * Math.PI * 2;
      const swell = Math.pow(Math.max(0, 1 - Math.pow(t, tooth.blunt)), 1 / tooth.blunt);
      return spot.copy(root)
        .addScaledVector(axis, t)
        .addScaledVector(along, Math.cos(angle) * tooth.radius[1] * swell)
        .addScaledVector(across, Math.sin(angle) * tooth.radius[0] * swell);
    };
    const push = (t: number, corner: number, color: THREE.Color, bare: boolean): void => {
      const at = place(t, corner);
      positions.push(at.x, at.y, at.z);
      colors.push(color.r, color.g, color.b);
      enamel.push(bare);
      owner.push(number);
    };
    // The gum does not end at one height all round a tooth that stands on a
    // slope, so each side finds its own edge.
    const edge: number[] = [];
    for (let corner = 0; corner < SIDES; corner += 1) {
      const STEPS = 20;
      let under = 0;
      let bare = 1;
      for (let step = 1; step <= STEPS; step += 1) {
        const at = place(step / STEPS, corner);
        if (gum(at.x, at.y, at.z) > 0) continue;
        under = (step - 1) / STEPS;
        bare = step / STEPS;
        break;
      }
      for (let pass = 0; pass < 12 && bare < 1; pass += 1) {
        const middle = (under + bare) / 2;
        const at = place(middle, corner);
        if (gum(at.x, at.y, at.z) > 0) under = middle;
        else bare = middle;
      }
      edge.push(bare);
    }
    // Root, then the gum's edge twice over, once in gum and once in enamel, so
    // that the colour changes on a line and not across a triangle. Each side
    // is the colour of the skin its edge is nearest.
    const pinks: THREE.Color[] = [];
    for (let corner = 0; corner < SIDES; corner += 1) {
      const at = place(edge[corner] as number, corner);
      const pink = new THREE.Color();
      skin(at.x, at.y, at.z, pink);
      pinks.push(pink);
    }
    for (let corner = 0; corner < SIDES; corner += 1) push(0, corner, pinks[corner] as THREE.Color, false);
    for (let corner = 0; corner < SIDES; corner += 1) push(edge[corner] as number, corner, pinks[corner] as THREE.Color, false);
    for (const ring of ENAMEL_RINGS) {
      shade.copy(stained).lerp(white, Math.min(1, ring * 3));
      for (let corner = 0; corner < SIDES; corner += 1) {
        const from = edge[corner] as number;
        push(from + (1 - from) * (0.02 + 0.98 * ring), corner, shade, true);
      }
    }
    spot.copy(root).add(axis);
    positions.push(spot.x, spot.y, spot.z);
    colors.push(white.r, white.g, white.b);
    enamel.push(true);
    owner.push(number);

    const rings = ENAMEL_RINGS.length + 2;
    const apex = start + rings * SIDES;
    for (let ring = 0; ring < rings; ring += 1) {
      // The first band is gum. The sliver after it, where gum gives way to enamel, goes with the gum.
      const indices = ring < 2 ? gumIndices : enamelIndices;
      for (let corner = 0; corner < SIDES; corner += 1) {
        const a = start + ring * SIDES + corner;
        const b = start + ring * SIDES + ((corner + 1) % SIDES);
        if (ring === rings - 1) indices.push(a, b, apex);
        else indices.push(a, b, b + SIDES, a, b + SIDES, a + SIDES);
      }
    }
  });

  const indices = [...gumIndices, ...enamelIndices];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = Array.from(geometry.getAttribute("normal").array as Float32Array);
  geometry.dispose();
  // Gum faces the way its tooth points, as the gum round the tooth does: so
  // the light falls on both alike and the one cannot be told from the other.
  for (let vertex = 0; vertex < enamel.length; vertex += 1) {
    if (enamel[vertex]) continue;
    const tooth = teeth[owner[vertex] as number] as Tooth;
    axis.fromArray(tooth.tip).sub(root.fromArray(tooth.root)).normalize();
    normals[vertex * 3] = axis.x;
    normals[vertex * 3 + 1] = axis.y;
    normals[vertex * 3 + 2] = axis.z;
  }
  return { positions, normals, colors, indices, gumCount: gumIndices.length, enamel };
}

export class CatTeeth {
  readonly upper: THREE.Mesh;
  readonly lower: THREE.Mesh;
  // Gum first, then enamel, as the triangles of each row are grouped.
  private readonly materials: THREE.Material[];
  private readonly teeth: CatAnatomy["landmarks"]["teeth"];

  /** @param skin the colour the cat's skin is drawn in nearest a place in rest space */
  constructor(skeleton: CreatureSkeleton, anatomy: CatAnatomy, skin: SkinColor) {
    this.materials = [
      new THREE.MeshPhysicalMaterial({ vertexColors: true, ...SKIN_SURFACE }),
      // Enamel is wet and hard, and catches the light where gum and fur do not.
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0 }),
    ];
    this.teeth = anatomy.landmarks.teeth;
    this.upper = mesh("upper teeth", this.row(true, skin), skeleton.rest("head"), this.materials);
    this.lower = mesh("lower teeth", this.row(false, skin), skeleton.rest("jaw"), this.materials);
    skeleton.bone("head").add(this.upper);
    skeleton.bone("jaw").add(this.lower);
  }

  private row(upper: boolean, skin: SkinColor): ToothRow {
    const teeth = this.teeth;
    return buildToothRow(upper ? teeth.upper : teeth.lower, (x, y, z) => teeth.gum(upper, x, y, z), skin);
  }

  /**
   * Colours the gums again from the skin beside them, for when that skin has
   * changed colour. The teeth stand where they stood: only their colours are
   * taken from the rows built afresh.
   */
  setSkin(skin: SkinColor): void {
    for (const [made, upper] of [[this.upper, true], [this.lower, false]] as const) {
      const colors = made.geometry.getAttribute("color");
      (colors.array as Float32Array).set(this.row(upper, skin).colors);
      colors.needsUpdate = true;
    }
  }

  /** Draws the gum on the teeth some other way, for when the skin it has to match is. */
  setGumMaterial(material: THREE.Material): void {
    this.materials[0]?.dispose();
    this.materials[0] = material;
  }

  dispose(): void {
    this.upper.geometry.dispose();
    this.lower.geometry.dispose();
    for (const material of this.materials) material.dispose();
  }
}

/** A row of teeth as a mesh, placed relative to the bone that carries it. */
function mesh(name: string, row: ToothRow, bone: THREE.Vector3, materials: THREE.Material[]): THREE.Mesh {
  const positions = new Float32Array(row.positions);
  for (let index = 0; index < positions.length; index += 3) {
    positions[index] = (positions[index] as number) - bone.x;
    positions[index + 1] = (positions[index + 1] as number) - bone.y;
    positions[index + 2] = (positions[index + 2] as number) - bone.z;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(row.normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(row.colors, 3));
  geometry.setIndex(row.indices);
  geometry.addGroup(0, row.gumCount, 0);
  geometry.addGroup(row.gumCount, row.indices.length - row.gumCount, 1);
  const made = new THREE.Mesh(geometry, materials);
  made.name = name;
  made.castShadow = false;
  made.receiveShadow = true;
  made.frustumCulled = false;
  return made;
}
