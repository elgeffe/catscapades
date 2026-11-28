import * as THREE from "three";
import { buildBody, mergeBodies, type BodyMesh } from "../creature/body-builder";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { createFurMaterials, type FurMaterials } from "../creature/fur";
import { skinColorNear } from "../creature/skin-color";
import { buildCatAnatomy, DEFAULT_BUILD, type CatAnatomy, type CatBuild } from "./anatomy";
import { coatById, createCoat, type CatCoat, type CoatStyle } from "./coat";
import { buildEar } from "./ears";
import { CatEyes } from "./eyes";
import { CatTeeth } from "./teeth";
import { CatWhiskers } from "./whiskers";

export interface CatModelOptions {
  readonly build?: Partial<CatBuild>;
  readonly coat?: string | CoatStyle;
  /** Skin sample size in metres. Smaller is denser; 0.003 is ~45k vertices. */
  readonly cell?: number;
  /** Fur shell count. 0 draws a bald cat, which is useful in the lab. */
  readonly shells?: number;
  /** How far bone weights spread through loose skin, in metres. 0 leaves every border hard. */
  readonly relax?: number;
}

/**
 * The renderable cat: generated skin, fur shells, eyes, whiskers, teeth and
 * the skeleton that drives them. Everything is built at load from
 * `buildCatAnatomy`; there are no model files.
 */
export class CatModel {
  /** Add this to the scene. It stays at the origin; the skeleton lives in world space. */
  readonly group = new THREE.Group();
  readonly anatomy: CatAnatomy;
  readonly coat: CatCoat;
  readonly skeleton: CreatureSkeleton;
  readonly fur: FurMaterials;
  readonly eyes: CatEyes;
  readonly whiskers: CatWhiskers;
  readonly teeth: CatTeeth;
  readonly skinMesh: THREE.SkinnedMesh;
  readonly shellMesh: THREE.SkinnedMesh;
  readonly body: BodyMesh;
  readonly buildSeconds: number;
  private readonly shellGeometry: THREE.InstancedBufferGeometry;

  constructor(options: CatModelOptions = {}) {
    const started = performance.now();
    const build: CatBuild = { ...DEFAULT_BUILD, ...options.build };
    this.anatomy = buildCatAnatomy(build);
    const style = typeof options.coat === "string" ? coatById(options.coat) : options.coat ?? coatById("tabby");
    this.coat = createCoat(style, this.anatomy.landmarks, this.anatomy.landmarks.skull, this.anatomy.landmarks.headScale);

    const trunk = buildBody({
      parts: this.anatomy.parts,
      boneCount: this.anatomy.boneCount,
      regionCount: this.anatomy.regionCount,
      cell: options.cell ?? 0.003,
      smoothing: 2,
      relaxReach: options.relax ?? 0.025,
      coat: this.coat.paint,
    });
    this.body = mergeBodies(trunk, [buildEar(this.anatomy, this.coat, 1), buildEar(this.anatomy, this.coat, -1)]);

    this.skeleton = new CreatureSkeleton(this.anatomy);
    this.group.name = "cat";
    this.group.add(this.skeleton.root);

    const shells = options.shells ?? 24;
    this.fur = createFurMaterials(this.anatomy.boneCount, Math.max(1, shells));

    const attributes: Record<string, THREE.BufferAttribute> = {
      position: new THREE.BufferAttribute(this.body.positions, 3),
      normal: new THREE.BufferAttribute(this.body.normals, 3),
      color: new THREE.BufferAttribute(this.body.colors, 3),
      skinIndex: new THREE.BufferAttribute(this.body.skinIndex0, 4),
      skinWeight: new THREE.BufferAttribute(this.body.skinWeight0, 4),
      skinIndex1: new THREE.BufferAttribute(this.body.skinIndex1, 4),
      skinWeight1: new THREE.BufferAttribute(this.body.skinWeight1, 4),
      furData: new THREE.BufferAttribute(this.body.fur, 4),
    };
    const index = new THREE.BufferAttribute(this.body.indices, 1);

    const skinGeometry = new THREE.BufferGeometry();
    this.shellGeometry = new THREE.InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(attributes)) {
      skinGeometry.setAttribute(name, attribute);
      this.shellGeometry.setAttribute(name, attribute);
    }
    skinGeometry.setIndex(index);
    this.shellGeometry.setIndex(index);
    this.shellGeometry.instanceCount = shells;

    const identity = new THREE.Matrix4();
    this.skinMesh = new THREE.SkinnedMesh(skinGeometry, this.fur.skin);
    this.skinMesh.name = "cat-skin";
    this.skinMesh.castShadow = true;
    this.skinMesh.receiveShadow = true;
    this.skinMesh.frustumCulled = false;
    this.skinMesh.customDepthMaterial = this.fur.depth;
    this.skinMesh.bind(this.skeleton.skeleton, identity);

    this.shellMesh = new THREE.SkinnedMesh(this.shellGeometry, this.fur.shell);
    this.shellMesh.name = "cat-fur";
    this.shellMesh.castShadow = false;
    this.shellMesh.receiveShadow = true;
    this.shellMesh.frustumCulled = false;
    this.shellMesh.bind(this.skeleton.skeleton, identity);
    this.shellMesh.visible = shells > 0;

    this.group.add(this.skinMesh, this.shellMesh);

    this.eyes = new CatEyes(this.skeleton, this.anatomy, style);
    this.whiskers = new CatWhiskers(this.skeleton, this.anatomy);
    // The gum on the teeth takes its colour from the skin beside it.
    const skin = skinColorNear(trunk, this.anatomy.landmarks.mouth, 0.035, this.fur.uniforms.furRootShade.value);
    this.teeth = new CatTeeth(this.skeleton, this.anatomy, skin);

    this.buildSeconds = (performance.now() - started) / 1000;
  }

  /** Changes fur quality at runtime. */
  setShellCount(shells: number): void {
    this.shellGeometry.instanceCount = Math.max(1, shells);
    this.fur.uniforms.furShells.value = Math.max(1, shells);
    this.shellMesh.visible = shells > 0;
  }

  dispose(): void {
    this.skinMesh.geometry.dispose();
    this.shellGeometry.dispose();
    this.fur.skin.dispose();
    this.fur.shell.dispose();
    this.fur.depth.dispose();
    this.fur.uniforms.furNoise.value.dispose();
    this.fur.uniforms.furLagTexture.value.dispose();
    this.teeth.dispose();
  }
}
