import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { LampSpec, Zone } from "../world/level";

/**
 * The renderer, the lights and the post-processing chain.
 *
 * The look is a warm afternoon: a low sun through the windows doing most of
 * the work, soft sky fill, a few lamps, ambient occlusion to seat the
 * furniture on the floor and a little bloom where the light is hot.
 */

export type Quality = "low" | "medium" | "high";

/** Ambient occlusion that skips things which should not occlude: fur shells, glass, whiskers. */
class SceneAmbientOcclusion extends GTAOPass {
  private readonly hidden: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) {
    super(scene, camera, width, height);
    const pass = this as unknown as { _overrideVisibility: () => void; _restoreVisibility: () => void };
    const override = pass._overrideVisibility.bind(this);
    const restore = pass._restoreVisibility.bind(this);
    pass._overrideVisibility = () => {
      override();
      this.hidden.length = 0;
      scene.traverse((object) => {
        const skip = object.userData.noAO === true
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
    };
  }
}

export class Graphics {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.04, 80);
  readonly sun: THREE.DirectionalLight;
  quality: Quality;
  private composer: EffectComposer | null = null;
  private ao: SceneAmbientOcclusion | null = null;
  private bloom: UnrealBloomPass | null = null;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;

  constructor(readonly canvas: HTMLCanvasElement, quality: Quality = "high") {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = this.scene;
    scene.background = skyTexture();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xdcebff, 0xb89f84, 0.62));
    this.sun = new THREE.DirectionalLight(0xffe0b8, 5.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.00035;
    this.sun.shadow.normalBias = 0.018;
    this.sun.shadow.radius = 2.5;
    scene.add(this.sun, this.sun.target);
  }

  /** Aims the sun and fits its shadow to the house. */
  setSun(direction: THREE.Vector3, bounds: Zone): void {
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
  }

  addLamps(lamps: readonly LampSpec[]): void {
    for (const lamp of lamps) {
      const light = new THREE.PointLight(lamp.colour, lamp.intensity, lamp.distance, 1.8);
      light.position.copy(lamp.position);
      this.scene.add(light);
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

  setQuality(quality: Quality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    this.sun.shadow.mapSize.setScalar(quality === "low" ? 2048 : 4096);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.buildComposer();
  }

  private buildComposer(): void {
    this.composer?.dispose();
    this.composer = null;
    this.ao = null;
    this.bloom = null;
    if (this.quality === "low") return;
    const w = this.width * this.pixelRatio;
    const h = this.height * this.pixelRatio;
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(1);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.quality === "high") {
      const ao = new SceneAmbientOcclusion(this.scene, this.camera, w, h);
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12, screenSpaceRadius: false });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      composer.addPass(ao);
      this.ao = ao;
    }
    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.6, 0.92);
    composer.addPass(bloom);
    this.bloom = bloom;
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  get postProcessing(): boolean {
    return this.composer !== null;
  }

  get hasAmbientOcclusion(): boolean {
    return this.ao !== null && this.bloom !== null;
  }
}

/** A soft afternoon sky to see through the windows. */
function skyTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#7fb2e0");
  gradient.addColorStop(0.45, "#bcd9ef");
  gradient.addColorStop(0.52, "#f3e6cf");
  gradient.addColorStop(1, "#d9c9a8");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}
