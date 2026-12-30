import * as THREE from "three";
import { clamp, clamp01, lerp, smoothstep } from "../core/math";
import type { CreatureSkeleton } from "../creature/creature-skeleton";
import type { CatAnatomy } from "./anatomy";
import type { CoatStyle } from "./coat";

/**
 * Cat eyes: a procedural iris under a clear-coated cornea, a slit pupil that
 * dilates, and lids that actually close. Eyes carry most of a cat's
 * expression, so pupil size, gaze and lid aperture are all driven by behaviour
 * (alertness, light, mood) rather than by canned blinks alone.
 */

const IRIS_PARS_VERTEX = /* glsl */`
varying vec3 vEyeLocal;
`;

const IRIS_PARS_FRAGMENT = /* glsl */`
varying vec3 vEyeLocal;
uniform vec3 irisOuter;
uniform vec3 irisInner;
uniform float pupilDilation;
`;

const IRIS_COLOR = /* glsl */`
	vec3 eyeDir = normalize( vEyeLocal );
	// Coordinates across the iris disc; 1.0 is the limbus.
	vec2 irisUv = eyeDir.xy / 0.83;
	float irisRadius = length( irisUv );
	float pupilWidth = mix( 0.07, 0.86, pupilDilation );
	float pupilHeight = mix( 0.70, 0.87, smoothstep( 0.35, 1.0, pupilDilation ) );
	// A lens shape: a pointed slit when constricted, an almond half-way, and quite round when wide, with a thin ring of iris left round it.
	float pupilShape = pow( abs( irisUv.x ) / pupilWidth, mix( 1.6, 2.0, pupilDilation ) ) + pow( abs( irisUv.y ) / pupilHeight, mix( 2.6, 2.0, pupilDilation ) );
	float pupilMask = 1.0 - smoothstep( 0.86, 1.06, pupilShape );
	float fibreAngle = atan( irisUv.y, irisUv.x );
	float fibres = 0.5 + 0.5 * sin( fibreAngle * 52.0 + sin( irisRadius * 21.0 + fibreAngle * 3.0 ) * 1.6 );
	vec3 irisColor = mix( irisInner, irisOuter, smoothstep( 0.18, 0.78, irisRadius ) );
	irisColor *= mix( 0.74, 1.1, fibres * smoothstep( 0.15, 0.55, irisRadius ) );
	irisColor *= 1.0 - 0.72 * smoothstep( 0.80, 1.0, irisRadius );
	irisColor *= 0.82 + 0.3 * smoothstep( -0.9, 0.9, irisUv.y );
	vec3 eyeColor = mix( irisColor, vec3( 0.006, 0.005, 0.005 ), pupilMask );
	eyeColor = mix( eyeColor, vec3( 0.03, 0.022, 0.018 ), smoothstep( 0.97, 1.05, irisRadius ) );
	eyeColor = mix( vec3( 0.02, 0.015, 0.012 ), eyeColor, smoothstep( -0.05, 0.12, eyeDir.z ) );
	diffuseColor.rgb = eyeColor;
`;

const UPPER_CAP = 1.3;
const LOWER_CAP = 1.1;
const LID_SLANT = 0.3;
/** How far round the ball a lid comes at the corners of the eye, where the two of them meet: further than in the middle, which is what makes an almond of the opening. */
const CORNER_CAP = Math.PI / 2 + 0.14;
/** How far round it comes in a direction: `across` is 1 towards either corner and 0 straight ahead. */
const lidReach = (cap: number, across: number): number => lerp(cap, Math.max(cap, CORNER_CAP), smoothstep(0.12, 0.95, Math.abs(across)));

interface Eye {
  readonly socket: THREE.Object3D;
  readonly ball: THREE.Mesh;
  readonly upperLid: THREE.Object3D;
  readonly lowerLid: THREE.Object3D;
  readonly side: number;
}

export class CatEyes {
  private readonly eyes: Eye[] = [];
  /** Each lid's own geometry, with how far round the eye it reaches, so that it can be coloured again. */
  private readonly lids: { readonly geometry: THREE.BufferGeometry; readonly cap: number }[] = [];
  private readonly lidRadius: number;
  private readonly uniforms = {
    irisOuter: { value: new THREE.Color() },
    irisInner: { value: new THREE.Color() },
    pupilDilation: { value: 0.5 },
  };
  readonly material: THREE.MeshPhysicalMaterial;

  constructor(skeleton: CreatureSkeleton, anatomy: CatAnatomy, style: CoatStyle) {
    const radius = anatomy.landmarks.eyeRadius;
    this.lidRadius = radius * 1.045;

    this.material = new THREE.MeshPhysicalMaterial({
      roughness: 0.32,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.3,
    });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${IRIS_PARS_VERTEX}`)
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvEyeLocal = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${IRIS_PARS_FRAGMENT}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\n${IRIS_COLOR}`);
    };
    this.material.customProgramCacheKey = () => "cat-eye";

    const lidMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

    const makeLid = (capAngle: number): THREE.Mesh => {
      const geometry = new THREE.SphereGeometry(this.lidRadius, 32, 12, 0, Math.PI * 2, 0, capAngle);
      const point = geometry.getAttribute("position");
      for (let index = 0; index < point.count; index += 1) {
        const x = point.getX(index);
        const z = point.getZ(index);
        const flat = Math.hypot(x, z);
        if (flat < 1e-6) continue;
        const polar = Math.acos(clamp(point.getY(index) / this.lidRadius, -1, 1)) * (lidReach(capAngle, x / flat) / capAngle);
        const out = (Math.sin(polar) * this.lidRadius) / flat;
        point.setXYZ(index, x * out, Math.cos(polar) * this.lidRadius, z * out);
      }
      geometry.computeVertexNormals();
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3), 3));
      this.lids.push({ geometry, cap: capAngle });
      const mesh = new THREE.Mesh(geometry, lidMaterial);
      mesh.castShadow = false;
      return mesh;
    };

    const headBone = skeleton.bone("head");
    const headRest = skeleton.rest("head");
    for (const side of [1, -1]) {
      const key = side > 0 ? "L" : "R";
      const socket = new THREE.Object3D();
      socket.name = `eye.${key}`;
      socket.position.fromArray(anatomy.landmarks.eye[key]).sub(headRest);
      // Eyes diverge slightly; the lids share that axis.
      socket.rotation.y = side * 0.16;
      headBone.add(socket);

      const ball = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 24), this.material);
      ball.castShadow = false;
      socket.add(ball);

      // The lids share a frame tilted so the outer corner sits higher than
      // the inner one: the slant that makes an eye feline.
      const lidFrame = new THREE.Object3D();
      lidFrame.rotation.z = side * LID_SLANT;
      const upperLid = makeLid(UPPER_CAP);
      const lowerLid = makeLid(LOWER_CAP);
      lowerLid.rotation.z = Math.PI;
      const lowerPivot = new THREE.Object3D();
      lowerPivot.add(lowerLid);
      lidFrame.add(upperLid, lowerPivot);
      socket.add(lidFrame);
      this.eyes.push({ socket, ball, upperLid, lowerLid: lowerPivot, side });
    }
    this.setStyle(style);
    this.setLids(0, 0);
  }

  /** Takes on the colours that go with a coat: the iris, and the skin of the lids. */
  setStyle(style: CoatStyle): void {
    this.uniforms.irisOuter.value.setHex(style.iris, THREE.SRGBColorSpace);
    this.uniforms.irisInner.value.setHex(style.irisInner, THREE.SRGBColorSpace);
    const lidColor = new THREE.Color().setHex(style.base, THREE.SRGBColorSpace)
      .lerp(new THREE.Color().setHex(style.light, THREE.SRGBColorSpace), style.pattern === "mackerel" ? 0.35 : 0.05)
      .multiplyScalar(0.62);
    const rimColor = new THREE.Color(0x120c0b);
    const color = new THREE.Color();
    for (const { geometry, cap } of this.lids) {
      const position = geometry.getAttribute("position");
      const colors = geometry.getAttribute("color");
      for (let index = 0; index < position.count; index += 1) {
        // Dark along the edge of the lid, where the lashes would be.
        const polar = Math.acos(clamp(position.getY(index) / this.lidRadius, -1, 1));
        const across = position.getX(index) / (Math.hypot(position.getX(index), position.getZ(index)) || 1);
        const edge = clamp01((polar / lidReach(cap, across) - 0.84) / 0.12);
        color.copy(lidColor).lerp(rimColor, edge);
        colors.setXYZ(index, color.r, color.g, color.b);
      }
      colors.needsUpdate = true;
    }
  }

  /** Gaze relative to the head, radians. Positive yaw looks to the cat's left. */
  setGaze(yaw: number, pitch: number): void {
    for (const eye of this.eyes) {
      eye.ball.rotation.set(clamp(-pitch, -0.42, 0.42), clamp(yaw, -0.5, 0.5), 0);
    }
  }

  /** 0 = slit in bright light, 1 = fully blown in the dark or mid-pounce. */
  setDilation(value: number): void {
    this.uniforms.pupilDilation.value = clamp01(value);
  }

  /** Lid closure: 0 open, 1 shut. `squint` raises the lower lid as well. */
  setLids(closed: number, squint: number): void {
    // Lid edges as elevations above the eye's equator, in radians.
    const upperEdge = lerp(0.62, -0.2, clamp01(closed));
    const lowerEdge = lerp(-0.58, -0.16, clamp01(Math.max(squint, closed)));
    const upper = Math.PI / 2 - upperEdge - UPPER_CAP;
    const lower = LOWER_CAP - (Math.PI / 2 + lowerEdge);
    for (const eye of this.eyes) {
      eye.upperLid.rotation.x = upper;
      eye.lowerLid.rotation.x = lower;
    }
  }
}
