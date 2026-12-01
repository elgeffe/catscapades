import * as THREE from "three";
import { mergeBodies, paintBody, type BodyMesh, type MergedBody } from "../creature/body-builder";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { createFurMaterials, type FurMaterials } from "../creature/fur";
import { skinColorNear } from "../creature/skin-color";
import { buildCatAnatomy, DEFAULT_BUILD, type CatAnatomy, type CatBuild } from "./anatomy";
import { coatById, type CatCoat, type CoatStyle } from "./coat";
import { buildEar } from "./ears";
import { CatEyes } from "./eyes";
import { coatFor, growHide, sameBuild } from "./hide";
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
 *
 * It can be given another coat, or grown again fatter or thinner, while it
 * is being drawn. Its bones stay as they are through all of that, so nothing
 * that poses it has to know.
 */
export class CatModel {
  /** Add this to the scene. It stays at the origin; the skeleton lives in world space. */
  readonly group = new THREE.Group();
  readonly skeleton: CreatureSkeleton<CatAnatomy>;
  readonly fur: FurMaterials;
  readonly eyes: CatEyes;
  readonly whiskers: CatWhiskers;
  readonly teeth: CatTeeth;
  readonly skinMesh: THREE.SkinnedMesh;
  readonly shellMesh: THREE.SkinnedMesh;
  readonly buildSeconds: number;
  /** How far bone weights spread through loose skin, in metres. */
  readonly relax: number;
  private readonly shellGeometry: THREE.InstancedBufferGeometry;
  private wearing: CatCoat;
  /** The skin of everything but the ears, kept as it was grown so that it can be painted again. */
  private hide: BodyMesh;
  private whole: MergedBody;
  private density: number;

  constructor(options: CatModelOptions = {}) {
    const started = performance.now();
    const anatomy = buildCatAnatomy({ ...DEFAULT_BUILD, ...options.build });
    const style = typeof options.coat === "string" ? coatById(options.coat) : options.coat ?? coatById("tabby");
    this.relax = options.relax ?? 0.025;
    this.density = options.cell ?? 0.003;
    this.wearing = coatFor(style, anatomy);
    this.hide = growHide(anatomy, this.wearing, this.density, this.relax);
    this.whole = mergeBodies(this.hide, [buildEar(anatomy, this.wearing, 1), buildEar(anatomy, this.wearing, -1)]);

    this.skeleton = new CreatureSkeleton(anatomy);
    this.group.name = "cat";
    this.group.add(this.skeleton.root);

    const shells = options.shells ?? 24;
    this.fur = createFurMaterials(anatomy.boneCount, Math.max(1, shells));

    const skinGeometry = new THREE.BufferGeometry();
    this.shellGeometry = new THREE.InstancedBufferGeometry();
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
    this.upload();

    this.group.add(this.skinMesh, this.shellMesh);

    this.eyes = new CatEyes(this.skeleton, anatomy, style);
    this.whiskers = new CatWhiskers(this.skeleton, anatomy);
    this.teeth = new CatTeeth(this.skeleton, anatomy, this.gumColor());

    this.buildSeconds = (performance.now() - started) / 1000;
  }

  /** The cat this is a model of, as it is built now. */
  get anatomy(): CatAnatomy {
    return this.skeleton.definition;
  }

  get coat(): CatCoat {
    return this.wearing;
  }

  /** All of its skin, ears and all, as the buffers it is drawn from. */
  get body(): MergedBody {
    return this.whole;
  }

  /** The sample size its skin is grown at now, metres. */
  get cell(): number {
    return this.density;
  }

  /** Changes fur quality at runtime. */
  setShellCount(shells: number): void {
    this.shellGeometry.instanceCount = Math.max(1, shells);
    this.fur.uniforms.furShells.value = Math.max(1, shells);
    this.shellMesh.visible = shells > 0;
  }

  /** Gives the cat another coat, there and then: the same cat, painted again. */
  setCoat(coat: string | CoatStyle): void {
    const style = typeof coat === "string" ? coatById(coat) : coat;
    if (style === this.wearing.style) return;
    const anatomy = this.anatomy;
    this.wearing = coatFor(style, anatomy);
    paintBody(this.hide, anatomy.regionCount, this.wearing.paint);
    this.dress();
  }

  /**
   * Grows the cat again, there and then, to another build or with its skin
   * at another density. Everything waits while it grows, which is a second
   * or two: `CatGrower` gets the same done without holding anything up.
   * Whoever has taken the measure of the cat's flesh (`Cat`) has to be told.
   */
  regrow(build: Partial<CatBuild>, cell: number = this.density): void {
    const anatomy = buildCatAnatomy({ ...this.anatomy.build, ...build });
    const coat = coatFor(this.wearing.style, anatomy);
    this.adopt(anatomy.build, growHide(anatomy, coat, cell, this.relax), cell, coat.style);
  }

  /**
   * Takes on a hide grown somewhere else for a cat of this `build`, at this
   * `cell`. `painted` is the coat it was painted with there, if it was: one
   * that has since gone out of fashion is painted over.
   */
  adopt(build: CatBuild, hide: BodyMesh, cell: number, painted?: CoatStyle): void {
    if (!sameBuild(build, this.anatomy.build)) this.skeleton.redefine(buildCatAnatomy(build));
    const anatomy = this.anatomy;
    const style = this.wearing.style;
    // The coat is cut to the cat: a new cat, a new cut of the same coat.
    this.wearing = coatFor(style, anatomy);
    this.hide = hide;
    this.density = cell;
    if (painted !== style) paintBody(hide, anatomy.regionCount, this.wearing.paint);
    this.dress();
  }

  /** Puts together everything that goes with the hide and the coat as they are now, and has it drawn. */
  private dress(): void {
    const anatomy = this.anatomy;
    const coat = this.wearing;
    this.whole = mergeBodies(this.hide, [buildEar(anatomy, coat, 1), buildEar(anatomy, coat, -1)]);
    this.upload();
    this.eyes.setStyle(coat.style);
    this.teeth.setSkin(this.gumColor());
  }

  /** The gum on the teeth takes its colour from the skin beside it. */
  private gumColor(): ReturnType<typeof skinColorNear> {
    return skinColorNear(this.hide, this.anatomy.landmarks.mouth, 0.035, this.fur.uniforms.furRootShade.value);
  }

  /** Hands the body as it is now to the two meshes that draw it. */
  private upload(): void {
    const body = this.whole;
    const skinGeometry = this.skinMesh.geometry;
    // What the graphics card holds is the size it was made, and another body has another number of vertices:
    // so the old buffers are let go, and new ones are made from these the next time the cat is drawn.
    skinGeometry.dispose();
    this.shellGeometry.dispose();
    const attributes: Record<string, THREE.BufferAttribute> = {
      position: new THREE.BufferAttribute(body.positions, 3),
      normal: new THREE.BufferAttribute(body.normals, 3),
      color: new THREE.BufferAttribute(body.colors, 3),
      skinIndex: new THREE.BufferAttribute(body.skinIndex0, 4),
      skinWeight: new THREE.BufferAttribute(body.skinWeight0, 4),
      skinIndex1: new THREE.BufferAttribute(body.skinIndex1, 4),
      skinWeight1: new THREE.BufferAttribute(body.skinWeight1, 4),
      furData: new THREE.BufferAttribute(body.fur, 4),
    };
    const index = new THREE.BufferAttribute(body.indices, 1);
    for (const [name, attribute] of Object.entries(attributes)) {
      skinGeometry.setAttribute(name, attribute);
      this.shellGeometry.setAttribute(name, attribute);
    }
    skinGeometry.setIndex(index);
    this.shellGeometry.setIndex(index);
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
