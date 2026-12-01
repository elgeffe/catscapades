import * as THREE from "three";
import { clamp, damp } from "../core/math";
import type { Dot } from "./dot";

/**
 * The red dot as it is seen: a spot of light lying on whatever the beam
 * falls on, hot in the middle; the glare of it, which is round from wherever
 * it is looked at; the little pointer it comes from, in the hand that holds
 * it; and enough red light thrown back off the floor to catch the paws of a
 * cat standing over it.
 *
 * It is drawn bigger than a real one, for the same reason the fly is: it has
 * to be picked out from across a room.
 */

/** How far across the light on the surface is, metres. The bright middle is a fifth of that. */
const SPREAD = 0.13;
/** How far out the glare goes round it, metres. */
const GLARE = 0.055;
/** How quickly it comes up when it is switched on and dies when it is switched off, 1/s. */
const QUICK = 30;
/** How bright the light it throws back is, and how far that carries, metres. */
const GLOW = 0.02;
const GLOW_REACH = 0.55;

const AXIS_Z = new THREE.Vector3(0, 0, 1);
const beam = new THREE.Vector3();
const toEye = new THREE.Vector3();

export class DotView {
  readonly group = new THREE.Group();
  private readonly spot: THREE.Mesh;
  private readonly glare: THREE.Mesh;
  private readonly level: THREE.IUniform<number>;
  private readonly bias: THREE.IUniform<number>;
  private readonly pointer: THREE.Mesh;
  private readonly light: THREE.PointLight;
  /** Which way the surface it is lying on faces. */
  private readonly facing = new THREE.Vector3(0, 1, 0);
  private shown = 0;
  private time = 0;

  constructor() {
    this.level = { value: 0 };
    this.bias = { value: 0.05 };
    // Both are written straight into the picture before it is graded: these are amounts of light, not colours.
    const lying = new THREE.ShaderMaterial({
      uniforms: {
        uLevel: this.level,
        uCore: { value: new THREE.Vector3(7, 1.1, 0.6) },
        uHalo: { value: new THREE.Vector3(0.85, 0.02, 0.01) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        uniform vec3 uCore;
        uniform vec3 uHalo;
        varying vec2 vUv;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float core = 1.0 - smoothstep(0.07, 0.16, r);
          float halo = exp(-r * r * 8.0) * (1.0 - smoothstep(0.75, 1.0, r));
          gl_FragColor = vec4((uCore * core + uHalo * halo) * uLevel, 1.0);
        }
      `,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      // It lies on a surface: keep it from fighting with it.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(SPREAD, SPREAD), lying);
    this.spot.userData.noAO = true;
    this.spot.renderOrder = 3;

    const facing = new THREE.ShaderMaterial({
      uniforms: {
        uLevel: this.level,
        uBias: this.bias,
        uGlare: { value: new THREE.Vector3(3.4, 0.09, 0.04) },
      },
      vertexShader: /* glsl */ `
        uniform float uBias;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // Square on to whoever is looking, wherever they are looking from.
          vec4 seen = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0) + vec4(position.xy, 0.0, 0.0);
          gl_Position = projectionMatrix * seen;
          // And judged for depth as if it were a little nearer than it is, so that the floor it
          // is sitting on does not cut the bottom of it off.
          vec4 nearer = projectionMatrix * (seen + vec4(0.0, 0.0, uBias, 0.0));
          gl_Position.z = nearer.z * gl_Position.w / nearer.w;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uLevel;
        uniform vec3 uGlare;
        varying vec2 vUv;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float glare = exp(-r * r * 6.0) * (1.0 - smoothstep(0.7, 1.0, r));
          gl_FragColor = vec4(uGlare * glare * uLevel, 1.0);
        }
      `,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.glare = new THREE.Mesh(new THREE.PlaneGeometry(GLARE * 2, GLARE * 2), facing);
    this.glare.userData.noAO = true;
    this.glare.renderOrder = 4;
    // Its corners are placed by the shader, so what the mesh thinks its bounds are is no guide to whether it can be seen.
    this.glare.frustumCulled = false;
    // The lower the eye, the more of the surface there is in front of the glare to cut into it,
    // and the nearer it has to be judged to be. Asked of whichever camera is drawing it.
    this.glare.onBeforeRender = (_renderer, _scene, camera) => {
      const steep = Math.abs(toEye.setFromMatrixPosition(camera.matrixWorld).sub(this.glare.position).normalize().dot(this.facing));
      this.bias.value = clamp((GLARE * Math.sqrt(Math.max(0, 1 - steep * steep))) / Math.max(steep, 0.05), 0.02, 0.18);
    };

    // The pointer: a metal tube the length of a finger, with the hand round the middle of it.
    const tube = new THREE.CylinderGeometry(0.0062, 0.0062, 0.1, 12);
    tube.rotateX(Math.PI / 2);
    tube.translate(0, 0, 0.022);
    this.pointer = new THREE.Mesh(tube, new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.32, metalness: 0.85 }));
    this.pointer.castShadow = true;
    this.pointer.userData.noAO = true;

    // Always there, and dark when the dot is: a light that came and went would have every shader in the flat rebuilt each time.
    this.light = new THREE.PointLight(0xff2412, 0, GLOW_REACH, 2);

    this.group.add(this.spot, this.glare, this.pointer, this.light);
    this.spot.visible = false;
    this.glare.visible = false;
    this.pointer.visible = false;
  }

  update(dot: Dot, dt: number): void {
    this.time += dt;
    this.shown = damp(this.shown, dot.on ? 1 : 0, QUICK, dt);
    const visible = this.shown > 0.01;
    this.spot.visible = visible;
    this.glare.visible = visible;
    this.pointer.visible = dot.on;
    if (!visible) {
      this.light.intensity = 0;
      return;
    }
    // Laser light sparkles: it is never quite the same brightness twice.
    const sparkle = 0.9 + 0.1 * Math.sin(this.time * 61) * Math.sin(this.time * 37);
    this.level.value = this.shown * sparkle;
    this.spot.position.copy(dot.position).addScaledVector(dot.normal, 0.0015);
    this.spot.quaternion.setFromUnitVectors(AXIS_Z, dot.normal);
    this.glare.position.copy(this.spot.position);
    this.facing.copy(dot.normal);
    this.light.position.copy(dot.position).addScaledVector(dot.normal, 0.03);
    this.light.intensity = GLOW * this.shown * sparkle;

    this.pointer.position.copy(dot.hand);
    beam.subVectors(dot.position, dot.hand);
    if (beam.lengthSq() > 1e-6) this.pointer.quaternion.setFromUnitVectors(AXIS_Z, beam.normalize());
  }
}
