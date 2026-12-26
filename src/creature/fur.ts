import * as THREE from "three";
import { hash3, smoothstep } from "../core/math";

/**
 * Shell fur for skinned creatures.
 *
 * The coat is drawn as a stack of instanced shells extruded from the skin
 * along each vertex's groom direction. A tiling 3D texture of strand
 * cross-sections decides, per fragment, whether a strand reaches that shell.
 * Three things make it read as fur rather than a noisy surface:
 *
 *  - strands taper and vary in length, so the silhouette is soft;
 *  - roots are dark and tips light (self-shadowing for free);
 *  - the coat has inertia. Every bone carries a small spring whose
 *    displacement bends the strands rooted on it, so fur lags when the cat
 *    launches, whips forward when it stops, and shivers after a landing.
 *
 * Skinning is extended to eight influences per vertex, because skin over a
 * joint is shared between bones *and* the muscles and fat pads on top of them.
 */

export interface FurUniforms {
  /** Number of shells drawn; also the instance count of the shell mesh. */
  furShells: { value: number };
  furNoise: { value: THREE.Data3DTexture };
  /** World metres to noise-texture coordinates (strand density). */
  furDensity: { value: number };
  /** Per-bone strand displacement, in units of strand length. */
  furLagTexture: { value: THREE.DataTexture };
  /** Constant droop in units of strand length, world space. */
  furGravity: { value: THREE.Vector3 };
  /** Darkening at the root of the coat, 0..1. */
  furRootShade: { value: number };
  furLengthScale: { value: number };
  /**
   * Something lying on the coat, a hand say: where the middle of it is in the
   * world and, in w, how far round that the coat is laid flat, metres. A w
   * of 0 is nothing there.
   */
  furPress: { value: THREE.Vector4 };
  /** Where it was a moment ago. The coat stays down for a little way behind it. */
  furPressWake: { value: THREE.Vector3 };
  /** Which way the strands under it are laid over, world space, in strand lengths. */
  furPressLag: { value: THREE.Vector3 };
}

/**
 * Tiling 3D texture of strand cross-sections.
 *  R: 1 at a strand's axis falling to 0 at its neighbour's border.
 *  G: per-strand random value (length variation).
 *  B: per-strand random value (tone variation).
 */
export function createFurNoise(size = 48, cells = 8, seed = 7): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size * 4);
  const px = new Float32Array(cells * cells * cells);
  const py = new Float32Array(cells * cells * cells);
  const pz = new Float32Array(cells * cells * cells);
  for (let k = 0; k < cells; k += 1) {
    for (let j = 0; j < cells; j += 1) {
      for (let i = 0; i < cells; i += 1) {
        const index = i + cells * (j + cells * k);
        px[index] = i + 0.15 + 0.7 * hash3(i, j, k, seed);
        py[index] = j + 0.15 + 0.7 * hash3(i, j, k, seed + 1);
        pz[index] = k + 0.15 + 0.7 * hash3(i, j, k, seed + 2);
      }
    }
  }
  const scale = cells / size;
  for (let z = 0; z < size; z += 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const fx = (x + 0.5) * scale;
        const fy = (y + 0.5) * scale;
        const fz = (z + 0.5) * scale;
        const ci = Math.floor(fx);
        const cj = Math.floor(fy);
        const ck = Math.floor(fz);
        let nearest = Infinity;
        let second = Infinity;
        let owner = 0;
        for (let dk = -1; dk <= 1; dk += 1) {
          for (let dj = -1; dj <= 1; dj += 1) {
            for (let di = -1; di <= 1; di += 1) {
              const wi = (ci + di + cells) % cells;
              const wj = (cj + dj + cells) % cells;
              const wk = (ck + dk + cells) % cells;
              const index = wi + cells * (wj + cells * wk);
              const dx = (px[index] as number) + (ci + di - wi) - fx;
              const dy = (py[index] as number) + (cj + dj - wj) - fy;
              const dz = (pz[index] as number) + (ck + dk - wk) - fz;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 < nearest) {
                second = nearest;
                nearest = d2;
                owner = index;
              } else if (d2 < second) {
                second = d2;
              }
            }
          }
        }
        const d1 = Math.sqrt(nearest);
        const d2 = Math.sqrt(second);
        // 1 on the strand axis, 0 on the Voronoi border with its neighbour.
        const profile = Math.min(1, Math.max(0, (d2 - d1) / (d2 + d1 + 1e-6) * 1.6));
        const offset = (x + size * (y + size * z)) * 4;
        data[offset] = Math.round(profile * 255);
        data[offset + 1] = Math.round(hash3(owner, 3, 5, seed + 9) * 255);
        data[offset + 2] = Math.round(hash3(owner, 11, 2, seed + 21) * 255);
        data[offset + 3] = 255;
      }
    }
  }
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** One RGBA float texel per bone: the fur displacement that bone imparts. */
export function createFurLagTexture(boneCount: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Float32Array(boneCount * 4), boneCount, 1, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

/** The strands are the same strands on everything that has fur, and working them out takes a moment: once is enough. */
let strands: THREE.Data3DTexture | null = null;

export function createFurUniforms(boneCount: number, shells: number): FurUniforms {
  return {
    furShells: { value: shells },
    furNoise: { value: (strands ??= createFurNoise()) },
    // Eight strand cells per tile, ~1.5 mm between strands.
    furDensity: { value: 1 / 0.0125 },
    furLagTexture: { value: createFurLagTexture(boneCount) },
    furGravity: { value: new THREE.Vector3(0, -0.1, 0) },
    furRootShade: { value: 0.5 },
    furLengthScale: { value: 1 },
    furPress: { value: new THREE.Vector4(0, 0, 0, 0) },
    furPressWake: { value: new THREE.Vector3() },
    furPressLag: { value: new THREE.Vector3() },
  };
}

const SKIN_PARS = /* glsl */`
#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	attribute vec4 skinIndex1;
	attribute vec4 skinWeight1;

	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif
attribute vec4 furData;
uniform float furShells;
uniform float furDensity;
uniform float furLengthScale;
uniform vec3 furGravity;
uniform vec4 furPress;
uniform vec3 furPressWake;
uniform vec3 furPressLag;
uniform highp sampler2D furLagTexture;
varying float vFurHeight;
varying float vFurLength;
varying vec3 vFurCoord;
`;

/** Blends up to eight bone matrices; weights beyond the first set are usually zero. */
const SKIN_BASE = /* glsl */`
#ifdef USE_SKINNING
	mat4 creatureSkin = skinWeight.x * getBoneMatrix( skinIndex.x );
	if ( skinWeight.y > 0.0 ) creatureSkin += skinWeight.y * getBoneMatrix( skinIndex.y );
	if ( skinWeight.z > 0.0 ) creatureSkin += skinWeight.z * getBoneMatrix( skinIndex.z );
	if ( skinWeight.w > 0.0 ) creatureSkin += skinWeight.w * getBoneMatrix( skinIndex.w );
	if ( skinWeight1.x > 0.0 ) creatureSkin += skinWeight1.x * getBoneMatrix( skinIndex1.x );
	if ( skinWeight1.y > 0.0 ) creatureSkin += skinWeight1.y * getBoneMatrix( skinIndex1.y );
	if ( skinWeight1.z > 0.0 ) creatureSkin += skinWeight1.z * getBoneMatrix( skinIndex1.z );
	if ( skinWeight1.w > 0.0 ) creatureSkin += skinWeight1.w * getBoneMatrix( skinIndex1.w );
	creatureSkin = bindMatrixInverse * creatureSkin * bindMatrix;
#else
	mat4 creatureSkin = mat4( 1.0 );
#endif
`;

const SKIN_NORMAL = /* glsl */`
	objectNormal = normalize( ( creatureSkin * vec4( objectNormal, 0.0 ) ).xyz );
`;

const SKIN_POSITION = /* glsl */`
	transformed = ( creatureSkin * vec4( transformed, 1.0 ) ).xyz;
	vFurLength = furData.w * furLengthScale;
	vFurCoord = position * furDensity;
	vFurHeight = 0.0;
	#if defined( FUR_SHELL ) || defined( FUR_COAT )
		#ifdef FUR_COAT
			float furShell = FUR_COAT;
		#else
			float furShell = ( float( gl_InstanceID ) + 1.0 ) / furShells;
		#endif
		vFurHeight = furShell;
		vec3 furStrand = normalize( ( creatureSkin * vec4( furData.xyz, 0.0 ) ).xyz );
		vec3 furLag = furGravity;
		#ifdef USE_SKINNING
			furLag += skinWeight.x * texelFetch( furLagTexture, ivec2( int( skinIndex.x ), 0 ), 0 ).xyz;
			furLag += skinWeight.y * texelFetch( furLagTexture, ivec2( int( skinIndex.y ), 0 ), 0 ).xyz;
			furLag += skinWeight.z * texelFetch( furLagTexture, ivec2( int( skinIndex.z ), 0 ), 0 ).xyz;
			furLag += skinWeight.w * texelFetch( furLagTexture, ivec2( int( skinIndex.w ), 0 ), 0 ).xyz;
		#endif
		// Under a hand, and for a little way behind where it has been, the coat lies down.
		float furPressed = 0.0;
		if ( furPress.w > 0.0 ) {
			vec3 furWake = furPressWake - furPress.xyz;
			float furBehind = clamp( dot( transformed - furPress.xyz, furWake ) / max( dot( furWake, furWake ), 1e-8 ), 0.0, 1.0 );
			float furAway = distance( transformed, furPress.xyz + furWake * furBehind );
			furPressed = ( 1.0 - smoothstep( 0.55, 1.0, furAway / furPress.w ) ) * ( 1.0 - 0.7 * furBehind );
			furLag += furPressLag * furPressed;
		}
		// A strand is a cantilever: the root follows the skin, the tip trails.
		vec3 furOffset = furStrand * furShell + furLag * ( furShell * furShell );
		// Never let a strand dive back under the skin it grows from.
		float furLift = dot( furOffset, objectNormal );
		furOffset += objectNormal * max( 0.0, furShell * mix( 0.25, 0.07, furPressed ) - furLift );
		transformed += normalize( furOffset ) * ( furShell * vFurLength );
	#endif
`;

const FRAGMENT_PARS = /* glsl */`
uniform highp sampler3D furNoise;
uniform float furRootShade;
varying float vFurHeight;
varying float vFurLength;
varying vec3 vFurCoord;
`;

const FRAGMENT_COLOR = /* glsl */`
	#ifdef FUR_SHELL
		if ( vFurLength < 0.0005 ) discard;
		vec4 furSample = texture( furNoise, vFurCoord );
		// Guard hairs are longer than the undercoat.
		float furReach = mix( 0.5, 1.0, furSample.g * furSample.g );
		float furH = vFurHeight / furReach;
		if ( furH > 1.0 ) discard;
		// Strands are fat and merged at the root, fine at the tip. Seen edge-on
		// the shells would show as separate sheets, so strands thicken towards
		// the silhouette to close the gaps.
		float furFacing = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
		float furTaper = mix( 0.06, 0.9, furH * sqrt( furH ) ) * mix( 0.3, 1.0, smoothstep( 0.05, 0.6, furFacing ) );
		if ( furSample.r < furTaper ) discard;
		float furShade = mix( furRootShade, 1.0, pow( vFurHeight, 0.75 ) );
		diffuseColor.rgb *= furShade * mix( 0.84, 1.14, furSample.b );
	#else
		// Skin under a coat sits in its shadow; bare leather does not.
		// underFurShade() below is the same sum.
		diffuseColor.rgb *= mix( 1.0, furRootShade, smoothstep( 0.0005, 0.003, vFurLength ) );
	#endif
`;

/**
 * The sheen on a coat is light passed along between the hairs, and what the
 * hairs do not soak up of it: pale fur glows in the sun and black fur barely
 * does. Left the same on both, a black cat with the sun on its back is the
 * colour of milky tea.
 */
const FRAGMENT_SHEEN = /* glsl */`
	#if defined( USE_SHEEN ) && defined( USE_COLOR )
		float furPale = dot( vColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
		material.sheenColor *= mix( 0.14, 1.0, smoothstep( 0.0, 0.16, furPale ) );
	#endif
`;

/**
 * Which surface of a creature a material draws: its skin; one of the shells
 * of fur stacked over the skin (the mesh is drawn once for each); or its
 * coat as one solid thing, the skin pushed out to where the fur stops being
 * thick. Nothing is ever shown in the last: it is the shape of the animal
 * for whatever needs one shape, and the skin under a long coat is not it.
 */
export type CreatureLayer = "skin" | "shell" | "coat";

/**
 * How far up the strands the coat is taken to end, as a solid thing: 0 the
 * skin .. 1 the tips of the longest. The outer half of a coat is too thin to
 * hide what is behind it, and a shape that takes that half in shows as a
 * pale line round the animal wherever it stands against something shaded.
 */
const COAT_HEIGHT = 0.45;

/** Patches a built-in material's shaders for eight-bone skinning and, for anything but the skin, for fur. */
export function installCreatureShader(
  material: THREE.Material & { defines?: Record<string, unknown> },
  uniforms: FurUniforms,
  layer: CreatureLayer,
): void {
  const defines = layer === "shell" ? { FUR_SHELL: "" } : layer === "coat" ? { FUR_COAT: COAT_HEIGHT.toFixed(3) } : {};
  material.defines = { ...(material.defines ?? {}), ...defines };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <skinning_pars_vertex>", SKIN_PARS)
      .replace("#include <skinbase_vertex>", SKIN_BASE)
      .replace("#include <skinnormal_vertex>", SKIN_NORMAL)
      .replace("#include <skinning_vertex>", SKIN_POSITION);
    if (shader.fragmentShader.includes("#include <color_fragment>")) {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAGMENT_COLOR}`)
        .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>\n${FRAGMENT_SHEEN}`);
    }
  };
  material.customProgramCacheKey = () => `creature-${layer}`;
}

export interface FurMaterials {
  readonly skin: THREE.MeshPhysicalMaterial;
  readonly shell: THREE.MeshPhysicalMaterial;
  readonly depth: THREE.MeshDepthMaterial;
  readonly uniforms: FurUniforms;
}

/** How skin takes the light, furred or bare. Anything that is to pass for skin is given the same. */
export const SKIN_SURFACE = {
  roughness: 0.82,
  metalness: 0,
  sheen: 0.55,
  sheenRoughness: 0.55,
  sheenColor: 0xfff2e0,
} as const;

/** How dark skin is drawn under fur of a given length, as the skin's shader works it out. */
export function underFurShade(length: number, rootShade: number): number {
  return 1 + (rootShade - 1) * smoothstep(0.0005, 0.003, length);
}

export function createFurMaterials(boneCount: number, shells: number): FurMaterials {
  const uniforms = createFurUniforms(boneCount, shells);
  const common = { vertexColors: true, ...SKIN_SURFACE, sheenColor: new THREE.Color(SKIN_SURFACE.sheenColor) };
  const skin = new THREE.MeshPhysicalMaterial(common);
  const shell = new THREE.MeshPhysicalMaterial(common);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  installCreatureShader(skin, uniforms, "skin");
  installCreatureShader(shell, uniforms, "shell");
  installCreatureShader(depth, uniforms, "skin");
  return { skin, shell, depth, uniforms };
}
