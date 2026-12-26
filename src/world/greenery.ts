import * as THREE from "three";
import { Random } from "../core/math";
import { breeze, treaders } from "./breeze";

/**
 * Whatever grows: blades of grass, and the leaves of trees, hedges and
 * bushes.
 *
 * Neither is solid and neither is in anybody's way. A tree is a trunk and
 * some boughs (which are built like anything else, see `outdoors.ts`) with a
 * great many small cards set about them, each a sprig of leaves; grass is
 * tufts, each of a few blades, set out in squares a couple of metres across
 * so that what is far off or behind the camera costs little or nothing.
 *
 * All of it is lit as the shape it makes and not as the scraps it is made
 * of: a card at the top of a crown faces up and one at its side faces out,
 * whichever way the card itself is turned.
 */

export type LeafKind = "broad" | "small" | "needle";

/** One sprig. */
export interface Sprig {
  readonly kind: LeafKind;
  readonly at: THREE.Vector3;
  /** Which way the outside of the plant is from here; unit length. */
  readonly out: THREE.Vector3;
  readonly size: number;
  readonly tint: number;
  /** Shut in by the rest of the plant, 0 .. out in the light, 1. */
  readonly light: number;
}

export interface GrassSpec {
  readonly min: readonly [number, number];
  readonly max: readonly [number, number];
  /** How high the ground is. */
  readonly top: number;
  /** How long the blades are, metres: 0.035 is a lawn, 0.12 a meadow. */
  readonly height: number;
  /** Tufts to the square metre, close to. */
  readonly density: number;
  readonly tint: number;
  /** What it goes to where it is dry. */
  readonly dry?: number;
  /** Daisies and the like, to the square metre. */
  readonly flowers?: number;
}

/** Ground that something else is standing on, as seen from above. */
export interface Footprint {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
}

/** How much of what grows is drawn: 1 is all of it. Set from the picture quality before a place is built. */
export const growth = { value: 1 };

// ---- sprigs -----------------------------------------------------------------------------------------

/** A leaf from (0, 0) along +y, `long` by `wide`, drawn at a place on the canvas. */
function leaf(context: CanvasRenderingContext2D, x: number, y: number, angle: number, long: number, wide: number, tone: number): void {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  const shade = context.createLinearGradient(-wide, 0, wide, 0);
  const grey = (value: number): string => `rgb(${Math.round(value * 0.94)},${Math.round(value)},${Math.round(value * 0.84)})`;
  shade.addColorStop(0, grey(tone * 0.82));
  shade.addColorStop(0.49, grey(tone * 0.95));
  shade.addColorStop(0.51, grey(tone * 1.08));
  shade.addColorStop(1, grey(tone));
  context.fillStyle = shade;
  context.beginPath();
  context.moveTo(0, 0);
  context.bezierCurveTo(wide, -long * 0.25, wide * 0.9, -long * 0.7, 0, -long);
  context.bezierCurveTo(-wide * 0.9, -long * 0.7, -wide, -long * 0.25, 0, 0);
  context.fill();
  context.restore();
}

const SPRIG_TEXTURE = 256;

function sprigTexture(kind: LeafKind): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = SPRIG_TEXTURE;
  canvas.height = SPRIG_TEXTURE;
  const context = canvas.getContext("2d")!;
  const random = new Random(kind === "broad" ? 11 : kind === "small" ? 23 : 37);
  const S = SPRIG_TEXTURE;
  // What shows at the edge of a leaf once the picture is shrunk is the colour behind it: so that is green and not black.
  context.fillStyle = "rgba(150,165,130,0.004)";
  context.fillRect(0, 0, S, S);
  const stem = (x0: number, y0: number, x1: number, y1: number, width: number): void => {
    context.strokeStyle = "rgb(112,98,78)";
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
    context.stroke();
  };
  if (kind === "needle") {
    // A flat spray of fir: a stem with side shoots, and needles along all of them.
    const shoot = (x: number, y: number, angle: number, long: number): void => {
      const dx = Math.sin(angle);
      const dy = -Math.cos(angle);
      stem(x, y, x + dx * long, y + dy * long, 2);
      for (let along = 0; along < long; along += 2.1) {
        for (const side of [-1, 1]) {
          const reach = 13 * (1 - (along / long) * 0.5) * (0.8 + random.next() * 0.35);
          leaf(context, x + dx * along, y + dy * along, angle + side * (0.95 - (along / long) * 0.4) + (random.next() - 0.5) * 0.2, reach, 1.25, 135 + random.next() * 100);
        }
      }
    };
    for (let step = 0; step < 9; step += 1) {
      const y = S * 0.96 - step * 23;
      for (const side of [-1, 1]) shoot(S / 2, y, side * (0.98 - step * 0.05) + (random.next() - 0.5) * 0.12, 112 - step * 10.5);
    }
    shoot(S / 2, S * 0.98, 0, S * 0.92);
  } else {
    const count = kind === "broad" ? 26 : 58;
    const long = kind === "broad" ? 62 : 34;
    for (let twig = 0; twig < 5; twig += 1) stem(S / 2, S / 2, S / 2 + Math.cos(twig * 1.26) * S * 0.36, S / 2 + Math.sin(twig * 1.26) * S * 0.36, 2.5);
    for (let index = 0; index < count; index += 1) {
      const angle = index * 2.39996;
      const far = Math.sqrt((index + 0.5) / count) * S * 0.37;
      const x = S / 2 + Math.cos(angle) * far;
      const y = S / 2 + Math.sin(angle) * far;
      leaf(context, x, y, angle + Math.PI / 2 + (random.next() - 0.5) * 1.5, long * (0.75 + random.next() * 0.4), long * (kind === "broad" ? 0.33 : 0.4), 150 + random.next() * 90);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Bends whatever it is put in by the wind. `lift` is how free it is to move, 0..1, and `at` where it is in the world. */
const WIND = /* glsl */ `
  uniform float breeze;
  vec3 blown( vec3 at, float lift ) {
    float gust = 0.55 + 0.45 * sin( breeze * 0.43 + at.x * 0.21 + at.z * 0.17 );
    float sway = sin( breeze * 1.7 + at.x * 1.1 + at.z * 0.8 ) * 0.7 + sin( breeze * 3.9 + at.x * 3.7 - at.z * 2.9 ) * 0.3;
    return vec3( ( 0.35 + sway ) * gust, 0.0, ( 0.2 + sway * 0.6 ) * gust ) * lift;
  }
`;

const leafMaterials = new Map<LeafKind, THREE.MeshStandardMaterial>();

function leafMaterial(kind: LeafKind): THREE.MeshStandardMaterial {
  let material = leafMaterials.get(kind);
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ map: sprigTexture(kind), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.74 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 leafOut;\nvarying float vLeafLight;\n${WIND}`)
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalize( normalMatrix * leafOut.xyz );\nvLeafLight = leafOut.w;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        vec3 leafRoot = instanceMatrix[ 3 ].xyz;
        // The wind is the world's and the card is turned: so it is turned back.
        transformed += ( blown( leafRoot, 0.022 ) * mat3( instanceMatrix ) ) / dot( instanceMatrix[ 0 ].xyz, instanceMatrix[ 0 ].xyz ) * ( 0.4 + leafOut.w );`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying float vLeafLight;\n${PARTED}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\nif ( parted( length( vViewPosition ) ) ) discard;\ndiffuseColor.rgb *= mix( 0.34, 1.12, vLeafLight );")
      // Lit as the crown it is part of, whichever side of the card is seen.
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize( vNormal );")
      // And a leaf with the sun behind it glows a little.
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( 0.13, 0.15, 0.04 ) * vLeafLight;");
  };
  material.customProgramCacheKey = () => "leaves";
  leafMaterials.set(kind, material);
  return material;
}

/** Leaves right in front of the camera thin out and are gone: it follows a cat, and cats walk under bushes. `depth` is metres from the camera. */
const PARTED = /* glsl */ `
  bool parted( float depth ) {
    float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    return smoothstep( 0.7, 1.9, depth ) <= grain;
  }`;

const leafFlats = new Map<LeafKind, THREE.ShaderMaterial>();

/** The same leaves for the drawing of depths and normals that ambient occlusion is worked out from: without it the creases of the wall behind a tree are printed over the tree. */
function leafFlat(kind: LeafKind): THREE.ShaderMaterial {
  let material = leafFlats.get(kind);
  if (material) return material;
  material = new THREE.ShaderMaterial({
    uniforms: { breeze, map: { value: leafMaterial(kind).map } },
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    vertexShader: /* glsl */ `
      attribute vec4 leafOut;
      varying vec2 vUv;
      varying vec3 vOut;
      varying float vAway;
      ${WIND}
      void main() {
        vUv = uv;
        vOut = normalize( normalMatrix * leafOut.xyz );
        vec4 at = instanceMatrix * vec4( position, 1.0 );
        at.xyz += blown( instanceMatrix[ 3 ].xyz, 0.022 ) * ( 0.4 + leafOut.w );
        vec4 seen = modelViewMatrix * at;
        vAway = length( seen.xyz );
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vUv;
      varying vec3 vOut;
      varying float vAway;
      ${PARTED}
      void main() {
        if ( texture2D( map, vUv ).a < 0.42 || parted( vAway ) ) discard;
        gl_FragColor = vec4( normalize( vOut ) * 0.5 + 0.5, 1.0 );
      }`,
  });
  leafFlats.set(kind, material);
  return material;
}

const Z = new THREE.Vector3(0, 0, 1);

/** Every sprig of a place, as one mesh for each kind of leaf. */
export function plantLeaves(sprigs: readonly Sprig[]): THREE.InstancedMesh[] {
  const meshes: THREE.InstancedMesh[] = [];
  const random = new Random(97);
  for (const kind of ["broad", "small", "needle"] as const) {
    // With less of it to be drawn, what is left is made bigger to fill the same crown.
    const kept = sprigs.filter((sprig) => sprig.kind === kind && random.next() <= Math.max(0.3, growth.value));
    if (kept.length === 0) continue;
    const swell = 1 / Math.sqrt(Math.max(0.3, Math.min(1, growth.value)));
    const geometry = new THREE.PlaneGeometry(1, 1);
    const out = new Float32Array(kept.length * 4);
    const mesh = new THREE.InstancedMesh(geometry, leafMaterial(kind), kept.length);
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const face = new THREE.Vector3();
    const size = new THREE.Vector3();
    const colour = new THREE.Color();
    kept.forEach((sprig, index) => {
      if (kind === "needle") {
        // A spray lies along its branch: out from the trunk, drooping, flat side up.
        face.set(-sprig.out.x * 0.35 + (random.next() - 0.5) * 0.5, 1, -sprig.out.z * 0.35 + (random.next() - 0.5) * 0.5).normalize();
        const along = new THREE.Vector3(sprig.out.x, -0.28, sprig.out.z);
        along.addScaledVector(face, -along.dot(face)).normalize();
        const side = new THREE.Vector3().crossVectors(along, face);
        matrix.makeBasis(side, along, face);
        turn.setFromRotationMatrix(matrix);
      } else {
        face.set(random.next() - 0.5, random.next() - 0.5, random.next() - 0.5).multiplyScalar(1.7).add(sprig.out).normalize();
        turn.setFromUnitVectors(Z, face).multiply(spin.setFromAxisAngle(Z, random.next() * Math.PI * 2));
      }
      matrix.compose(sprig.at, turn, size.setScalar(sprig.size * swell));
      mesh.setMatrixAt(index, matrix);
      colour.setHex(sprig.tint).offsetHSL((random.next() - 0.5) * 0.035, (random.next() - 0.5) * 0.12, (random.next() - 0.5) * 0.06);
      // The map is light grey-green and not white.
      mesh.setColorAt(index, colour.multiplyScalar(1.5));
      out.set([sprig.out.x, sprig.out.y, sprig.out.z, sprig.light], index * 4);
    });
    geometry.setAttribute("leafOut", new THREE.InstancedBufferAttribute(out, 4));
    mesh.name = `leaves:${kind}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.aoMaterial = leafFlat(kind);
    mesh.computeBoundingSphere();
    meshes.push(mesh);
  }
  return meshes;
}

// ---- grass ------------------------------------------------------------------------------------------

/** Squares the grass is set out in, metres. */
const PLOT = 2;
/** Nearer than this every tuft is drawn; by the second, only a few in a hundred, each as wide as all it stands for. */
const NEAR = 3;
const FAR = 24;
const THINNEST = 0.16;

let tuft: THREE.BufferGeometry | null = null;

/** A tuft one metre high: a handful of blades, leaning out. */
function tuftGeometry(): THREE.BufferGeometry {
  if (tuft) return tuft;
  const random = new Random(5);
  const positions: number[] = [];
  const colours: number[] = [];
  const sides: number[] = [];
  const blades = 8;
  for (let blade = 0; blade < blades; blade += 1) {
    const angle = random.next() * Math.PI * 2;
    const far = 0.15 + random.next() * 0.75;
    const height = 0.55 + random.next() * 0.45;
    const lean = 0.15 + random.next() * 0.55;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const rootX = Math.cos(blade * 2.4) * far;
    const rootZ = Math.sin(blade * 2.4) * far;
    const tone = 0.84 + random.next() * 0.3;
    // Across, up and forward for the five corners of a blade.
    const corners = [[-1, 0, 0], [1, 0, 0], [0.72, 0.55, 0.32], [-0.72, 0.55, 0.32], [0, 1, 1]] as const;
    for (const corner of [0, 1, 2, 0, 2, 3, 3, 2, 4]) {
      const [across, up, forward] = corners[corner] as (typeof corners)[number];
      positions.push(rootX + cos * forward * lean, up * height, rootZ + sin * forward * lean);
      sides.push(-sin * across, cos * across);
      const shade = (0.3 + 0.8 * up) * tone;
      colours.push(shade, shade, shade);
    }
  }
  tuft = new THREE.BufferGeometry();
  tuft.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  tuft.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  tuft.setAttribute("side", new THREE.Float32BufferAttribute(sides, 2));
  return tuft;
}

/** How much of what grows was set out when this place was built, and how much of it is being drawn. */
let sown = 1;
const drawn = {
  get value(): number {
    return Math.min(growth.value, sown);
  },
};

let grassMaterial: THREE.MeshStandardMaterial | null = null;

function bladeMaterial(): THREE.MeshStandardMaterial {
  if (grassMaterial) return grassMaterial;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.uniforms.treaders = treaders;
    shader.uniforms.thinning = drawn;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec2 side;\nuniform vec4 treaders[ 4 ];\nuniform float thinning;\n${WIND}`)
      // Every blade is lit as the lawn is, from above.
      .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );")
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalize( normalMatrix * objectNormal );")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 grassRoot = ( modelMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 ) ).xyz;
        // In the instance's matrix the first column is how wide a tuft is, and the second how high.
        float tall = length( instanceMatrix[ 1 ].xyz );
        float wide = length( instanceMatrix[ 0 ].xyz );
        float away = distance( grassRoot, cameraPosition );
        // Where there are fewer of them each is broader, so that the ground stays covered.
        float broad = mix( 0.0023, 0.0085, smoothstep( ${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, away ) ) / sqrt( thinning );
        vec3 transformed = position;
        transformed.xz += side * broad / wide;
        float up = position.y * position.y;
        vec3 bend = blown( grassRoot, 0.16 ) * up;
        float flat_ = 0.0;
        for ( int i = 0; i < 4; i ++ ) {
          vec4 foot = treaders[ i ];
          if ( foot.w <= 0.0 ) continue;
          vec2 off = grassRoot.xz - foot.xy;
          float near = ( 1.0 - smoothstep( foot.w * 0.45, foot.w, length( off ) ) ) * step( abs( grassRoot.y - foot.z ), 0.4 );
          bend.xz += normalize( off + 0.0001 ) * near * 0.9 * position.y;
          flat_ = max( flat_, near );
        }
        transformed += ( bend * mat3( instanceMatrix ) ) * tall / vec3( wide * wide, tall * tall, wide * wide );
        transformed.y *= 1.0 - 0.72 * flat_;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize( vNormal );")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( 0.05, 0.06, 0.015 );");
  };
  material.customProgramCacheKey = () => "grass";
  grassMaterial = material;
  return material;
}

const viewer = new THREE.Vector3();

/** Sets grass over a stretch of ground, wherever nothing is standing on it. */
export function sowGrass(fields: readonly GrassSpec[], footprints: readonly Footprint[]): THREE.Object3D[] {
  const plots: THREE.Object3D[] = [];
  sown = growth.value;
  const material = bladeMaterial();
  const geometry = tuftGeometry();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const colour = new THREE.Color();
  const dry = new THREE.Color();
  const daisies: THREE.Matrix4[] = [];
  const daisyTints: number[] = [];
  for (const field of fields) {
    const random = new Random(Math.round(field.min[0] * 31 + field.min[1] * 17 + 1000));
    const columns = Math.max(1, Math.round((field.max[0] - field.min[0]) / PLOT));
    const deep = Math.max(1, Math.round((field.max[1] - field.min[1]) / PLOT));
    const wide = (field.max[0] - field.min[0]) / columns;
    const long = (field.max[1] - field.min[1]) / deep;
    for (let i = 0; i < columns; i += 1) {
      for (let j = 0; j < deep; j += 1) {
        const x0 = field.min[0] + i * wide;
        const z0 = field.min[1] + j * long;
        const here = footprints.filter((print) => print.x1 > x0 && print.x0 < x0 + wide && print.z1 > z0 && print.z0 < z0 + long);
        const clear = (x: number, z: number): boolean => !here.some((print) => x > print.x0 && x < print.x1 && z > print.z0 && z < print.z1);
        const wanted = Math.round(field.density * wide * long * growth.value);
        const at: [number, number][] = [];
        for (let index = 0; index < wanted; index += 1) {
          const x = x0 + random.next() * wide;
          const z = z0 + random.next() * long;
          if (clear(x, z)) at.push([x, z]);
        }
        if (at.length === 0) continue;
        const mesh = new THREE.InstancedMesh(geometry, material, at.length);
        at.forEach(([x, z], index) => {
          // It grows in patches: longer here, drier there.
          const patch = 0.5 + 0.5 * Math.sin(x * 1.3 + Math.sin(z * 0.9) * 1.7) * Math.cos(z * 1.1 + x * 0.3);
          const tall = field.height * (0.62 + random.next() * 0.5 + patch * 0.35);
          const broad = 0.03 + field.height * 0.35;
          matrix.compose(place.set(x, field.top, z), turn.setFromAxisAngle(up, random.next() * Math.PI * 2), size.set(broad, tall, broad));
          mesh.setMatrixAt(index, matrix);
          colour.setHex(field.tint).lerp(dry.setHex(field.dry ?? 0xb0ac62), Math.max(0, 0.42 - patch * 0.5) + random.next() * 0.14);
          mesh.setColorAt(index, colour);
        });
        const all = at.length;
        const middle = new THREE.Vector3(x0 + wide / 2, field.top, z0 + long / 2);
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
          const away = Math.max(0, viewer.setFromMatrixPosition(camera.matrixWorld).distanceTo(middle) - PLOT * 0.7);
          const thin = THREE.MathUtils.smoothstep(away, NEAR, FAR);
          mesh.count = Math.max(1, Math.round(all * (drawn.value / sown) * (1 + (THINNEST - 1) * Math.sqrt(thin))));
        };
        mesh.name = "grass";
        mesh.receiveShadow = true;
        mesh.userData.noAO = true;
        mesh.computeBoundingSphere();
        plots.push(mesh);
        const flowers = Math.round((field.flowers ?? 0) * wide * long * (0.4 + random.next() * 1.4));
        const cx = x0 + random.next() * wide;
        const cz = z0 + random.next() * long;
        for (let index = 0; index < flowers; index += 1) {
          const x = cx + (random.next() + random.next() - 1) * wide * 0.8;
          const z = cz + (random.next() + random.next() - 1) * long * 0.8;
          if (x < field.min[0] || x > field.max[0] || z < field.min[1] || z > field.max[1] || footprints.some((print) => x > print.x0 && x < print.x1 && z > print.z0 && z < print.z1)) continue;
          const across = 0.7 + random.next() * 0.6;
          daisies.push(new THREE.Matrix4().compose(new THREE.Vector3(x, field.top + field.height * (0.95 + random.next() * 0.4), z), new THREE.Quaternion().setFromEuler(new THREE.Euler((random.next() - 0.5) * 0.7, random.next() * 6, (random.next() - 0.5) * 0.7)), new THREE.Vector3(across, across, across)));
          daisyTints.push((i + j) % 4 === 3 ? 0xf2c63a : (i + j) % 7 === 5 ? 0xb99be0 : 0xfbf8f0);
        }
      }
    }
  }
  if (daisies.length > 0) {
    // Petals round a yellow eye.
    const flower = new THREE.InstancedMesh(daisyGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), daisies.length);
    daisies.forEach((at, index) => {
      flower.setMatrixAt(index, at);
      flower.setColorAt(index, colour.setHex(daisyTints[index] as number));
    });
    flower.name = "daisies";
    flower.receiveShadow = true;
    flower.userData.noAO = true;
    flower.computeBoundingSphere();
    plots.push(flower);
  }
  return plots;
}

function daisyGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colours: number[] = [];
  const petals = 9;
  for (let petal = 0; petal < petals; petal += 1) {
    const a = (petal / petals) * Math.PI * 2;
    const at = (angle: number, far: number, y: number): void => {
      positions.push(Math.cos(angle) * far, y, Math.sin(angle) * far);
      colours.push(1, 1, 1);
    };
    at(a, 0.002, 0);
    at(a + 0.24, 0.0115, 0.0015);
    at(a - 0.24, 0.0115, 0.0015);
  }
  for (let side = 0; side < 6; side += 1) {
    const a = (side / 6) * Math.PI * 2;
    const b = ((side + 1) / 6) * Math.PI * 2;
    positions.push(0, 0.004, 0, Math.cos(b) * 0.0042, 0.0015, Math.sin(b) * 0.0042, Math.cos(a) * 0.0042, 0.0015, Math.sin(a) * 0.0042);
    for (let corner = 0; corner < 3; corner += 1) colours.push(0.95, 0.62, 0.05);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}
