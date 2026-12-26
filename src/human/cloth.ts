import * as THREE from "three";
import { HumanRegion, type HumanLandmarks } from "./human-anatomy";
import type { Look } from "./look";

/**
 * What people and their clothes are made of, as far as light is concerned.
 *
 * One skin is grown over somebody, clothes and all, and `stuffs` says of each
 * point of it how much is jumper, trousers, hair and shoe; whatever is left
 * is them. The stitches of a jumper and the weave of a shirt are drawn from
 * how far round and how far along the body a point is (`weave`), since there
 * is no picture to wrap round anybody.
 */


const PATTERNS = { plain: 0, stripes: 1, check: 2, band: 3 } as const;
const OVER = { hivis: 1, gilet: 2 } as const;

const VERTEX_PARS = /* glsl */`
attribute vec4 stuffs;
attribute vec2 weave;
varying vec4 vStuffs;
varying vec2 vWeave;
varying vec3 vAtRest;
`;

const FRAGMENT_PARS = /* glsl */`
varying vec4 vStuffs;
varying vec2 vWeave;
varying vec3 vAtRest;
uniform vec3 clothAccent;
uniform vec3 clothOver;
uniform vec3 clothSkin;
uniform vec2 clothHat; // the height of the hat, and whether the hair is combed
uniform vec4 clothKind; // knitted, pattern, what is worn over it, how the neck is
float clothRough;

// How much of a pattern of this fineness can be made out from here.
float clothSeen( float coordinate ) { return smoothstep( 0.6, 0.12, fwidth( coordinate ) ); }
`;

const FRAGMENT_COLOR = /* glsl */`
	float top = smoothstep( 0.35, 0.65, vStuffs.x );
	float legs = smoothstep( 0.35, 0.65, vStuffs.y );
	float hairs = smoothstep( 0.35, 0.65, vStuffs.z );
	float shoes = smoothstep( 0.35, 0.65, vStuffs.w );
	// Whatever hair a hat is on is flat under it.
	if ( vAtRest.y > clothHat.x ) discard;
	float u = vWeave.x;
	float v = vWeave.y;
	float arm = step( 0.172 + ( 1.365 - vAtRest.y ) * 0.62, abs( vAtRest.x ) );
	if ( top > 0.0 ) {
		vec3 cloth = diffuseColor.rgb;
		if ( clothKind.y > 0.5 && clothKind.y < 1.5 ) {
			cloth = mix( cloth, clothAccent, smoothstep( 0.47, 0.5, abs( fract( v / 0.052 ) - 0.5 ) * 2.0 ) );
		} else if ( clothKind.y > 1.5 && clothKind.y < 2.5 ) {
			float a = smoothstep( 0.42, 0.46, abs( fract( u / 0.05 ) - 0.5 ) * 2.0 );
			float b = smoothstep( 0.42, 0.46, abs( fract( v / 0.05 ) - 0.5 ) * 2.0 );
			float line = step( 0.93, abs( fract( u / 0.05 + 0.25 ) - 0.5 ) * 2.0 ) + step( 0.93, abs( fract( v / 0.05 + 0.25 ) - 0.5 ) * 2.0 );
			cloth = mix( cloth, clothAccent, 0.42 * ( a + b ) );
			cloth *= 1.0 - 0.3 * min( line, 1.0 );
		} else if ( clothKind.y > 2.5 ) {
			cloth = mix( cloth, clothAccent, step( 1.215, v ) * step( v, 1.275 ) );
		}
		if ( clothKind.z > 0.5 && arm < 0.5 ) {
			cloth = clothOver;
			if ( clothKind.z < 1.5 ) {
				float band = step( 1.055, v ) * step( v, 1.1 ) + step( 1.175, v ) * step( v, 1.22 );
				float brace = step( 0.085, abs( vAtRest.x ) ) * step( abs( vAtRest.x ), 0.122 ) * step( 1.2, v );
				cloth = mix( cloth, vec3( 0.62, 0.64, 0.64 ), min( band + brace, 1.0 ) );
			} else {
				// Quilted: a seam every so often, and the stuffing full between them.
				float seam = abs( fract( v / 0.05 ) - 0.5 ) * 2.0;
				cloth *= 0.62 + 0.48 * sqrt( 1.0 - pow( seam, 3.0 ) );
			}
			// The front, where it does up.
			cloth *= 1.0 - 0.55 * smoothstep( 0.0032, 0.0012, abs( vAtRest.x ) ) * step( 0.0, vAtRest.z );
		}
		if ( clothKind.x > 0.5 && clothKind.z < 0.5 || clothKind.x > 0.5 && arm > 0.5 ) {
			float column = u / 0.0062;
			float row = v / 0.0052 + abs( fract( column ) - 0.5 ) * 1.1;
			float stitch = ( 0.5 + 0.5 * cos( row * 6.2832 ) ) * ( 1.0 - 1.3 * abs( fract( column ) - 0.5 ) );
			cloth *= mix( 1.0, 0.72 + 0.62 * stitch, clothSeen( column ) );
		} else {
			float thread = ( u + v ) / 0.0026;
			cloth *= mix( 1.0, 0.94 + 0.12 * sin( thread * 6.2832 ), clothSeen( thread ) );
		}
		float front = step( 0.0, vAtRest.z );
		if ( clothKind.w > 1.5 && clothKind.z < 0.5 ) {
			// A shirt does up down the front, with a button every hand's breadth.
			float edge = smoothstep( 0.0016, 0.0006, abs( vAtRest.x - 0.012 ) ) * front;
			cloth *= 1.0 - 0.3 * edge;
			vec2 button = vec2( vAtRest.x, ( fract( vAtRest.y / 0.085 ) - 0.5 ) * 0.085 );
			cloth = mix( cloth, clothAccent * 0.9, front * smoothstep( 0.0052, 0.0042, length( button ) ) );
		}
		if ( clothKind.w > 2.5 ) {
			float bare = front * step( abs( vAtRest.x ), ( vAtRest.y - 1.33 ) * 0.42 ) * step( 1.33, vAtRest.y );
			cloth = mix( cloth, clothSkin, bare );
		}
		diffuseColor.rgb = mix( diffuseColor.rgb, cloth, top );
	}
	if ( legs > 0.0 ) {
		float thread = ( u + v ) / 0.0028;
		float twill = mix( 1.0, 0.92 + 0.16 * sin( thread * 6.2832 ), clothSeen( thread ) );
		// Paler where they have been sat in and knelt on.
		float worn = smoothstep( 0.2, 0.0, abs( v - 0.7 ) ) * smoothstep( 0.02, 0.06, vAtRest.z );
		// The seam down the outside.
		float seam = smoothstep( 0.0024, 0.001, abs( abs( u ) - 0.0942 ) );
		diffuseColor.rgb *= mix( 1.0, twill * ( 1.0 + 0.18 * worn ) * ( 1.0 - 0.25 * seam ), legs );
	}
	if ( hairs > 0.0 ) {
		float strand = u * 620.0 + sin( v * 46.0 ) * 1.6;
		float lock = 0.5 + 0.28 * sin( strand ) + 0.22 * sin( strand * 2.7 + 1.0 );
		diffuseColor.rgb *= mix( 1.0, 0.72 + 0.56 * lock, hairs * clothHat.y * clothSeen( strand * 0.3 ) );
	}
	clothRough = 0.56 + 0.4 * top + 0.36 * legs - 0.02 * hairs - 0.06 * shoes;
`;

/** The one material all of somebody is drawn with. */
export function clothMaterial(look: Look, skin: THREE.Color): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const over = look.over === "hivis" || look.over === "gilet" ? OVER[look.over] : 0;
  const uniforms = {
    clothAccent: { value: new THREE.Color(look.accent) },
    clothOver: { value: new THREE.Color(look.overColour) },
    clothSkin: { value: skin },
    clothHat: { value: new THREE.Vector2(look.hat ? 1.655 : 9, look.hair === "curls" ? 0.25 : 1) },
    clothKind: { value: new THREE.Vector4(look.cloth === "knit" ? 1 : 0, PATTERNS[look.pattern], over, look.neck === "open" ? 3 : look.neck === "shirt" ? 2 : 0) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvStuffs = stuffs;\n\tvWeave = weave;\n\tvAtRest = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAGMENT_COLOR}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clothRough;");
  };
  material.customProgramCacheKey = () => "cloth";
  return material;
}

/** Works out `stuffs` and `weave` for every point of a grown body. */
export function clothAttributes(positions: Float32Array, regions: Float32Array, regionCount: number, marks: HumanLandmarks): { stuffs: Float32Array; weave: Float32Array } {
  const count = positions.length / 3;
  const stuffs = new Float32Array(count * 4);
  const weave = new Float32Array(count * 2);
  const [sx, sy] = marks.shoulder.L;
  const [wx, wy] = marks.wrist.L;
  const long = Math.hypot(wx - sx, wy - sy);
  const ax = (wx - sx) / long;
  const ay = (wy - sy) / long;
  const { HAIR, TOP, TROUSERS, SLIPPERS, SLEEVE } = HumanRegion;
  for (let index = 0; index < count; index += 1) {
    const x = positions[index * 3] as number;
    const y = positions[index * 3 + 1] as number;
    const z = positions[index * 3 + 2] as number;
    const share = (region: number): number => regions[index * regionCount + region] as number;
    const sleeve = share(SLEEVE);
    const top = share(TOP) + sleeve;
    stuffs[index * 4] = top;
    stuffs[index * 4 + 1] = share(TROUSERS);
    stuffs[index * 4 + 2] = share(HAIR);
    stuffs[index * 4 + 3] = share(SLIPPERS);
    let u: number;
    let v = y;
    if (sleeve > share(TOP) && sleeve > 0.2) {
      // Along the arm, and round it, starting from the seam underneath.
      const dx = Math.abs(x) - sx;
      const dy = y - sy;
      const along = dx * ax + dy * ay;
      const out = dx * -ay + dy * ax;
      u = Math.atan2(z, out) * 0.045;
      v = sy - along;
    } else if (share(TROUSERS) > 0.4) u = Math.atan2(Math.abs(x) - 0.098, z) * 0.06 * Math.sign(x || 1);
    else u = Math.atan2(x, z) * (share(HAIR) > 0.3 ? 0.1 : 0.15);
    weave[index * 2] = u;
    weave[index * 2 + 1] = v;
  }
  return { stuffs, weave };
}
