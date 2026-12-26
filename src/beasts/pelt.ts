import * as THREE from "three";
import { clamp } from "../core/math";
import type { MergedBody } from "../creature/body-builder";
import { createFurMaterials, installCreatureShader, type FurMaterials } from "../creature/fur";

/**
 * A grown skin with its fur or its down, ready to be drawn on any number of
 * skeletons of the kind it was grown for: a flock of pigeons is one of these.
 */

export interface PeltOptions {
  /** Layers of fur on the best setting. 0 is bare skin. */
  readonly shells: number;
  readonly strand?: number;
  readonly rough?: number;
}

export interface Worn {
  readonly skin: THREE.SkinnedMesh;
  /** How much of the fur is drawn, 0..1. The same coat is on every animal of the kind, so they all have to be asked for the same. */
  setFur(amount: number): void;
}

export class Pelt {
  readonly fur: FurMaterials;
  private readonly attributes: Record<string, THREE.BufferAttribute>;
  private readonly index: THREE.BufferAttribute;
  private readonly surface = new THREE.BufferGeometry();
  private readonly flat = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending });

  constructor(mesh: MergedBody, boneCount: number, private readonly options: PeltOptions) {
    this.attributes = {
      position: new THREE.BufferAttribute(mesh.positions, 3),
      normal: new THREE.BufferAttribute(mesh.normals, 3),
      color: new THREE.BufferAttribute(mesh.colors, 3),
      skinIndex: new THREE.BufferAttribute(mesh.skinIndex0, 4),
      skinWeight: new THREE.BufferAttribute(mesh.skinWeight0, 4),
      skinIndex1: new THREE.BufferAttribute(mesh.skinIndex1, 4),
      skinWeight1: new THREE.BufferAttribute(mesh.skinWeight1, 4),
      furData: new THREE.BufferAttribute(mesh.fur, 4),
    };
    this.index = new THREE.BufferAttribute(mesh.indices, 1);
    this.dress(this.surface);
    this.surface.computeBoundingSphere();
    // Its own bounds, with room to rear up or lie down in, so that one behind the camera costs nothing.
    (this.surface.boundingSphere as THREE.Sphere).radius *= 1.25;
    this.fur = createFurMaterials(boneCount, Math.max(1, options.shells));
    this.fur.uniforms.furDensity.value /= options.strand ?? 1;
    if (options.rough !== undefined) {
      this.fur.skin.roughness = options.rough;
      this.fur.skin.sheen = 0;
    }
    installCreatureShader(this.flat, this.fur.uniforms, options.shells > 0 ? "coat" : "skin");
  }

  private dress(geometry: THREE.BufferGeometry): void {
    for (const [name, attribute] of Object.entries(this.attributes)) geometry.setAttribute(name, attribute);
    geometry.setIndex(this.index);
  }

  /** Puts it on a skeleton, whose bones are in `group`. */
  wear(skeleton: THREE.Skeleton, group: THREE.Object3D): Worn {
    const { fur, options, surface } = this;
    const identity = new THREE.Matrix4();
    const reach = surface.boundingSphere as THREE.Sphere;
    const skin = new THREE.SkinnedMesh(surface, fur.skin);
    skin.boundingSphere = reach.clone();
    skin.castShadow = true;
    skin.receiveShadow = true;
    skin.customDepthMaterial = fur.depth;
    skin.userData.aoMaterial = this.flat;
    skin.bind(skeleton, identity);
    group.add(skin);
    if (options.shells === 0) return { skin, setFur: () => undefined };
    const layers = new THREE.InstancedBufferGeometry();
    this.dress(layers);
    layers.instanceCount = options.shells;
    const coat = new THREE.SkinnedMesh(layers, fur.shell);
    coat.boundingSphere = reach.clone();
    coat.receiveShadow = true;
    coat.userData.noAO = true;
    coat.bind(skeleton, identity);
    group.add(coat);
    return {
      skin,
      setFur: (amount) => {
        const count = Math.round(options.shells * clamp(amount, 0, 1));
        layers.instanceCount = Math.max(1, count);
        fur.uniforms.furShells.value = Math.max(1, count);
        coat.visible = count > 0;
      },
    };
  }
}
