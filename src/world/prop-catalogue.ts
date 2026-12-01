import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ShapeSpec } from "../physics/physics";

/**
 * Everything in the house that is not nailed down.
 *
 * A prop is a little mesh, the collision shapes that stand in for it, and a
 * few facts the game cares about: how heavy it is, whether it smashes, what
 * it sounds like when it lands and whether a cat can carry it off.
 */

export type PropSound = "ceramic" | "glass" | "wood" | "soft" | "metal" | "plastic" | "paper";

export interface PropSpec {
  readonly shapes: readonly ShapeSpec[];
  readonly mass: number;
  readonly friction?: number;
  readonly restitution?: number;
  readonly linearDamping?: number;
  readonly angularDamping?: number;
  /** Small or thin: needs continuous collision so it cannot tunnel through a table top. */
  readonly ccd?: boolean;
  /** Speed of impact, m/s, at which it shatters. Leave out for things that do not break. */
  readonly fragile?: number;
  /** Mouth-sized: where the cat's teeth go, relative to the origin. */
  readonly carry?: readonly [number, number, number];
  /** How much noise it makes landing at 3 m/s, 0..1. */
  readonly loudness: number;
  readonly sound: PropSound;
  /** Holds a liquid of this colour, which spills when it tips over. */
  readonly liquid?: number;
  /** Rough size, for working out what a paw can reach. */
  readonly radius: number;
  build(tint: number): THREE.Object3D;
  readonly tint: number;
}

const materials = new Map<string, THREE.Material>();

function material(kind: "ceramic" | "matte" | "metal" | "plastic" | "glass" | "fabric" | "liquid" | "glow", tint: number): THREE.Material {
  const key = `${kind}:${tint}`;
  let found = materials.get(key);
  if (found) return found;
  switch (kind) {
    case "ceramic":
      found = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.2 });
      break;
    case "metal":
      found = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.3, metalness: 0.9 });
      break;
    case "plastic":
      found = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.45 });
      break;
    case "glass":
      found = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.03, transparent: true, opacity: 0.28, depthWrite: false, envMapIntensity: 1.8 });
      break;
    case "fabric":
      found = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.97 });
      break;
    case "liquid":
      found = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.05, transparent: true, opacity: 0.7, depthWrite: false });
      break;
    case "glow":
      found = new THREE.MeshBasicMaterial({ color: tint });
      break;
    default:
      found = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.85 });
      break;
  }
  materials.set(key, found);
  return found;
}

function mesh(geometry: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const result = new THREE.Mesh(geometry, mat);
  result.position.set(x, y, z);
  result.castShadow = !(mat.transparent ?? false);
  result.receiveShadow = true;
  return result;
}

function group(...children: THREE.Object3D[]): THREE.Group {
  const result = new THREE.Group();
  result.add(...children);
  return result;
}

/** A solid of revolution from a profile of [radius, height] points. */
function lathe(profile: readonly (readonly [number, number])[], segments = 24): THREE.LatheGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

/** A hollow vessel: walls of `wall` thickness, open at the top. Origin at mid-height. */
function vessel(radiusBottom: number, radiusTop: number, height: number, wall: number, segments = 24, belly = 0): THREE.LatheGeometry {
  const h = height / 2;
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  const steps = 8;
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const r = radiusBottom + (radiusTop - radiusBottom) * t + Math.sin(Math.PI * t) * belly;
    outer.push([r, -h + height * t]);
    inner.push([Math.max(0.002, r - wall), -h + wall + (height - wall) * t]);
  }
  return lathe([[0, -h], ...outer, ...inner.reverse(), [0, -h + wall]], segments);
}

const box = (x: number, y: number, z: number, round = 0): THREE.BufferGeometry =>
  round > 0 ? new RoundedBoxGeometry(x, y, z, 2, Math.min(round, x / 2 - 1e-4, y / 2 - 1e-4, z / 2 - 1e-4)) : new THREE.BoxGeometry(x, y, z);

const cyl = (half: number, radius: number): ShapeSpec => ({ type: "cylinder", halfHeight: half, radius });
const cube = (x: number, y: number, z: number, offset?: readonly [number, number, number]): ShapeSpec => ({ type: "box", half: [x / 2, y / 2, z / 2], offset });

export const PROPS = {
  mug: {
    // The handle is solid too: a mug on its side rolls as far as its handle and stops there.
    shapes: [cyl(0.047, 0.041), { type: "box", half: [0.016, 0.026, 0.007], offset: [0.057, 0, 0], share: 0.06 }],
    mass: 0.3,
    fragile: 3.5,
    loudness: 0.55,
    sound: "ceramic",
    liquid: 0x4a2c1a,
    radius: 0.05,
    tint: 0xd9573f,
    build(tint) {
      const handle = mesh(new THREE.TorusGeometry(0.026, 0.007, 8, 16, Math.PI), material("ceramic", tint), 0.04, 0, 0);
      handle.rotation.z = -Math.PI / 2;
      const coffee = mesh(new THREE.CircleGeometry(0.034, 20), material("matte", 0x3b2314), 0, 0.03, 0);
      coffee.rotation.x = -Math.PI / 2;
      coffee.name = "liquid";
      return group(mesh(vessel(0.036, 0.041, 0.094, 0.005), material("ceramic", tint)), handle, coffee);
    },
  },
  glass: {
    shapes: [cyl(0.057, 0.034)],
    mass: 0.25,
    fragile: 3,
    loudness: 0.6,
    sound: "glass",
    liquid: 0x9cc9e8,
    radius: 0.04,
    tint: 0xe8f6ff,
    ccd: true,
    build(tint) {
      const water = mesh(new THREE.CylinderGeometry(0.029, 0.025, 0.07, 20), material("liquid", 0x9cc9e8), 0, -0.014, 0);
      water.name = "liquid";
      return group(mesh(vessel(0.028, 0.034, 0.114, 0.003, 24), material("glass", tint)), water);
    },
  },
  vase: {
    shapes: [cyl(0.13, 0.062)],
    mass: 0.9,
    fragile: 2.8,
    loudness: 0.85,
    sound: "ceramic",
    liquid: 0x9cc9e8,
    radius: 0.09,
    tint: 0x3d6f8e,
    build(tint) {
      const body = mesh(vessel(0.045, 0.036, 0.26, 0.006, 28, 0.03), material("ceramic", tint));
      const stems = new THREE.Group();
      const petals = [0xf2c14e, 0xe8684a, 0xf5f0e6, 0xd96c9d, 0xf2c14e];
      for (let index = 0; index < 5; index += 1) {
        const angle = (index / 5) * Math.PI * 2 + 0.4;
        const lean = 0.16 + (index % 2) * 0.08;
        const height = 0.3 + (index % 3) * 0.045;
        const stem = mesh(new THREE.CylinderGeometry(0.003, 0.003, height, 5), material("matte", 0x4f7a45), 0, 0, 0);
        stem.position.set(Math.sin(angle) * lean * height * 0.5, 0.05 + height / 2, Math.cos(angle) * lean * height * 0.5);
        stem.rotation.set(Math.cos(angle) * lean, 0, -Math.sin(angle) * lean);
        const flower = mesh(new THREE.IcosahedronGeometry(0.026, 1), material("matte", petals[index] as number));
        flower.position.set(Math.sin(angle) * lean * height, 0.05 + height, Math.cos(angle) * lean * height);
        flower.scale.y = 0.6;
        stems.add(stem, flower);
      }
      return group(body, stems);
    },
  },
  plate: {
    shapes: [cyl(0.011, 0.11)],
    mass: 0.35,
    fragile: 3,
    loudness: 0.7,
    sound: "ceramic",
    radius: 0.11,
    tint: 0xf4f1ea,
    ccd: true,
    build(tint) {
      return mesh(lathe([[0, -0.01], [0.07, -0.01], [0.11, 0.008], [0.108, 0.012], [0.068, -0.003], [0, -0.003]], 28), material("ceramic", tint));
    },
  },
  bowl: {
    shapes: [cyl(0.04, 0.12)],
    mass: 0.6,
    fragile: 3.2,
    loudness: 0.7,
    sound: "ceramic",
    radius: 0.12,
    tint: 0xe9e2d2,
    build(tint) {
      return mesh(lathe([[0, -0.04], [0.05, -0.04], [0.1, 0.0], [0.12, 0.04], [0.114, 0.04], [0.095, 0.0], [0.045, -0.032], [0, -0.032]], 28), material("ceramic", tint));
    },
  },
  apple: {
    shapes: [{ type: "ball", radius: 0.037 }],
    mass: 0.16,
    restitution: 0.3,
    angularDamping: 0.6,
    loudness: 0.18,
    sound: "soft",
    radius: 0.037,
    tint: 0xc8372d,
    carry: [0, 0, 0],
    build(tint) {
      const fruit = mesh(new THREE.SphereGeometry(0.037, 18, 14), material("plastic", tint));
      fruit.scale.y = 0.92;
      return group(fruit, mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.016, 5), material("matte", 0x5a4230), 0, 0.036, 0));
    },
  },
  orange: {
    shapes: [{ type: "ball", radius: 0.04 }],
    mass: 0.18,
    restitution: 0.3,
    angularDamping: 0.6,
    loudness: 0.18,
    sound: "soft",
    radius: 0.04,
    tint: 0xee8a2c,
    build(tint) {
      return mesh(new THREE.SphereGeometry(0.04, 18, 14), material("matte", tint));
    },
  },
  book: {
    shapes: [cube(0.15, 0.032, 0.21)],
    mass: 0.4,
    loudness: 0.5,
    sound: "paper",
    radius: 0.12,
    tint: 0x2f4858,
    build(tint) {
      return group(
        mesh(box(0.15, 0.032, 0.21, 0.003), material("matte", tint)),
        mesh(box(0.14, 0.024, 0.2), material("matte", 0xf1ead9), 0.006, 0, 0),
      );
    },
  },
  magazine: {
    shapes: [cube(0.21, 0.008, 0.28)],
    mass: 0.15,
    friction: 0.8,
    loudness: 0.2,
    sound: "paper",
    radius: 0.16,
    tint: 0xd96c5b,
    ccd: true,
    build(tint) {
      return group(
        mesh(box(0.21, 0.008, 0.28), material("plastic", 0xf3efe6)),
        mesh(box(0.19, 0.001, 0.12), material("matte", tint), 0, 0.0046, -0.06),
        mesh(box(0.19, 0.001, 0.03), material("matte", 0x33363b), 0, 0.0046, 0.08),
      );
    },
  },
  remote: {
    shapes: [cube(0.045, 0.02, 0.16)],
    mass: 0.12,
    loudness: 0.35,
    sound: "plastic",
    radius: 0.08,
    tint: 0x26282c,
    carry: [0, 0, 0.03],
    ccd: true,
    build(tint) {
      const buttons = new THREE.Group();
      for (let row = 0; row < 4; row += 1) {
        for (let column = 0; column < 2; column += 1) {
          buttons.add(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.003, 8), material("plastic", row === 0 && column === 0 ? 0xc8372d : 0x8a8f96), -0.009 + column * 0.018, 0.0105, -0.05 + row * 0.024));
        }
      }
      return group(mesh(box(0.045, 0.02, 0.16, 0.007), material("plastic", tint)), buttons);
    },
  },
  phone: {
    shapes: [cube(0.072, 0.009, 0.15)],
    mass: 0.18,
    loudness: 0.4,
    sound: "plastic",
    radius: 0.08,
    tint: 0x1b1c1f,
    ccd: true,
    build(tint) {
      return group(mesh(box(0.072, 0.009, 0.15, 0.004), material("plastic", tint)), mesh(box(0.066, 0.001, 0.142), material("ceramic", 0x0d1016), 0, 0.005, 0));
    },
  },
  frame: {
    shapes: [cube(0.14, 0.18, 0.05)],
    mass: 0.3,
    fragile: 3.1,
    loudness: 0.6,
    sound: "glass",
    radius: 0.1,
    tint: 0x7a563b,
    build(tint) {
      const picture = mesh(box(0.11, 0.15, 0.002), material("matte", 0xe8c9a0), 0, 0, 0.006);
      const sun = mesh(new THREE.CircleGeometry(0.022, 16), material("matte", 0xe8684a), 0.015, 0.03, 0.0075);
      const hill = mesh(box(0.11, 0.05, 0.002), material("matte", 0x6c8f6a), 0, -0.05, 0.0068);
      const stand = mesh(box(0.05, 0.14, 0.005), material("matte", tint), 0, -0.01, -0.02);
      stand.rotation.x = 0.25;
      return group(mesh(box(0.14, 0.18, 0.012, 0.004), material("matte", tint)), picture, sun, hill, stand);
    },
  },
  succulent: {
    shapes: [cyl(0.04, 0.05)],
    mass: 0.45,
    fragile: 3,
    loudness: 0.6,
    sound: "ceramic",
    radius: 0.06,
    tint: 0xc67a52,
    build(tint) {
      const leaves = new THREE.Group();
      for (let index = 0; index < 9; index += 1) {
        const angle = index * 2.4;
        const ring = index < 5 ? 0.03 : 0.014;
        const leaf = mesh(new THREE.SphereGeometry(0.017, 8, 6), material("matte", index % 2 ? 0x6f9a6b : 0x86ad7c));
        leaf.scale.set(0.7, 1.5, 0.7);
        leaf.position.set(Math.sin(angle) * ring, 0.055 + (index < 5 ? 0 : 0.012), Math.cos(angle) * ring);
        leaf.rotation.set(Math.cos(angle) * 0.7, 0, -Math.sin(angle) * 0.7);
        leaves.add(leaf);
      }
      const soil = mesh(new THREE.CircleGeometry(0.044, 16), material("matte", 0x3a2a1f), 0, 0.034, 0);
      soil.rotation.x = -Math.PI / 2;
      return group(mesh(vessel(0.036, 0.05, 0.08, 0.005, 20), material("matte", tint)), soil, leaves);
    },
  },
  plant: {
    shapes: [cyl(0.15, 0.15), { type: "capsule", halfHeight: 0.22, radius: 0.12, offset: [0, 0.5, 0] }],
    mass: 5,
    friction: 0.9,
    angularDamping: 0.8,
    loudness: 0.8,
    sound: "ceramic",
    radius: 0.2,
    tint: 0xd9d2c4,
    build(tint) {
      const leaves = new THREE.Group();
      const leafShape = new THREE.SphereGeometry(0.1, 10, 6);
      for (let index = 0; index < 11; index += 1) {
        const angle = index * 2.39996;
        const height = 0.3 + (index / 11) * 0.62;
        const lean = 0.45 + (index % 3) * 0.2;
        const stem = mesh(new THREE.CylinderGeometry(0.006, 0.008, height, 5), material("matte", 0x4f7045));
        stem.position.set(Math.sin(angle) * lean * height * 0.22, 0.12 + height / 2, Math.cos(angle) * lean * height * 0.22);
        stem.rotation.set(Math.cos(angle) * lean * 0.45, 0, -Math.sin(angle) * lean * 0.45);
        const leaf = mesh(leafShape, material("matte", index % 2 ? 0x4f8a52 : 0x3f7748));
        leaf.scale.set(0.75, 0.08, 1.5);
        leaf.position.set(Math.sin(angle) * lean * height * 0.5, 0.12 + height, Math.cos(angle) * lean * height * 0.5);
        leaf.rotation.set(0.5, angle, 0, "YXZ");
        leaves.add(stem, leaf);
      }
      const soil = mesh(new THREE.CircleGeometry(0.135, 20), material("matte", 0x3a2a1f), 0, 0.12, 0);
      soil.rotation.x = -Math.PI / 2;
      return group(mesh(vessel(0.11, 0.15, 0.3, 0.012, 24), material("matte", tint)), soil, leaves);
    },
  },
  bin: {
    shapes: [cyl(0.21, 0.14)],
    mass: 1.3,
    friction: 0.7,
    angularDamping: 0.5,
    loudness: 0.9,
    sound: "metal",
    radius: 0.16,
    tint: 0xb9c0c6,
    build(tint) {
      const lid = mesh(lathe([[0, 0.012], [0.1, 0.01], [0.142, 0], [0.142, -0.01], [0, -0.01]], 24), material("metal", 0x8e959c), 0, 0.215, 0);
      return group(mesh(vessel(0.125, 0.14, 0.42, 0.004, 24), material("metal", tint)), lid);
    },
  },
  paperBall: {
    shapes: [{ type: "ball", radius: 0.03 }],
    mass: 0.012,
    restitution: 0.25,
    linearDamping: 0.6,
    angularDamping: 1.2,
    loudness: 0.03,
    sound: "paper",
    radius: 0.03,
    tint: 0xf1ede4,
    carry: [0, 0, 0],
    build(tint) {
      return mesh(new THREE.IcosahedronGeometry(0.03, 0), material("matte", tint));
    },
  },
  yarn: {
    shapes: [{ type: "ball", radius: 0.055 }],
    mass: 0.06,
    restitution: 0.2,
    linearDamping: 0.35,
    angularDamping: 0.5,
    loudness: 0.04,
    sound: "soft",
    radius: 0.055,
    tint: 0xd9573f,
    build(tint) {
      const ball = mesh(new THREE.SphereGeometry(0.052, 18, 12), material("fabric", tint));
      const wraps = new THREE.Group();
      for (let index = 0; index < 6; index += 1) {
        const wrap = mesh(new THREE.TorusGeometry(0.052, 0.004, 5, 24), material("fabric", index % 2 ? tint : 0xe8826c));
        wrap.rotation.set(index * 1.1, index * 0.7, index * 0.4);
        wraps.add(wrap);
      }
      return group(ball, wraps);
    },
  },
  toyMouse: {
    shapes: [cube(0.04, 0.035, 0.085)],
    mass: 0.03,
    friction: 0.8,
    linearDamping: 0.5,
    angularDamping: 2,
    loudness: 0.02,
    sound: "soft",
    radius: 0.05,
    tint: 0x8d9aa5,
    carry: [0, 0.005, 0],
    ccd: true,
    build(tint) {
      const body = mesh(new THREE.SphereGeometry(0.02, 12, 10), material("fabric", tint));
      body.scale.set(1, 0.85, 2.1);
      const tail = mesh(new THREE.CylinderGeometry(0.0025, 0.0015, 0.08, 5), material("fabric", 0xd98c9a), 0, -0.004, -0.075);
      tail.rotation.x = Math.PI / 2;
      const ears = [-1, 1].map((side) => {
        const ear = mesh(new THREE.CircleGeometry(0.011, 10), material("fabric", 0xd98c9a), side * 0.012, 0.016, 0.02);
        (ear.material as THREE.Material).side = THREE.DoubleSide;
        return ear;
      });
      const nose = mesh(new THREE.SphereGeometry(0.004, 6, 6), material("matte", 0x2a2223), 0, 0, 0.042);
      return group(body, tail, ...ears, nose);
    },
  },
  sock: {
    shapes: [cube(0.07, 0.03, 0.2)],
    mass: 0.04,
    friction: 1,
    linearDamping: 1.2,
    angularDamping: 3,
    loudness: 0,
    sound: "soft",
    radius: 0.1,
    tint: 0xe8684a,
    carry: [0, 0, 0.03],
    ccd: true,
    build(tint) {
      const leg = mesh(box(0.062, 0.026, 0.13, 0.012), material("fabric", tint), 0, 0, -0.03);
      const foot = mesh(box(0.062, 0.026, 0.09, 0.012), material("fabric", tint), 0.02, 0, 0.055);
      foot.rotation.y = -0.6;
      const stripes = mesh(box(0.064, 0.027, 0.018), material("fabric", 0xf3efe6), 0, 0, -0.07);
      const toe = mesh(box(0.05, 0.027, 0.03, 0.01), material("fabric", 0xf3efe6), 0.04, 0, 0.085);
      toe.rotation.y = -0.6;
      return group(leg, foot, stripes, toe);
    },
  },
  slipper: {
    shapes: [cube(0.1, 0.06, 0.26)],
    mass: 0.14,
    friction: 0.9,
    linearDamping: 0.6,
    angularDamping: 1.5,
    loudness: 0.08,
    sound: "soft",
    radius: 0.14,
    tint: 0x8a5a7b,
    carry: [0, 0.02, 0.09],
    build(tint) {
      const sole = mesh(box(0.1, 0.018, 0.26, 0.008), material("matte", 0x3a3033), 0, -0.021, 0);
      const upper = mesh(new THREE.SphereGeometry(0.052, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), material("fabric", tint), 0, -0.012, 0.055);
      upper.scale.set(1, 0.8, 1.5);
      return group(sole, mesh(box(0.096, 0.012, 0.25, 0.006), material("fabric", 0xf0e6d6), 0, -0.008, 0), upper);
    },
  },
  cushion: {
    shapes: [cube(0.4, 0.12, 0.4)],
    mass: 0.5,
    friction: 0.9,
    restitution: 0,
    linearDamping: 0.6,
    angularDamping: 1.6,
    loudness: 0.03,
    sound: "soft",
    radius: 0.25,
    tint: 0xd8a23f,
    build(tint) {
      const pad = mesh(new THREE.SphereGeometry(0.2, 20, 14), material("fabric", tint));
      pad.scale.set(1.08, 0.32, 1.08);
      return group(mesh(box(0.38, 0.07, 0.38, 0.034), material("fabric", tint)), pad);
    },
  },
  pencilCup: {
    shapes: [cyl(0.05, 0.036)],
    mass: 0.2,
    loudness: 0.45,
    sound: "metal",
    radius: 0.045,
    tint: 0x33658a,
    build(tint) {
      const pens = new THREE.Group();
      const colours = [0xf2c14e, 0xc8372d, 0x2f4858, 0x4c6b4f];
      colours.forEach((colour, index) => {
        const pen = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.15, 6), material("plastic", colour));
        const angle = index * 1.7;
        pen.position.set(Math.sin(angle) * 0.014, 0.035, Math.cos(angle) * 0.014);
        pen.rotation.set(Math.cos(angle) * 0.14, 0, -Math.sin(angle) * 0.14);
        pens.add(pen);
      });
      return group(mesh(vessel(0.034, 0.036, 0.1, 0.003, 20), material("metal", tint)), pens);
    },
  },
  lamp: {
    shapes: [cyl(0.012, 0.085), cube(0.06, 0.34, 0.06, [0, 0.18, 0]), { type: "cylinder", halfHeight: 0.06, radius: 0.09, offset: [0, 0.4, 0] }],
    mass: 1.1,
    angularDamping: 0.6,
    loudness: 0.75,
    sound: "metal",
    radius: 0.12,
    tint: 0xd8a23f,
    build(tint) {
      const base = mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.024, 24), material("metal", 0x33363b));
      const stem = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 8), material("metal", 0xc9a25a), 0, 0.18, 0);
      const shade = mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.13, 24, 1, true), material("fabric", tint), 0, 0.4, 0);
      (shade.material as THREE.Material).side = THREE.DoubleSide;
      const bulb = mesh(new THREE.SphereGeometry(0.03, 12, 10), material("glow", 0xffe9bf), 0, 0.385, 0);
      bulb.name = "bulb";
      return group(base, stem, shade, bulb);
    },
  },
  shaker: {
    shapes: [cyl(0.04, 0.022)],
    mass: 0.09,
    loudness: 0.3,
    sound: "glass",
    radius: 0.03,
    tint: 0xf4f1ea,
    ccd: true,
    build(tint) {
      return group(
        mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.062, 14), material("ceramic", tint), 0, -0.009, 0),
        mesh(new THREE.SphereGeometry(0.02, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), material("metal", 0xc7ccd1), 0, 0.02, 0),
      );
    },
  },
  bottle: {
    shapes: [cyl(0.13, 0.036)],
    mass: 0.7,
    fragile: 3.3,
    loudness: 0.8,
    sound: "glass",
    liquid: 0x6a1f2b,
    radius: 0.05,
    tint: 0x2f5d3a,
    build(tint) {
      return mesh(
        lathe([[0, -0.13], [0.036, -0.13], [0.036, 0.03], [0.014, 0.075], [0.013, 0.13], [0.016, 0.13], [0, 0.13]], 20),
        new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.06, transparent: true, opacity: 0.82 }),
      );
    },
  },
  tin: {
    shapes: [cyl(0.055, 0.037)],
    mass: 0.35,
    restitution: 0.3,
    loudness: 0.7,
    sound: "metal",
    radius: 0.05,
    tint: 0xc8372d,
    build(tint) {
      return group(
        mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.11, 20), material("metal", 0xc7ccd1)),
        mesh(new THREE.CylinderGeometry(0.0375, 0.0375, 0.078, 20, 1, true), material("matte", tint)),
      );
    },
  },
  cerealBox: {
    shapes: [cube(0.19, 0.28, 0.07)],
    mass: 0.4,
    loudness: 0.4,
    sound: "paper",
    radius: 0.16,
    tint: 0xf2c14e,
    build(tint) {
      return group(
        mesh(box(0.19, 0.28, 0.07, 0.003), material("matte", tint)),
        mesh(new THREE.CircleGeometry(0.06, 20), material("matte", 0xc8372d), 0, 0.03, 0.0356),
        mesh(box(0.14, 0.035, 0.001), material("matte", 0xf6f1e6), 0, -0.08, 0.0356),
      );
    },
  },
  trophy: {
    shapes: [cyl(0.1, 0.05)],
    mass: 0.9,
    loudness: 0.9,
    sound: "metal",
    radius: 0.07,
    tint: 0xd9b24a,
    build(tint) {
      const cup = mesh(lathe([[0, -0.02], [0.02, -0.02], [0.045, 0.02], [0.055, 0.1], [0.05, 0.1], [0.04, 0.025], [0, -0.01]], 22), material("metal", tint));
      const stem = mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.05, 10), material("metal", tint), 0, -0.045, 0);
      const base = mesh(box(0.075, 0.03, 0.075, 0.004), material("matte", 0x2a2223), 0, -0.085, 0);
      const handles = [-1, 1].map((side) => {
        const handle = mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14, Math.PI), material("metal", tint), side * 0.05, 0.05, 0);
        handle.rotation.z = (-side * Math.PI) / 2;
        return handle;
      });
      return group(cup, stem, base, ...handles);
    },
  },
  clock: {
    shapes: [cube(0.1, 0.1, 0.05)],
    mass: 0.25,
    loudness: 0.5,
    sound: "metal",
    radius: 0.07,
    tint: 0xd9573f,
    build(tint) {
      const body = mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.045, 24), material("metal", tint));
      body.rotation.x = Math.PI / 2;
      const face = mesh(new THREE.CircleGeometry(0.041, 24), material("matte", 0xf6f1e6), 0, 0, 0.0232);
      const hands = group(mesh(box(0.004, 0.03, 0.001), material("matte", 0x1b1c1f), 0, 0.012, 0.024), mesh(box(0.022, 0.004, 0.001), material("matte", 0x1b1c1f), 0.01, 0, 0.024));
      const bells = [-1, 1].map((side) => mesh(new THREE.SphereGeometry(0.014, 10, 8), material("metal", 0xc7ccd1), side * 0.03, 0.05, 0));
      return group(body, face, hands, ...bells);
    },
  },
  box: {
    shapes: [cube(0.42, 0.3, 0.34)],
    mass: 0.6,
    friction: 0.7,
    linearDamping: 0.3,
    angularDamping: 0.8,
    loudness: 0.3,
    sound: "paper",
    radius: 0.3,
    tint: 0xc4a074,
    build(tint) {
      return group(
        mesh(box(0.42, 0.3, 0.34, 0.004), material("matte", tint)),
        mesh(box(0.424, 0.05, 0.06), material("matte", 0xb08d62), 0, 0.126, 0),
        mesh(box(0.06, 0.302, 0.344), material("matte", 0xd9c39a), 0, 0, 0),
      );
    },
  },
  fish: {
    shapes: [cube(0.07, 0.03, 0.2)],
    mass: 0.15,
    friction: 0.5,
    linearDamping: 0.4,
    angularDamping: 1,
    loudness: 0.05,
    sound: "soft",
    radius: 0.1,
    tint: 0x9fb4c4,
    carry: [0, 0, 0.02],
    ccd: true,
    build(tint) {
      const body = mesh(new THREE.SphereGeometry(0.035, 14, 10), material("plastic", tint));
      body.scale.set(0.5, 0.75, 2.4);
      const tail = mesh(new THREE.ConeGeometry(0.035, 0.05, 4), material("plastic", 0x7f95a6), 0, 0, -0.1);
      tail.rotation.x = Math.PI / 2;
      tail.scale.x = 0.3;
      const eye = mesh(new THREE.SphereGeometry(0.004, 6, 6), material("matte", 0x111111), 0.014, 0.008, 0.06);
      return group(body, tail, eye);
    },
  },
  spoon: {
    shapes: [cube(0.03, 0.01, 0.15)],
    mass: 0.04,
    loudness: 0.35,
    sound: "metal",
    radius: 0.08,
    tint: 0xc7ccd1,
    ccd: true,
    build(tint) {
      const bowl = mesh(new THREE.SphereGeometry(0.014, 10, 8), material("metal", tint), 0, 0, 0.06);
      bowl.scale.set(1, 0.35, 1.5);
      return group(mesh(box(0.008, 0.003, 0.12, 0.001), material("metal", tint), 0, 0, -0.01), bowl);
    },
  },
  flowerpot: {
    shapes: [cyl(0.06, 0.066)],
    mass: 0.5,
    fragile: 3,
    loudness: 0.6,
    sound: "ceramic",
    radius: 0.07,
    tint: 0xc0704a,
    build(tint) {
      const soil = mesh(new THREE.CircleGeometry(0.056, 18), material("matte", 0x4a372b), 0, 0.045, 0);
      soil.rotation.x = -Math.PI / 2;
      const stem = mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.11, 6), material("matte", 0x5f8a4a), 0, 0.1, 0);
      const leaf = mesh(new THREE.SphereGeometry(0.03, 8, 6), material("matte", 0x6a9a52), 0.02, 0.08, 0.005);
      leaf.scale.set(1, 0.3, 0.6);
      const bloom = mesh(new THREE.SphereGeometry(0.028, 10, 8), material("matte", 0xe9b93c), 0, 0.165, 0);
      bloom.scale.y = 0.6;
      return group(mesh(vessel(0.045, 0.066, 0.12, 0.008, 20), material("matte", tint)), soil, stem, leaf, bloom);
    },
  },
  gnome: {
    shapes: [cyl(0.13, 0.07)],
    mass: 0.9,
    friction: 0.7,
    fragile: 3.6,
    loudness: 0.65,
    sound: "ceramic",
    radius: 0.1,
    tint: 0xc8372d,
    build(tint) {
      const coat = mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.13, 16), material("ceramic", 0x3f6f9a), 0, -0.065, 0);
      const head = mesh(new THREE.SphereGeometry(0.045, 14, 10), material("ceramic", 0xe8b796), 0, 0.03, 0);
      const beard = mesh(new THREE.ConeGeometry(0.04, 0.08, 12), material("ceramic", 0xf3efe7), 0, -0.015, 0.03);
      beard.rotation.x = Math.PI;
      const hat = mesh(new THREE.ConeGeometry(0.048, 0.1, 14), material("ceramic", tint), 0, 0.1, 0);
      return group(coat, head, beard, hat);
    },
  },
  sausage: {
    shapes: [cube(0.032, 0.032, 0.13)],
    mass: 0.08,
    friction: 0.9,
    loudness: 0.08,
    sound: "soft",
    radius: 0.07,
    tint: 0x9a5a3c,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const body = mesh(new THREE.CapsuleGeometry(0.016, 0.1, 6, 10), material("plastic", tint));
      body.rotation.x = Math.PI / 2;
      return group(body);
    },
  },
  wateringCan: {
    // The spout is solid too, so that it lies on its side the way one does.
    shapes: [cyl(0.11, 0.085), { type: "box", half: [0.07, 0.012, 0.012], offset: [0.15, 0.03, 0], share: 0.05 }],
    mass: 1.0,
    friction: 0.6,
    angularDamping: 0.5,
    loudness: 0.75,
    sound: "metal",
    liquid: 0x8fb9d6,
    radius: 0.13,
    tint: 0x4f8a5c,
    build(tint) {
      const spout = mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.2, 10), material("metal", tint), 0.15, 0.03, 0);
      spout.rotation.z = -Math.PI / 2 + 0.5;
      const rose = mesh(new THREE.CylinderGeometry(0.03, 0.014, 0.03, 12), material("metal", tint), 0.235, 0.08, 0);
      rose.rotation.z = -Math.PI / 2 + 0.5;
      const handle = mesh(new THREE.TorusGeometry(0.07, 0.008, 8, 18, Math.PI), material("metal", tint), -0.085, 0.02, 0);
      handle.rotation.z = Math.PI / 2;
      const water = mesh(new THREE.CircleGeometry(0.078, 20), material("matte", 0x6f9fbd), 0, 0.07, 0);
      water.rotation.x = -Math.PI / 2;
      water.name = "liquid";
      return group(mesh(vessel(0.08, 0.085, 0.22, 0.004, 24), material("metal", tint)), spout, rose, handle, water);
    },
  },
  ball: {
    shapes: [{ type: "ball", radius: 0.09 }],
    mass: 0.15,
    restitution: 0.55,
    linearDamping: 0.5,
    angularDamping: 0.6,
    loudness: 0.2,
    sound: "plastic",
    radius: 0.09,
    tint: 0xd9573f,
    build(tint) {
      const band = mesh(new THREE.TorusGeometry(0.088, 0.008, 8, 28), material("plastic", 0xf3efe7));
      band.rotation.x = Math.PI / 2;
      return group(mesh(new THREE.SphereGeometry(0.09, 22, 16), material("plastic", tint)), band);
    },
  },
  sandwich: {
    shapes: [cube(0.11, 0.045, 0.11)],
    mass: 0.1,
    friction: 0.9,
    loudness: 0.06,
    sound: "soft",
    radius: 0.07,
    tint: 0xe9d3a4,
    carry: [0, 0, 0.02],
    ccd: true,
    build(tint) {
      return group(
        mesh(box(0.11, 0.016, 0.11, 0.004), material("fabric", tint), 0, 0.0145, 0),
        mesh(box(0.115, 0.012, 0.115), material("matte", 0x6f9a52)),
        mesh(box(0.11, 0.016, 0.11, 0.004), material("fabric", tint), 0, -0.0145, 0),
      );
    },
  },
  // ---- the city ------------------------------------------------------------------------------
  bigFish: {
    // A great deal bigger than the last one: as long as the cat's back, and carried by the middle with both ends hanging.
    shapes: [cube(0.09, 0.05, 0.42)],
    mass: 0.4,
    friction: 0.5,
    linearDamping: 0.4,
    angularDamping: 1,
    loudness: 0.1,
    sound: "soft",
    radius: 0.2,
    tint: 0x8fa9bd,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const body = mesh(new THREE.SphereGeometry(0.05, 16, 12), material("plastic", tint));
      body.scale.set(0.62, 0.85, 3.6);
      const belly = mesh(new THREE.SphereGeometry(0.046, 14, 10), material("plastic", 0xe4e9ec), 0, -0.012, 0.01);
      belly.scale.set(0.6, 0.6, 3.2);
      const tail = mesh(new THREE.ConeGeometry(0.06, 0.09, 4), material("plastic", 0x6f8799), 0, 0, -0.2);
      tail.rotation.x = Math.PI / 2;
      tail.scale.x = 0.25;
      const fin = mesh(new THREE.ConeGeometry(0.03, 0.05, 4), material("plastic", 0x6f8799), 0, 0.045, -0.02);
      fin.scale.x = 0.2;
      const eye = mesh(new THREE.SphereGeometry(0.007, 8, 6), material("matte", 0x111111), 0.024, 0.012, 0.13);
      const other = mesh(new THREE.SphereGeometry(0.007, 8, 6), material("matte", 0x111111), -0.024, 0.012, 0.13);
      return group(body, belly, tail, fin, eye, other);
    },
  },
  bucket: {
    // Ice and what it has melted to. It stands by somebody's feet.
    shapes: [cyl(0.13, 0.12)],
    mass: 1.3,
    friction: 0.6,
    angularDamping: 0.5,
    loudness: 0.8,
    sound: "metal",
    liquid: 0xb9d6e6,
    radius: 0.15,
    tint: 0x9aa3ab,
    build(tint) {
      const ice = mesh(new THREE.CircleGeometry(0.108, 20), material("ceramic", 0xe8f2f7), 0, 0.1, 0);
      ice.rotation.x = -Math.PI / 2;
      ice.name = "liquid";
      const handle = mesh(new THREE.TorusGeometry(0.11, 0.005, 6, 20, Math.PI), material("metal", tint), 0, 0.13, 0);
      return group(mesh(vessel(0.095, 0.12, 0.26, 0.005, 24), material("metal", tint)), ice, handle);
    },
  },
  flowerBucket: {
    // A bucket of cut flowers, all of one colour: the tint is the flowers'.
    shapes: [cyl(0.12, 0.1)],
    mass: 1.2,
    friction: 0.7,
    angularDamping: 0.6,
    loudness: 0.5,
    sound: "plastic",
    radius: 0.13,
    tint: 0xd9573f,
    build(tint) {
      const parts: THREE.Object3D[] = [mesh(vessel(0.08, 0.1, 0.24, 0.006, 20), material("plastic", 0x2f3a36))];
      for (let index = 0; index < 7; index += 1) {
        const angle = (index / 7) * Math.PI * 2;
        const out = index === 0 ? 0 : 0.055;
        const height = 0.2 + (index % 3) * 0.03;
        const stem = mesh(new THREE.CylinderGeometry(0.003, 0.003, height, 5), material("matte", 0x5f8a4a), Math.sin(angle) * out * 0.6, height / 2 - 0.02, Math.cos(angle) * out * 0.6);
        const bloom = mesh(new THREE.SphereGeometry(0.034, 10, 8), material("matte", tint), Math.sin(angle) * out, height, Math.cos(angle) * out);
        bloom.scale.y = 0.7;
        parts.push(stem, bloom);
      }
      return group(...parts);
    },
  },
  flower: {
    shapes: [cube(0.04, 0.03, 0.2)],
    mass: 0.03,
    friction: 0.9,
    loudness: 0.02,
    sound: "soft",
    radius: 0.09,
    tint: 0xd9573f,
    carry: [0, 0, 0.03],
    ccd: true,
    build(tint) {
      const stem = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.2, 5), material("matte", 0x5f8a4a));
      stem.rotation.x = Math.PI / 2;
      const bloom = mesh(new THREE.SphereGeometry(0.03, 10, 8), material("matte", tint), 0, 0, 0.1);
      bloom.scale.z = 0.7;
      return group(stem, bloom);
    },
  },
  newspaper: {
    shapes: [cube(0.3, 0.02, 0.22)],
    mass: 0.12,
    friction: 0.9,
    loudness: 0.04,
    sound: "paper",
    radius: 0.16,
    tint: 0xe9e4d6,
    build(tint) {
      return group(
        mesh(box(0.3, 0.014, 0.22, 0.004), material("matte", tint)),
        mesh(box(0.24, 0.002, 0.03), material("matte", 0x2c2d31), 0, 0.008, -0.07),
        mesh(box(0.11, 0.002, 0.09), material("matte", 0x8c98a4), -0.06, 0.008, 0.03),
      );
    },
  },
  peg: {
    // A clothes peg, a good deal bigger than life so that it can be seen from across a roof.
    shapes: [cube(0.03, 0.09, 0.03)],
    mass: 0.04,
    friction: 0.8,
    loudness: 0.12,
    sound: "wood",
    radius: 0.045,
    tint: 0xd8b889,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      return group(mesh(box(0.012, 0.09, 0.028, 0.003), material("matte", tint), -0.008, 0, 0), mesh(box(0.012, 0.09, 0.028, 0.003), material("matte", tint), 0.008, 0, 0), mesh(new THREE.TorusGeometry(0.012, 0.003, 6, 12), material("metal", 0xc7ccd1), 0, 0.01, 0));
    },
  },
  scrap: {
    // What comes out of a kitchen's back door: the end of something.
    shapes: [cube(0.07, 0.035, 0.11)],
    mass: 0.09,
    friction: 0.9,
    loudness: 0.05,
    sound: "soft",
    radius: 0.07,
    tint: 0xb97a55,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const meat = mesh(new THREE.SphereGeometry(0.035, 10, 8), material("plastic", tint));
      meat.scale.set(1, 0.5, 1.5);
      const bone = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), material("ceramic", 0xf3efe7), 0, 0.004, -0.04);
      bone.rotation.x = Math.PI / 2;
      return group(meat, bone);
    },
  },
  keys: {
    shapes: [cube(0.09, 0.02, 0.12)],
    mass: 0.12,
    friction: 0.7,
    loudness: 0.6,
    sound: "metal",
    radius: 0.07,
    tint: 0xc9a13c,
    carry: [0, 0, -0.03],
    ccd: true,
    build(tint) {
      const ring = mesh(new THREE.TorusGeometry(0.028, 0.004, 6, 18), material("metal", 0xc7ccd1), 0, 0, -0.03);
      ring.rotation.x = Math.PI / 2;
      const parts: THREE.Object3D[] = [ring];
      for (const [x, turn] of [[-0.022, -0.5], [0, 0], [0.024, 0.45]] as const) {
        const key = mesh(box(0.014, 0.004, 0.07), material("metal", tint), x, 0, 0.02);
        key.rotation.y = turn;
        parts.push(key);
      }
      return group(...parts);
    },
  },
  torch: {
    shapes: [cube(0.05, 0.05, 0.22)],
    mass: 0.3,
    friction: 0.7,
    loudness: 0.45,
    sound: "plastic",
    radius: 0.11,
    tint: 0x2c2d31,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const barrel = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 12), material("plastic", tint), 0, 0, -0.03);
      barrel.rotation.x = Math.PI / 2;
      const head = mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.06, 14), material("plastic", tint), 0, 0, 0.075);
      head.rotation.x = Math.PI / 2;
      const lens = mesh(new THREE.CircleGeometry(0.026, 14), material("glow", 0xfff1c9), 0, 0, 0.106);
      return group(barrel, head, lens);
    },
  },
  net: {
    // The business end of a catching pole: a hoop and a bag of mesh.
    shapes: [cube(0.3, 0.06, 0.34)],
    mass: 0.35,
    friction: 0.8,
    loudness: 0.25,
    sound: "soft",
    radius: 0.2,
    tint: 0x4f7b83,
    carry: [0, 0, -0.16],
    ccd: true,
    build(tint) {
      const hoop = mesh(new THREE.TorusGeometry(0.14, 0.008, 6, 22), material("metal", 0xc7ccd1), 0, 0, 0.03);
      hoop.rotation.x = Math.PI / 2;
      const bag = mesh(new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), material("fabric", tint), 0, 0, 0.03);
      bag.scale.y = 0.45;
      const grip = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.12, 8), material("plastic", 0x2c2d31), 0, 0, -0.16);
      grip.rotation.x = Math.PI / 2;
      return group(hoop, bag, grip);
    },
  },
  latch: {
    // The bolt of a pen door, dropped into a hole in the floor. Heavy for its size and stiff in its slot: a blow only rattles
    // it, and it is lifted out by a paw laid against it and pushed, patiently. (The scene says when it has come out.)
    shapes: [cube(0.05, 0.05, 0.14)],
    mass: 1.1,
    friction: 1.1,
    linearDamping: 3,
    angularDamping: 8,
    loudness: 0.5,
    sound: "metal",
    radius: 0.07,
    tint: 0x9aa0a6,
    build(tint) {
      const bolt = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 10), material("metal", tint));
      bolt.rotation.x = Math.PI / 2;
      const knob = mesh(new THREE.SphereGeometry(0.022, 10, 8), material("plastic", 0xd9453a), 0, 0.012, -0.05);
      return group(bolt, knob);
    },
  },
  stick: {
    // A length of branch, wedged under a door to keep it open. Light, and not wedged very well: one swat and it goes.
    shapes: [cube(0.04, 0.04, 0.34)],
    mass: 0.12,
    friction: 0.8,
    loudness: 0.12,
    sound: "wood",
    radius: 0.17,
    tint: 0x7a5a40,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const branch = mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.34, 7), material("matte", tint));
      branch.rotation.x = Math.PI / 2;
      const twig = mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.08, 5), material("matte", tint), 0.02, 0, 0.06);
      twig.rotation.set(Math.PI / 2, 0, -0.8);
      return group(branch, twig);
    },
  },
  pineCone: {
    shapes: [cube(0.05, 0.05, 0.08)],
    mass: 0.04,
    friction: 0.9,
    loudness: 0.08,
    sound: "wood",
    radius: 0.05,
    tint: 0x8a5a3c,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const parts: THREE.Object3D[] = [];
      for (let ring = 0; ring < 5; ring += 1) {
        const scale = Math.sin(((ring + 0.5) / 5) * Math.PI);
        const scale2 = mesh(new THREE.ConeGeometry(0.026 * scale + 0.006, 0.02, 7), material("matte", ring % 2 ? tint : 0x6b4430), 0, 0, -0.035 + ring * 0.017);
        scale2.rotation.x = -Math.PI / 2;
        parts.push(scale2);
      }
      return group(...parts);
    },
  },
  feather: {
    // One the big bird dropped. It is as long as the cat's head is wide, twice over.
    shapes: [cube(0.04, 0.012, 0.2)],
    mass: 0.01,
    friction: 0.9,
    loudness: 0.02,
    sound: "soft",
    radius: 0.1,
    tint: 0x4a3a2c,
    carry: [0, 0, -0.06],
    ccd: true,
    build(tint) {
      const vane = mesh(new THREE.SphereGeometry(1, 10, 6), material("matte", tint));
      vane.scale.set(0.02, 0.003, 0.09);
      const tip = mesh(new THREE.SphereGeometry(1, 8, 6), material("matte", 0xe9e2d2), 0, 0.001, 0.07);
      tip.scale.set(0.014, 0.003, 0.025);
      const quill = mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.2, 4), material("matte", 0xe9e2d2));
      quill.rotation.x = Math.PI / 2;
      return group(vane, tip, quill);
    },
  },
  glove: {
    shapes: [cube(0.09, 0.025, 0.16)],
    mass: 0.05,
    friction: 0.9,
    loudness: 0.03,
    sound: "soft",
    radius: 0.09,
    tint: 0xc9453a,
    carry: [0, 0, -0.05],
    ccd: true,
    build(tint) {
      const palm = mesh(box(0.08, 0.02, 0.09, 0.008), material("fabric", tint), 0, 0, -0.02);
      const parts: THREE.Object3D[] = [palm];
      for (let finger = 0; finger < 4; finger += 1) parts.push(mesh(box(0.016, 0.018, 0.06, 0.006), material("fabric", tint), -0.027 + finger * 0.018, 0, 0.05));
      const thumb = mesh(box(0.016, 0.018, 0.05, 0.006), material("fabric", tint), 0.05, 0, -0.01);
      thumb.rotation.y = -0.6;
      parts.push(thumb, mesh(box(0.084, 0.022, 0.03, 0.006), material("fabric", 0x2c2d31), 0, 0, -0.07));
      return group(...parts);
    },
  },
  ribbon: {
    // The red ribbon off a trail marker.
    shapes: [cube(0.04, 0.008, 0.18)],
    mass: 0.01,
    friction: 0.9,
    loudness: 0.01,
    sound: "soft",
    radius: 0.09,
    tint: 0xd9312a,
    carry: [0, 0, 0],
    ccd: true,
    build(tint) {
      const parts: THREE.Object3D[] = [];
      for (let piece = 0; piece < 6; piece += 1) {
        const strip = mesh(box(0.035, 0.003, 0.032), material("fabric", tint), Math.sin(piece * 1.3) * 0.008, 0, -0.08 + piece * 0.031);
        strip.rotation.y = Math.sin(piece * 1.7) * 0.25;
        parts.push(strip);
      }
      return group(...parts);
    },
  },
} satisfies Record<string, PropSpec>;

export type PropKind = keyof typeof PROPS;

/** A pool on the floor where something was spilt. */
export function createPuddle(colour: number): THREE.Mesh {
  const puddle = new THREE.Mesh(
    new THREE.CircleGeometry(1, 28),
    new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  puddle.rotation.x = -Math.PI / 2;
  puddle.receiveShadow = true;
  puddle.renderOrder = 2;
  return puddle;
}

/** A sharp little piece of something that used to be whole. */
export function createShard(size: number, colour: number, glassy: boolean): THREE.Mesh {
  const geometry = new THREE.TetrahedronGeometry(size, 0);
  geometry.scale(1, 0.45, 1.3);
  const shard = new THREE.Mesh(geometry, material(glassy ? "glass" : "ceramic", colour));
  shard.castShadow = !glassy;
  shard.receiveShadow = true;
  return shard;
}
