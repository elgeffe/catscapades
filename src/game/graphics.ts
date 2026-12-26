import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { LampSpec, Level, Zone } from "../world/level";
import { haze, paintSky, type Hour } from "./sky";

/**
 * The renderer, the lights and the post-processing chain.
 *
 * The look is a warm afternoon: a low sun through the windows, soft light
 * from overhead that cannot get in under things (so that everything out of
 * the sun still stands in a shadow of its own), a few lamps, a little
 * ambient occlusion in the creases and a little bloom where the light is hot.
 */

export type Quality = "low" | "medium" | "high";

/**
 * Ambient occlusion for this scene.
 *
 * The stock pass draws everything with one plain material to find depths and
 * normals. That is wrong for two kinds of thing here. Fur shells, glass and
 * whiskers should not occlude at all, so they are hidden for that drawing
 * (`userData.noAO`, or any transparent material). And the cat's skin is
 * deformed by its own shader, which the plain material knows nothing about,
 * so it is hidden too and then drawn into the same buffer with a material
 * that does (`special`).
 */
class SceneAmbientOcclusion extends GTAOPass {
  private readonly hidden: THREE.Object3D[] = [];

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    special: readonly AmbientOcclusionSpecial[],
  ) {
    super(scene, camera, width, height);
    const pass = this as unknown as { _overrideVisibility: () => void; _restoreVisibility: () => void; normalRenderTarget: THREE.WebGLRenderTarget };
    const override = pass._overrideVisibility.bind(this);
    const restore = pass._restoreVisibility.bind(this);
    const set = new Set<THREE.Object3D>(special.map((entry) => entry.mesh));
    pass._overrideVisibility = () => {
      override();
      this.hidden.length = 0;
      scene.traverse((object) => {
        const skip = object.userData.noAO === true
          || set.has(object)
          || ((object as THREE.Mesh).isMesh && ((object as THREE.Mesh).material as THREE.Material).transparent === true);
        if (skip && object.visible) {
          object.visible = false;
          this.hidden.push(object);
        }
      });
    };
    pass._restoreVisibility = () => {
      for (const object of this.hidden) object.visible = true;
      this.hidden.length = 0;
      restore();
      if (special.length === 0) return;
      const target = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(pass.normalRenderTarget);
      for (const entry of special) {
        let seen: THREE.Object3D | null = entry.mesh;
        while (seen?.visible) seen = seen.parent;
        // Put away with whatever it belongs to.
        if (seen) continue;
        const original = entry.mesh.material;
        entry.mesh.material = entry.material;
        renderer.render(entry.mesh, camera);
        entry.mesh.material = original;
      }
      renderer.setRenderTarget(target);
      renderer.autoClear = autoClear;
    };
  }
}

/** A mesh that needs its own material when depths and normals are drawn for ambient occlusion. */
export interface AmbientOcclusionSpecial {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.Material;
}

/**
 * The last step: film-like tone mapping, then a gentle grade (a little more
 * colour and contrast than the raw render, darker corners) and enough noise
 * to keep the soft gradients on the walls from banding.
 */
class GradePass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly material: THREE.ShaderMaterial;

  constructor() {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        exposure: { value: 1 },
        saturation: { value: 1.06 },
        contrast: { value: 1.07 },
        vignette: { value: 0.3 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4( position.xy, 0.0, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float exposure;
        uniform float saturation;
        uniform float contrast;
        uniform float vignette;
        varying vec2 vUv;

        vec3 fit( vec3 v ) {
          vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
          vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
          return a / b;
        }

        // The ACES filmic curve, as fitted by Stephen Hill.
        vec3 film( vec3 colour ) {
          const mat3 toAces = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 );
          const mat3 fromAces = mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 );
          colour = fromAces * fit( toAces * ( colour * exposure / 0.6 ) );
          return clamp( colour, 0.0, 1.0 );
        }

        void main() {
          vec3 colour = film( texture2D( tDiffuse, vUv ).rgb );
          colour = mix( colour * 12.92, pow( colour, vec3( 0.41666 ) ) * 1.055 - 0.055, step( 0.0031308, colour ) );
          float luma = dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) );
          colour = mix( vec3( luma ), colour, saturation );
          colour = ( colour - 0.5 ) * contrast + 0.5;
          vec2 fromCentre = vUv - 0.5;
          colour *= 1.0 - vignette * smoothstep( 0.18, 0.75, dot( fromCentre, fromCentre ) * 1.6 );
          float grain = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
          colour += ( grain - 0.5 ) / 255.0;
          gl_FragColor = vec4( clamp( colour, 0.0, 1.0 ), 1.0 );
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  set exposure(value: number) {
    (this.material.uniforms.exposure as THREE.IUniform<number>).value = value;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    (this.material.uniforms.tDiffuse as THREE.IUniform<THREE.Texture | null>).value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}

/**
 * How the fill light is shared out, away from the sun and the lamps.
 * `everywhere` is the picture of the place itself that every surface in it
 * reflects (see `reflect`): it gives things their shine, and it is kept
 * low, because it falls the same on the floor under a chair as on the floor
 * beside it. `around` is sky
 * above and floor below, for the sides of things. `overhead` comes from
 * straight above and is the one that casts: the sun only reaches a strip of
 * each room, so without it a chair out of the sun, or the cat, throws no
 * shadow at all and seems to hang a little way over the boards.
 *
 * The first used to be nine tenths of the light in a room, which left the
 * contact shading in the creases to do all the seating of things, and it
 * did it as dark smudges round everything.
 */
const FILL = { everywhere: 0.45, around: 1.3, overhead: 1.5 } as const;
/** How thick the air is outside, by the metre: enough to set the far trees back from the near ones. */
const HAZE: Record<Hour, number> = { afternoon: 0.0048, dawn: 0.0085, night: 0.011 };
/** The afternoon: what every place is lit by unless it says it is dawn or night. */
const SUN = { colour: 0xffe0b8, intensity: 5.2 } as const;
const AROUND = { sky: 0x8e97a6, ground: 0xf3dcc0 } as const;
const OVERHEAD_COLOUR = 0xfff3e4;
/**
 * How high the light from overhead starts, metres: over the top of the
 * wardrobe and under the tops of the doorways, or each of those would lay a
 * dark bar across its own threshold.
 */
const OVERHEAD_FROM = 2.04;

/** How many texels across the shadows from overhead are drawn, for each picture quality. */
const OVERHEAD_MAP: Record<Quality, number> = { low: 512, medium: 1024, high: 1024 };
/** The same for the shadows a shaded lamp throws. */
const SHADED_MAP: Record<Quality, number> = { low: 512, medium: 1024, high: 2048 };
/** How far out from straight down a shaded lamp shines, radians. */
const SHADE_ANGLE = 1.2;

export class Graphics {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.04, 240);
  readonly sun: THREE.DirectionalLight;
  /** The fill from straight overhead, which is there for the soft shadows it leaves under things. */
  readonly overhead: THREE.DirectionalLight;
  /** Sky above and floor below, for the sides of things. */
  private readonly around: THREE.HemisphereLight;
  quality: Quality;
  /** Meshes with shaders of their own; set before the first `resize`. */
  readonly special: AmbientOcclusionSpecial[] = [];
  private readonly shaded: THREE.SpotLight[] = [];
  private composer: EffectComposer | null = null;
  private ao: SceneAmbientOcclusion | null = null;
  private bloom: UnrealBloomPass | null = null;
  private surroundings: THREE.WebGLRenderTarget | null = null;
  /** Where the picture that everything reflects is taken from. */
  private readonly vantage = new THREE.Vector3();
  private width = 1;
  private height = 1;
  private pixelRatio = 1;

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality = "high") {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = this.scene;
    this.around = new THREE.HemisphereLight(AROUND.sky, AROUND.ground, FILL.around);
    scene.add(this.around);
    this.sun = new THREE.DirectionalLight(SUN.colour, SUN.intensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality === "low" ? 2048 : 4096);
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.018;
    scene.add(this.sun, this.sun.target);

    this.overhead = new THREE.DirectionalLight(OVERHEAD_COLOUR, FILL.overhead);
    this.overhead.castShadow = true;
    // A coarse map on purpose: the coarser it is, the softer the edge of what it draws.
    this.overhead.shadow.mapSize.setScalar(OVERHEAD_MAP[quality]);
    this.overhead.shadow.bias = -0.002;
    this.overhead.shadow.normalBias = 0.03;
    // It looks straight down, so "up" for it has to be something else.
    this.overhead.shadow.camera.up.set(0, 0, 1);
    scene.add(this.overhead, this.overhead.target);
  }

  /** Lights a place as it asks to be lit: where the sun is, what hour it is, and what sky is over it. */
  setPlace(level: Level): void {
    this.setSun(level.sun, level.bounds, level.openAir);
    const hour: Hour = level.night ? "night" : level.dawn ? "dawn" : "afternoon";
    if (hour === "dawn") this.setDawn();
    if (hour === "night") this.setNight();
    this.scene.background = paintSky(hour, level.outlook ?? "town", level.sun);
    this.scene.fog = level.openAir ? new THREE.FogExp2(haze(hour, new THREE.Color()).getHex(), HAZE[hour]) : null;
    this.vantage.copy(level.catStart.position);
    this.vantage.y += level.openAir ? 1.6 : 1.1;
  }

  /**
   * Takes the picture of the place that everything in it reflects, from
   * about where the cat starts. It used to be a photographer's studio, the
   * same one everywhere, with lamps in it brighter than any window: and a
   * polished floor in the darkest corner of the hall shone with them.
   */
  private reflect(): void {
    const scene = this.scene;
    scene.environment = null;
    this.surroundings?.dispose();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    // Whoever is standing about is not part of the place, and would be printed on every window.
    const hidden: THREE.Object3D[] = [];
    scene.traverse((object) => {
      if (object.visible && (object as THREE.SkinnedMesh).isSkinnedMesh) hidden.push(object);
    });
    for (const object of hidden) object.visible = false;
    this.surroundings = pmrem.fromScene(scene, 0.02, 0.05, 120, { position: this.vantage });
    for (const object of hidden) object.visible = true;
    scene.environment = this.surroundings.texture;
    pmrem.dispose();
  }

  /**
   * Aims the sun and fits its shadow to the place. Out of doors there is no
   * ceiling for the light from overhead to start under, so it starts above
   * the tallest thing there.
   */
  private setSun(direction: THREE.Vector3, bounds: Zone, openAir = false): void {
    const from = openAir ? bounds.max.y + 0.5 : OVERHEAD_FROM;
    const centre = new THREE.Vector3().addVectors(bounds.min, bounds.max).multiplyScalar(0.5);
    const radius = bounds.min.distanceTo(bounds.max) / 2 + 1.5;
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).addScaledVector(direction, -(radius + 6));
    const shadow = this.sun.shadow.camera;
    shadow.left = -radius;
    shadow.right = radius;
    shadow.top = radius;
    shadow.bottom = -radius;
    shadow.near = 1;
    shadow.far = radius * 2 + 8;
    shadow.updateProjectionMatrix();
    this.sun.target.updateMatrixWorld();

    this.overhead.position.set(centre.x, from, centre.z);
    this.overhead.target.position.set(centre.x, bounds.min.y, centre.z);
    const down = this.overhead.shadow.camera;
    const margin = 0.4;
    down.left = -(bounds.max.x - bounds.min.x) / 2 - margin;
    down.right = -down.left;
    down.top = (bounds.max.z - bounds.min.z) / 2 + margin;
    down.bottom = -down.top;
    down.near = 0.02;
    down.far = from - bounds.min.y + 0.3;
    down.updateProjectionMatrix();
    this.overhead.target.updateMatrixWorld();
  }

  /**
   * Makes it first thing in the morning. The sun is orange and weaker, as it
   * is when it has only just come up, and what it does not reach is lit by a
   * sky that is still pink low down: so the whole room is warm, and not only
   * the strip of floor the sun lies on.
   */
  private setDawn(): void {
    this.sun.color.set(0xffac6c);
    this.sun.intensity = 4.4;
    this.around.color.set(0xd2bcb6);
    this.around.groundColor.set(0xecd0aa);
    this.overhead.color.set(0xf8dfc6);
  }

  /**
   * Makes it night. There is no sun: what was the sun is a moon, high up,
   * thin and blue. Everything else is turned well down, so that what lights
   * the place is the lamps that are in it.
   */
  private setNight(): void {
    this.sun.color.set(0x9db4e6);
    this.sun.intensity = 1.1;
    this.around.color.set(0x55648c);
    this.around.groundColor.set(0x2a2630);
    this.around.intensity = 1.25;
    this.overhead.color.set(0x8fa3cc);
    this.overhead.intensity = 0.7;
    this.scene.environmentIntensity = 1.2;
  }

  addLamps(lamps: readonly LampSpec[]): void {
    for (const lamp of lamps) {
      if (!lamp.shaded) {
        const light = new THREE.PointLight(lamp.colour, lamp.intensity, lamp.distance, 1.8);
        light.position.copy(lamp.position);
        this.scene.add(light);
        continue;
      }
      // A lamp hung over a table shines down out of its shade, and what it
      // hangs over is in its way: without a shadow of its own it lights the
      // floor under the table straight through the table top.
      const light = new THREE.SpotLight(lamp.colour, lamp.intensity, lamp.distance, SHADE_ANGLE, 0.55, 1.8);
      light.position.copy(lamp.position);
      light.target.position.set(lamp.position.x, lamp.position.y - 1, lamp.position.z);
      light.castShadow = true;
      light.shadow.mapSize.setScalar(SHADED_MAP[this.quality]);
      light.shadow.camera.near = 0.06;
      light.shadow.camera.far = lamp.distance;
      light.shadow.bias = -0.0015;
      light.shadow.normalBias = 0.02;
      this.scene.add(light, light.target);
      light.target.updateMatrixWorld();
      this.shaded.push(light);
    }
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    this.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.buildComposer();
  }

  /**
   * Takes away everything of the place that was being drawn, so that another
   * can be set out in its stead: what is in the scene, its lamps, the time
   * of day. The renderer and the three lights it always has stay. Whatever
   * is in `keep` is taken out of the scene and not thrown away (the cat, and
   * the person's body, which go from one place to the next).
   */
  clearPlace(keep: readonly THREE.Object3D[]): void {
    const kept = new Set<THREE.Object3D>(keep);
    const mine = new Set<THREE.Object3D>([this.around, this.sun, this.sun.target, this.overhead, this.overhead.target]);
    const scene = this.scene;
    for (const child of [...scene.children]) {
      if (mine.has(child)) continue;
      scene.remove(child);
      if (kept.has(child)) continue;
      child.traverse((object) => {
        if (kept.has(object)) return;
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) for (const each of material) each.dispose();
        else material?.dispose();
        (object as THREE.Light & { shadow?: THREE.LightShadow }).shadow?.map?.dispose();
      });
    }
    this.shaded.length = 0;
    this.special.length = 0;
    this.sun.color.set(SUN.colour);
    this.sun.intensity = SUN.intensity;
    this.around.color.set(AROUND.sky);
    this.around.groundColor.set(AROUND.ground);
    this.around.intensity = FILL.around;
    this.overhead.color.set(OVERHEAD_COLOUR);
    this.overhead.intensity = FILL.overhead;
    scene.environmentIntensity = FILL.everywhere;
    (scene.background as THREE.Texture | null)?.dispose();
    scene.background = null;
    scene.fog = null;
  }

  /** The new place is set out: what is drawn differently from everything else is known again, so the passes are built again. */
  placeSet(): void {
    this.scene.traverse((object) => {
      const material = object.userData.aoMaterial as THREE.Material | undefined;
      if (material) this.special.push({ mesh: object as THREE.Mesh, material });
    });
    this.scene.updateMatrixWorld(true);
    this.reflect();
    if (this.composer) this.buildComposer();
  }

  setQuality(quality: Quality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.sun.shadow.mapSize.setScalar(quality === "low" ? 2048 : 4096);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.overhead.shadow.mapSize.setScalar(OVERHEAD_MAP[quality]);
    this.overhead.shadow.map?.dispose();
    this.overhead.shadow.map = null;
    for (const light of this.shaded) {
      light.shadow.mapSize.setScalar(SHADED_MAP[quality]);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
    this.buildComposer();
  }

  private buildComposer(): void {
    this.composer?.dispose();
    this.ao = null;
    this.bloom = null;
    const w = this.width * this.pixelRatio;
    const h = this.height * this.pixelRatio;
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality === "low" ? 2 : 4 });
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(1);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.quality === "high") {
      const ao = new SceneAmbientOcclusion(this.renderer, this.scene, this.camera, w, h, this.special);
      // Close work only: where a leg meets the floor, a cushion the sofa, a chin the chest. Reaching
      // further than a hand's breadth it has too few samples to do it cleanly and leaves a grainy
      // dark smudge round everything, and what sits things on the floor is the shadows now.
      ao.blendIntensity = 0.7;
      ao.updateGtaoMaterial({ radius: 0.13, distanceExponent: 1, thickness: 1, scale: 1, samples: 16, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
      composer.addPass(ao);
      this.ao = ao;
    }
    if (this.quality !== "low") {
      const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.6, 0.92);
      composer.addPass(bloom);
      this.bloom = bloom;
    }
    const grade = new GradePass();
    grade.exposure = this.renderer.toneMappingExposure;
    composer.addPass(grade);
    this.composer = composer;
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  get hasAmbientOcclusion(): boolean {
    return this.ao !== null;
  }

  get hasBloom(): boolean {
    return this.bloom !== null;
  }
}
