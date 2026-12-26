import * as THREE from "three";
import {
  asphaltSurface,
  bake,
  barkSurface,
  boardSurface,
  brickSurface,
  cobbleSurface,
  fabricSurface,
  feltSurface,
  flagSurface,
  gravelSurface,
  pileSurface,
  plankSurface,
  plasterSurface,
  rockSurface,
  roofTileSurface,
  sandSurface,
  soilSurface,
  stuccoSurface,
  tileSurface,
  turfSurface,
  woodSurface,
  type SurfaceMaps,
  type SurfacePoint,
} from "./textures";
import { breeze } from "./breeze";

/**
 * What things are made of: one material for each kind of surface, shared by
 * every piece of every place.
 *
 * A material is made the first time something is built of it and kept: the
 * maps take a moment to draw, and a place with a tram, a hatch and four
 * doors in it is a dozen builders, not one. A piece's own colour is in its
 * vertices, so one brick serves every brick house.
 *
 * Out of doors a surface is seen by the ten metres and not by the one, and
 * a texture that repeats every ninety centimetres shows it. So those also
 * vary slowly from place to place (`macro`), and are dirtier near the
 * ground, where the rain splashes (`splash`). Both are worked out from
 * where in the world the surface is and cost no texture.
 */

export type SurfaceKind =
  | "wood"
  | "planks"
  | "plaster"
  | "fabric"
  | "tile"
  | "pile"
  | "metal"
  | "ceramic"
  | "plastic"
  | "matte"
  | "glass"
  | "glow"
  | "brick"
  | "stucco"
  | "flags"
  | "cobble"
  | "asphalt"
  | "soil"
  | "turf"
  | "rock"
  | "snowrock"
  | "mossrock"
  | "bark"
  | "rooftile"
  | "boards"
  | "gravel"
  | "sand"
  | "felt"
  | "paint"
  | "pane"
  | "water";

/** How big one repeat of each texture is in the world, metres. */
export const REPEAT: Record<SurfaceKind, number> = {
  wood: 0.9,
  planks: 1.12,
  plaster: 1.4,
  fabric: 0.3,
  tile: 0.6,
  pile: 0.5,
  metal: 1,
  ceramic: 1,
  plastic: 1,
  matte: 1,
  glass: 1,
  glow: 1,
  brick: 0.9,
  stucco: 1.6,
  flags: 1.5,
  cobble: 0.95,
  asphalt: 1.8,
  soil: 0.9,
  turf: 1.3,
  rock: 2.2,
  snowrock: 2.2,
  mossrock: 2.2,
  bark: 0.8,
  rooftile: 1.5,
  boards: 1.1,
  gravel: 0.7,
  sand: 1.2,
  felt: 2,
  paint: 1,
  pane: 1,
  water: 1,
};

/** Kinds that are laid in level courses: whichever way a wall of them faces, `u` runs along it and `v` up it. */
export const COURSED: ReadonlySet<SurfaceKind> = new Set<SurfaceKind>(["brick", "stucco", "rock", "snowrock", "mossrock"]);

interface Weathering {
  /** What is between the bricks. */
  readonly accent?: number;
  /** How much lighter and darker it gets from one part of it to another, 0..1. */
  readonly macro?: number;
  /** How far apart those parts are, metres. */
  readonly reach?: number;
  /** A colour that the darker parts lean to. */
  readonly stain?: number;
  /** How dirty it is at the foot of it, 0..1, and how far up that goes, metres. */
  readonly splash?: number;
  readonly splashHeight?: number;
  /** What is lying on whatever part of it faces up: snow, or moss. */
  readonly cap?: number;
}

const NOISE = /* glsl */ `
  float surfaceHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float surfaceNoise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( surfaceHash( i ), surfaceHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( surfaceHash( i + vec2( 0.0, 1.0 ) ), surfaceHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
  }
`;

const WORLD_VERTEX = /* glsl */ `
  #include <project_vertex>
  vSurfaceAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
`;
const CAP_VERTEX = /* glsl */ `
  vSurfaceUp = ( modelMatrix * vec4( objectNormal, 0.0 ) ).y;
`;

/** Gives a standard material its joints and its weather. */
function weather(material: THREE.MeshStandardMaterial, how: Weathering): THREE.MeshStandardMaterial {
  const accent = new THREE.Color(how.accent ?? 0);
  const stain = new THREE.Color(how.stain ?? 0x6a6a5a);
  const cap = new THREE.Color(how.cap ?? 0);
  const joints = how.accent !== undefined && material.roughnessMap !== null;
  const splash = how.splash ?? 0;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceAccent = { value: accent };
    shader.uniforms.surfaceStain = { value: stain };
    const capped = how.cap !== undefined;
    shader.uniforms.surfaceCap = { value: cap };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vSurfaceAt;${capped ? "\nvarying float vSurfaceUp;" : ""}`)
      .replace("#include <project_vertex>", WORLD_VERTEX + (capped ? CAP_VERTEX : ""));
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${capped ? "varying float vSurfaceUp;\nuniform vec3 surfaceCap;\n" : ""}varying vec3 vSurfaceAt;\nuniform vec3 surfaceAccent;\nuniform vec3 surfaceStain;\n${NOISE}`)
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        ${joints ? "diffuseColor.rgb = mix( diffuseColor.rgb, surfaceAccent, texture2D( roughnessMap, vRoughnessMapUv ).r );" : ""}
        {
          vec2 at = ( vSurfaceAt.xz + vSurfaceAt.y * vec2( 0.31, 0.83 ) ) / ${(how.reach ?? 2.4).toFixed(3)};
          float patches = surfaceNoise( at ) * 0.62 + surfaceNoise( at * 3.1 + 7.7 ) * 0.38;
          float worn = ( 0.5 - patches ) * 2.0 * ${(how.macro ?? 0.2).toFixed(3)};
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * surfaceStain * 1.6, clamp( worn, 0.0, 1.0 ) );
          diffuseColor.rgb *= 1.0 + clamp( -worn, 0.0, 1.0 ) * 0.5;
          ${
            splash > 0
              ? `float foot = smoothstep( ${(how.splashHeight ?? 0.5).toFixed(3)}, 0.0, vSurfaceAt.y + ( patches - 0.5 ) * 0.5 );
          diffuseColor.rgb *= mix( vec3( 1.0 ), surfaceStain * 1.25, foot * ${splash.toFixed(3)} );`
              : ""
          }
          ${
            capped
              ? `float lying = vSurfaceUp + ( surfaceNoise( vSurfaceAt.xz * 3.3 + vSurfaceAt.y * 2.1 ) - 0.5 ) * 0.34 + ( surfaceNoise( vSurfaceAt.xz * 11.0 ) - 0.5 ) * 0.2;
          diffuseColor.rgb = mix( diffuseColor.rgb, surfaceCap * ( 0.92 + patches * 0.12 ), smoothstep( 0.6, 0.7, lying ) );`
              : ""
          }
        }`,
      );
  };
  const key = `weather-${joints}-${how.cap !== undefined}-${how.macro ?? 0.2}-${how.reach ?? 2.4}-${splash}-${how.splashHeight ?? 0.5}`;
  material.customProgramCacheKey = () => key;
  return material;
}

/** Water going somewhere: two sets of ripples crossing, and the sky in it. */
function water(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.07, metalness: 0, transparent: true, opacity: 0.84, envMapIntensity: 2.6 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSurfaceAt;").replace("#include <project_vertex>", WORLD_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vSurfaceAt;\nuniform float breeze;\n${NOISE}
        float ripple( vec2 p ) {
          return surfaceNoise( p * vec2( 2.2, 5.0 ) + vec2( breeze * 1.1, 0.0 ) ) * 0.55
            + surfaceNoise( p * vec2( 6.0, 11.0 ) + vec2( breeze * 1.9, breeze * 0.35 ) ) * 0.3
            + surfaceNoise( p * vec2( 17.0, 21.0 ) + vec2( breeze * 2.4, -breeze * 0.6 ) ) * 0.15;
        }`)
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        float here = ripple( vSurfaceAt.xz );
        vec2 slope = vec2( ripple( vSurfaceAt.xz + vec2( 0.03, 0.0 ) ) - here, ripple( vSurfaceAt.xz + vec2( 0.0, 0.03 ) ) - here ) / 0.03;
        normal = normalize( ( viewMatrix * vec4( normalize( vec3( -slope.x * 0.09, 1.0, -slope.y * 0.09 ) ), 0.0 ) ).xyz );
        // Where it breaks over something it goes white.
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.92, 0.94 ), smoothstep( 0.74, 0.86, here ) * 0.5 );`,
      );
  };
  material.customProgramCacheKey = () => "running-water";
  return material;
}

const textured = typeof document !== "undefined";
const made = new Map<SurfaceKind, THREE.Material>();

type Recipe = { readonly size: number; readonly relief: number; readonly bump: number; readonly surface: (u: number, v: number, out: SurfacePoint) => void; readonly weather?: Weathering };

/** The kinds that have a texture: how big it is, how deep, and how it wears. */
const TEXTURED: Partial<Record<SurfaceKind, Recipe>> = {
  wood: { size: 512, relief: 2.2, bump: 0.35, surface: woodSurface },
  planks: { size: 1024, relief: 3, bump: 0.7, surface: plankSurface },
  plaster: { size: 512, relief: 1.2, bump: 0.18, surface: plasterSurface },
  fabric: { size: 512, relief: 2.4, bump: 0.5, surface: fabricSurface },
  tile: { size: 512, relief: 3, bump: 0.8, surface: tileSurface },
  pile: { size: 512, relief: 2.5, bump: 0.6, surface: pileSurface },
  brick: { size: 512, relief: 4, bump: 0.9, surface: brickSurface, weather: { accent: 0xbfb3a0, macro: 0.3, reach: 2.6, stain: 0x8a7a6c, splash: 0.5, splashHeight: 0.55 } },
  stucco: { size: 512, relief: 2.6, bump: 0.5, surface: stuccoSurface, weather: { macro: 0.28, reach: 2.2, stain: 0x9a917f, splash: 0.6, splashHeight: 0.6 } },
  flags: { size: 1024, relief: 4, bump: 0.8, surface: flagSurface, weather: { accent: 0x5c5a40, macro: 0.3, reach: 1.7, stain: 0x8c8878 } },
  cobble: { size: 512, relief: 5, bump: 0.9, surface: cobbleSurface, weather: { accent: 0x3c362e, macro: 0.36, reach: 1.9, stain: 0x7d766a } },
  asphalt: { size: 1024, relief: 2.4, bump: 0.55, surface: asphaltSurface, weather: { macro: 0.34, reach: 2.8, stain: 0x8a8a8c } },
  soil: { size: 512, relief: 5, bump: 1, surface: soilSurface, weather: { macro: 0.3, reach: 1.1, stain: 0x8a7c6c } },
  turf: { size: 512, relief: 4, bump: 0.45, surface: turfSurface, weather: { macro: 0.42, reach: 3.4, stain: 0xa69a62 } },
  rock: { size: 1024, relief: 9, bump: 1, surface: rockSurface, weather: { accent: 0x9aa07a, macro: 0.4, reach: 2.4, stain: 0x8a8478 } },
  snowrock: { size: 1024, relief: 9, bump: 1, surface: rockSurface, weather: { accent: 0x9aa07a, macro: 0.4, reach: 2.4, stain: 0x8a8478, cap: 0xf4f7fa } },
  mossrock: { size: 1024, relief: 9, bump: 1, surface: rockSurface, weather: { accent: 0x9aa07a, macro: 0.4, reach: 2.4, stain: 0x8a8478, cap: 0x74863f } },
  bark: { size: 512, relief: 7, bump: 1, surface: barkSurface, weather: { macro: 0.24, reach: 0.7, stain: 0x7a8262 } },
  rooftile: { size: 512, relief: 5, bump: 0.9, surface: roofTileSurface, weather: { accent: 0x7c8458, macro: 0.3, reach: 1.8, stain: 0x867e74 } },
  boards: { size: 1024, relief: 4, bump: 0.7, surface: boardSurface, weather: { macro: 0.24, reach: 1.6, stain: 0x8c8474, splash: 0.45, splashHeight: 0.4 } },
  gravel: { size: 512, relief: 5, bump: 1, surface: gravelSurface, weather: { macro: 0.26, reach: 1.4, stain: 0x8f8a7c } },
  sand: { size: 512, relief: 3, bump: 0.5, surface: sandSurface, weather: { macro: 0.16, reach: 1.4, stain: 0xa89a82 } },
  felt: { size: 1024, relief: 2.6, bump: 0.6, surface: feltSurface, weather: { macro: 0.4, reach: 2.2, stain: 0x807c74 } },
};

const baked = new Map<Recipe["surface"], SurfaceMaps>();

/** The maps for a recipe. Bare rock and rock with snow on it are the same rock. */
function drawn(recipe: Recipe): SurfaceMaps {
  let maps = baked.get(recipe.surface);
  if (!maps) {
    maps = bake(recipe.size, recipe.relief, recipe.surface);
    baked.set(recipe.surface, maps);
  }
  return maps;
}

function make(kind: SurfaceKind): THREE.Material {
  const recipe = TEXTURED[kind];
  if (recipe) {
    const maps = textured ? drawn(recipe) : {};
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, normalScale: new THREE.Vector2(recipe.bump, recipe.bump), ...maps });
    return recipe.weather && textured ? weather(material, recipe.weather) : material;
  }
  switch (kind) {
    case "metal":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.92 });
    case "ceramic":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16 });
    case "plastic":
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 });
    // Car paint: colour under lacquer.
    case "paint":
      return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.1, clearcoat: 0.9, clearcoatRoughness: 0.08 });
    case "glass":
      return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 });
    // A window seen from outside: mostly what is in front of it, and a little of what is behind.
    case "pane":
      return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.03, transparent: true, opacity: 0.42, depthWrite: false, envMapIntensity: 4, specularIntensity: 1, ior: 1.9 });
    case "glow":
      return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });
    case "water":
      return water();
    default:
      return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  }
}

/** What a kind of surface is drawn with. */
export function surfaceMaterial(kind: SurfaceKind): THREE.Material {
  let material = made.get(kind);
  if (!material) {
    material = make(kind);
    made.set(kind, material);
  }
  return material;
}
