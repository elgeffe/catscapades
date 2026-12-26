import * as THREE from "three";
import { clamp01, fbm3, lerp, smoothstep } from "../core/math";
import type { SdfShape } from "../creature/sdf";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import { HumanRegion, type HumanAnatomy } from "./human-anatomy";
import type { HatStyle, Look } from "./look";

/**
 * What is worn on top of the clothes somebody is grown in: aprons, the tails
 * of coats, skirts and hats. A piece of cloth is laid round the body a
 * finger's breadth clear of it, and then goes where the body goes.
 */

interface Drape {
  /** Height of the top edge and the bottom one, metres. */
  readonly top: number;
  readonly bottom: number;
  /** How far round to either side of the front it reaches at a given height, radians; and where the middle of it is. */
  readonly reach: (y: number) => number;
  readonly behind?: boolean;
  readonly off: number;
  /** How much wider it gets below the hips, metres out for each metre down. */
  readonly flare: number;
  readonly folds: number;
}

const cloths = new Map<string, THREE.BufferGeometry>();

const MELT = 0.012;

/** How far out from the middle line the body is, looking from the outside in: clothes and all, but not the arms. */
function girthAt(shapes: readonly SdfShape[], y: number, angle: number, off: number): number {
  const dx = Math.sin(angle);
  const dz = Math.cos(angle);
  let r = 0.42;
  for (let step = 0; step < 24; step += 1) {
    // The parts are melted into one another when they are grown, and fuller where they meet than any one of them.
    let near = 0;
    for (const shape of shapes) near += Math.exp(-shape.distance(dx * r, y, dz * r) / MELT);
    near = -MELT * Math.log(near + 1e-30);
    if (near - off < 0.0008) break;
    r -= Math.max(0.0008, (near - off) * 0.75);
    if (r < 0.03) return 0.03;
  }
  return r;
}

function drape(key: string, plan: Drape, anatomy: HumanAnatomy, skeleton: CreatureSkeleton): THREE.BufferGeometry {
  const had = cloths.get(key);
  if (had) return had;
  const shapes = anatomy.parts.filter((part) => !part.subtract && part.region !== HumanRegion.SLEEVE && part.region !== HumanRegion.SKIN && !part.name.startsWith("shoulder") && !part.name.startsWith("shin")).map((part) => part.shape);
  const rows = Math.max(10, Math.round((plan.top - plan.bottom) / 0.022));
  const columns = 56;
  const positions: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const bone = (name: string): number => skeleton.index(name);
  const [pelvis, spine, chest, thighL, thighR] = [bone("pelvis"), bone("spine"), bone("chest"), bone("thigh.L"), bone("thigh.R")];
  // Below the hips it hangs from them, and does not go in between the legs.
  const hang = 0.9;
  // Cloth that has gone out over a belly hangs from there: it does not follow it back in.
  const out = new Float32Array(columns + 1);
  for (let row = 0; row <= rows; row += 1) {
    const y = lerp(plan.top, plan.bottom, row / rows);
    const reach = plan.reach(y);
    for (let column = 0; column <= columns; column += 1) {
      const t = (column / columns) * 2 - 1;
      const angle = t * reach + (plan.behind ? Math.PI : 0);
      const below = Math.max(0, hang - y);
      let r = girthAt(shapes, Math.max(y, hang), angle, plan.off);
      r = Math.max(r, (out[column] as number) - 0.0035);
      out[column] = r;
      const fall = smoothstep(0, 0.12, below);
      r += below * plan.flare + fall * plan.folds * (0.5 + 0.5 * Math.sin(angle * 11 + 1.5 * Math.sin(angle * 3))) * clamp01(below / 0.3);
      r += 0.004 * (fbm3(Math.sin(angle) * 3, y * 7, Math.cos(angle) * 3, 2, 7) - 0.5);
      // The hem is turned up, which is as thick as it looks.
      if (row === rows || column === 0 || column === columns) r += 0.001;
      const x = Math.sin(angle) * r;
      positions.push(x, y, Math.cos(angle) * r);
      uvs.push(column / columns, row / rows);
      const up = clamp01((y - 0.95) / 0.31);
      if (y >= 0.95) {
        const low = up < 0.5;
        skinIndex.push(low ? pelvis : spine, low ? spine : chest, 0, 0);
        const w = low ? up * 2 : up * 2 - 1;
        skinWeight.push(1 - w, w, 0, 0);
      } else {
        const leg = smoothstep(0.93, 0.62, y) * 0.92;
        const left = smoothstep(-0.075, 0.075, x);
        skinIndex.push(pelvis, thighL, thighR, 0);
        skinWeight.push(1 - leg, leg * left, leg * (1 - left), 0);
      }
    }
  }
  const across = columns + 1;
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const a = row * across + column;
    indices.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
  }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  cloth.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  cloth.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  cloth.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  cloth.setIndex(indices);
  cloth.computeVertexNormals();
  cloths.set(key, cloth);
  return cloth;
}

const material = (colour: number, roughness = 0.92): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: colour, roughness, side: THREE.DoubleSide });

/** Everything somebody has on over what they were grown in, ready to be added beside them. `trousers` is what colour a skirt is. */
export function overclothes(look: Look, anatomy: HumanAnatomy, skeleton: CreatureSkeleton, top: number, trousers: number): THREE.SkinnedMesh[] {
  const worn: THREE.SkinnedMesh[] = [];
  // Whoever is a different shape needs another cut of the same thing.
  const cut = `${look.girth}:${look.belly}:${look.bust}:${look.neck}`;
  const wear = (name: string, plan: Drape, colour: number, roughness?: number): void => {
    const mesh = new THREE.SkinnedMesh(drape(`${name}:${cut}`, plan, anatomy, skeleton), material(colour, roughness));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton.skeleton, new THREE.Matrix4());
    worn.push(mesh);
  };
  const all = (): number => Math.PI;
  if (look.legs === "skirt") wear("skirt", { top: 1.0, bottom: 0.5, reach: all, off: 0.006, flare: 0.16, folds: 0.018 }, trousers);
  switch (look.over) {
    case "apron":
      wear("apron", { top: 1.335, bottom: 0.56, reach: (y) => lerp(1.45, 0.74, smoothstep(1.0, 1.09, y)) - 0.12 * smoothstep(1.2, 1.335, y), off: 0.009, flare: 0.07, folds: 0.008 }, look.overColour, 0.8);
      wear("ties", { top: 1.035, bottom: 1.012, reach: all, off: 0.0125, flare: 0, folds: 0 }, look.overColour, 0.8);
      break;
    case "coat":
      wear("coat", { top: 1.02, bottom: 0.64, reach: () => 3.06, behind: true, off: look.legs === "skirt" ? 0.016 : 0.008, flare: look.legs === "skirt" ? 0.175 : 0.13, folds: look.legs === "skirt" ? 0.018 : 0.01 }, top);
      break;
    case "robe":
      wear("robe", { top: 1.03, bottom: 0.38, reach: () => 3.12, behind: true, off: 0.009, flare: 0.1, folds: 0.014 }, top);
      wear("sash", { top: 1.06, bottom: 1.015, reach: all, off: 0.014, flare: 0, folds: 0 }, look.accent);
      break;
    default:
      break;
  }
  if (look.over === "apron") worn.push(strap(look, anatomy, skeleton));
  return worn;
}

/** The loop of an apron, from one corner of the bib round the back of the neck to the other. */
function strap(look: Look, anatomy: HumanAnatomy, skeleton: CreatureSkeleton): THREE.SkinnedMesh {
  const shapes = anatomy.parts.filter((part) => part.region === HumanRegion.TOP).map((part) => part.shape);
  const over = (x: number, y: number, back: boolean): THREE.Vector3 => {
    // Down on to the shoulder, or in from the front or the back.
    let z = back ? -0.2 : 0.24;
    for (let step = 0; step < 30; step += 1) {
      let near = Infinity;
      for (const shape of shapes) near = Math.min(near, shape.distance(x, y, z));
      if (near < 0.007) break;
      z += (back ? 1 : -1) * (near - 0.006) * 0.8;
      if (back ? z > -0.02 : z < 0.02) break;
    }
    return new THREE.Vector3(x, y, z);
  };
  const half = [over(0.082, 1.325, false), over(0.079, 1.37, false), over(0.074, 1.405, false), new THREE.Vector3(0.0735, 1.446, 0.012), new THREE.Vector3(0.062, 1.45, -0.042), new THREE.Vector3(0.03, 1.447, -0.07)];
  const points = [...half, ...half.slice().reverse().map((point) => new THREE.Vector3(-point.x, point.y, point.z))];
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, 0.0048, 6);
  const count = tube.getAttribute("position").count;
  const index = new Uint16Array(count * 4).fill(skeleton.index("chest"));
  const weight = new Float32Array(count * 4);
  for (let at = 0; at < count; at += 1) weight[at * 4] = 1;
  tube.setAttribute("skinIndex", new THREE.BufferAttribute(index, 4));
  tube.setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4));
  const mesh = new THREE.SkinnedMesh(tube, material(look.overColour));
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.bind(skeleton.skeleton, new THREE.Matrix4());
  return mesh;
}

/** Heights and radii, from the brim up, spun round the head and squeezed to its shape. */
function spun(profile: readonly (readonly [radius: number, y: number])[], shape: (point: THREE.Vector3) => void = () => undefined): THREE.BufferGeometry {
  const lathe = new THREE.LatheGeometry(profile.map(([radius, y]) => new THREE.Vector2(radius, y)), 48);
  const position = lathe.getAttribute("position");
  const point = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index);
    // A head is longer than it is broad.
    point.z *= 1.09;
    shape(point);
    position.setXYZ(index, point.x, point.y, point.z);
  }
  lathe.computeVertexNormals();
  return lathe;
}

/** The peak of a cap: a tongue of stiff cloth out over the eyes. */
function peak(long: number, y: number, droop: number): THREE.BufferGeometry {
  const shape = new THREE.CylinderGeometry(0.104, 0.104, 0.004, 40, 6, false, -1.15, 2.3);
  shape.deleteAttribute("uv");
  const sheet = new THREE.PlaneGeometry(2, 1, 28, 8);
  const position = sheet.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) {
    const a = position.getX(index) * 1.12;
    const t = position.getY(index) + 0.5;
    const out = 0.1 + t * long * Math.pow(Math.cos(a * 1.25), 0.6);
    position.setXYZ(index, Math.sin(a) * out * 1.0, y - droop * t * t - 0.018 * (1 - Math.cos(a)) , Math.cos(a) * out * 1.12);
  }
  sheet.computeVertexNormals();
  shape.dispose();
  return sheet;
}

const hats = new Map<string, readonly (readonly [THREE.BufferGeometry, "main" | "band"])[]>();

/** Where a hat sits: its middle, at the height of the band. */
const HAT_AT = new THREE.Vector3(0, 1.638, -0.014);

export function hat(style: HatStyle, colour: number, band: number): THREE.Group {
  let pieces = hats.get(style);
  if (!pieces) hats.set(style, (pieces = cutHat(style)));
  const group = new THREE.Group();
  const main = material(colour);
  const other = material(band);
  for (const [geometry, which] of pieces) {
    const mesh = new THREE.Mesh(geometry, which === "main" ? main : other);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.position.copy(HAT_AT);
  // A brim is worn tipped back, to see out from under.
  if (style === "sun" || style === "ranger") group.rotation.x = -0.13;
  return group;
}

function cutHat(style: HatStyle): readonly (readonly [THREE.BufferGeometry, "main" | "band"])[] {
  const dome = (radius: number, high: number, from = 0): (readonly [number, number])[] => {
    const profile: (readonly [number, number])[] = [];
    for (let step = 0; step <= 14; step += 1) {
      const a = (step / 14) * Math.PI * 0.5;
      profile.push([Math.cos(a) * radius + 0.0001, from + Math.sin(a) * high]);
    }
    return profile;
  };
  switch (style) {
    case "beanie":
      return [
        [spun(dome(0.111, 0.108, 0.01), (p) => { p.multiplyScalar(1 + 0.012 * Math.sin(Math.atan2(p.x, p.z) * 40) * (1 - p.y / 0.13)); }), "main"],
        [spun([[0.108, -0.026], [0.1165, -0.024], [0.119, 0.0], [0.1165, 0.022], [0.108, 0.024]], (p) => { const r = 1 + 0.014 * Math.sin(Math.atan2(p.x, p.z) * 48); p.x *= r; p.z *= r; }), "band"],
        [new THREE.IcosahedronGeometry(0.024, 3).translate(0, 0.13, 0), "band"],
      ];
    case "cap":
      return [[spun(dome(0.112, 0.1, -0.012)), "main"], [peak(0.078, -0.008, 0.016), "main"], [new THREE.SphereGeometry(0.008, 12, 8).translate(0, 0.09, 0), "band"]];
    case "flat":
      return [
        [spun([[0.106, -0.012], [0.116, 0.004], [0.13, 0.024], [0.126, 0.044], [0.09, 0.062], [0.045, 0.07], [0.0001, 0.071]], (p) => {
          // Pulled forward and down on to the peak.
          const ahead = smoothstep(-0.05, 0.13, p.z);
          p.y -= ahead * Math.max(0, p.y) * 0.62;
          p.z += 0.016 * smoothstep(0.01, 0.05, p.y);
        }), "main"],
        [peak(0.045, -0.004, 0.012), "main"],
      ];
    case "peaked":
      return [
        [spun([[0.109, -0.012], [0.111, 0.018], [0.132, 0.046], [0.136, 0.054], [0.126, 0.063], [0.0001, 0.07]], (p) => { p.y += 0.016 * smoothstep(0, 0.13, p.z) * smoothstep(0.02, 0.05, p.y); }), "main"],
        [spun([[0.1115, -0.013], [0.1135, 0.0], [0.1135, 0.016]]), "band"],
        [peak(0.052, -0.01, 0.026), "main"],
      ];
    case "chef":
      return [[spun([[0.108, -0.02], [0.111, 0.045], [0.113, 0.05], [0.136, 0.085], [0.142, 0.118], [0.122, 0.146], [0.07, 0.158], [0.0001, 0.158]], (p) => {
        const puff = smoothstep(0.045, 0.09, p.y);
        const r = 1 + 0.045 * puff * Math.sin(Math.atan2(p.x, p.z) * 13);
        p.x *= r;
        p.z *= r;
      }), "main"]];
    case "ranger":
    case "sun": {
      const wide = style === "sun" ? 0.215 : 0.18;
      const wave = style === "sun" ? 0.012 : 0.003;
      return [
        [spun([[wide, -0.012], [wide * 0.8, -0.008], [0.122, -0.004], [0.111, 0.004], [0.108, 0.05], [0.101, 0.09], [0.075, 0.108], [0.0001, 0.104]], (p) => {
          const a = Math.atan2(p.x, p.z);
          const out = smoothstep(0.12, wide, Math.hypot(p.x, p.z));
          p.y += out * (wave * Math.sin(a * 3 + 0.8) - (style === "sun" ? 0.024 - 0.016 * Math.cos(a) : 0.004));
          // Pinched at the front.
          if (p.y > 0.05) p.x *= 1 - 0.2 * smoothstep(0, 0.1, p.z) * smoothstep(0.05, 0.1, p.y);
        }), "main"],
        [spun([[0.1135, 0.002], [0.1125, 0.014], [0.1112, 0.03]]), "band"],
      ];
    }
  }
}
