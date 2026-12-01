import * as THREE from "three";
import type { CreatureDefinition, MuscleSpec, SoftMassSpec } from "./definition";

/**
 * Runtime skeleton for a generated creature.
 *
 * Skinning bones come in three groups, in this order:
 *
 *  1. skeleton bones — a normal hierarchy the rig poses;
 *  2. muscle bones — free-floating, driven every frame by the soft-tissue
 *     simulation from the attachments they span;
 *  3. soft-mass bones — free-floating fat pads and loose skin.
 *
 * Rest rotations are identity everywhere, so a joint's local rotation is
 * expressed in the creature's own axes (X lateral, Y up, Z forward), which
 * keeps the procedural animation code readable.
 *
 * The skeleton is posed in world space: the skinned meshes stay at the scene
 * origin and the root bone carries the creature around. Feet can then be
 * pinned to world positions without any space conversions.
 */
export class CreatureSkeleton<Definition extends CreatureDefinition = CreatureDefinition> {
  readonly root: THREE.Bone;
  /** All skinning bones in definition order. */
  readonly bones: THREE.Bone[] = [];
  readonly skeleton: THREE.Skeleton;
  /** Number of hierarchy bones; muscle bones start at this index. */
  readonly jointCount: number;
  readonly muscleBones: THREE.Bone[] = [];
  readonly softBones: THREE.Bone[] = [];
  /** Rest-pose joint positions in creature space, by bone index. */
  readonly restPositions: THREE.Vector3[] = [];
  private readonly byName = new Map<string, THREE.Bone>();
  private readonly indexByName = new Map<string, number>();
  private current: Definition;

  constructor(definition: Definition) {
    this.current = definition;
    const inverses: THREE.Matrix4[] = [];
    this.jointCount = definition.bones.length;

    definition.bones.forEach((spec, index) => {
      const bone = new THREE.Bone();
      bone.name = spec.name;
      const rest = new THREE.Vector3().fromArray(spec.head);
      this.restPositions.push(rest);
      if (spec.parent === null) {
        bone.position.copy(rest);
      } else {
        const parent = this.byName.get(spec.parent);
        if (!parent) throw new Error(`Bone "${spec.name}" declared before its parent "${spec.parent}".`);
        bone.position.copy(rest).sub(this.restPositions[this.indexByName.get(spec.parent) as number] as THREE.Vector3);
        parent.add(bone);
      }
      this.byName.set(spec.name, bone);
      this.indexByName.set(spec.name, index);
      this.bones.push(bone);
      inverses.push(new THREE.Matrix4().makeTranslation(-rest.x, -rest.y, -rest.z));
    });
    const root = this.bones[0];
    if (!root) throw new Error("A creature needs at least a root bone.");
    this.root = root;

    const addFree = (name: string, rest: THREE.Matrix4, bucket: THREE.Bone[]): void => {
      const bone = new THREE.Bone();
      bone.name = name;
      // These are written directly in world space by the simulation.
      bone.matrixAutoUpdate = false;
      bone.matrixWorldAutoUpdate = false;
      bone.matrixWorld.copy(rest);
      bone.matrix.copy(rest);
      this.byName.set(name, bone);
      this.indexByName.set(name, this.bones.length);
      this.restPositions.push(new THREE.Vector3().setFromMatrixPosition(rest));
      this.bones.push(bone);
      bucket.push(bone);
      inverses.push(rest.clone().invert());
    };
    for (const muscle of definition.muscles) addFree(`m:${muscle.name}`, muscleRestMatrix(muscle), this.muscleBones);
    for (const mass of definition.softMasses) addFree(`s:${mass.name}`, softRestMatrix(mass), this.softBones);

    this.skeleton = new THREE.Skeleton(this.bones, inverses);
    this.root.updateMatrixWorld(true);
  }

  /** What this is the skeleton of, as it is built now. */
  get definition(): Definition {
    return this.current;
  }

  /**
   * Takes on the same creature built some other way: fatter, say. The bones
   * of the skeleton proper have to be the same bones standing in the same
   * places, since everything that poses them has taken their measure; it is
   * the flesh hung on them that may differ. The pose is left as it is.
   * Whoever worked anything out from where the muscles and soft masses used
   * to rest (`SoftTissue`, for one) has to be told to do it again.
   */
  redefine(definition: Definition): void {
    const names = [
      ...definition.bones.map((bone) => bone.name),
      ...definition.muscles.map((muscle) => `m:${muscle.name}`),
      ...definition.softMasses.map((mass) => `s:${mass.name}`),
    ];
    if (names.length !== this.bones.length || names.some((name, index) => (this.bones[index] as THREE.Bone).name !== name)) {
      throw new Error("A creature can only be redefined with the bones it has.");
    }
    definition.bones.forEach((spec, index) => {
      const rest = this.restPositions[index] as THREE.Vector3;
      if (Math.hypot(spec.head[0] - rest.x, spec.head[1] - rest.y, spec.head[2] - rest.z) > 1e-9) {
        throw new Error(`Bone "${spec.name}" has moved: a creature can be redefined in its flesh, not in its bones.`);
      }
    });
    const inverses = this.skeleton.boneInverses;
    let index = this.jointCount;
    const rehang = (rest: THREE.Matrix4): void => {
      (this.restPositions[index] as THREE.Vector3).setFromMatrixPosition(rest);
      (inverses[index] as THREE.Matrix4).copy(rest).invert();
      index += 1;
    };
    for (const muscle of definition.muscles) rehang(muscleRestMatrix(muscle));
    for (const mass of definition.softMasses) rehang(softRestMatrix(mass));
    this.current = definition;
  }

  bone(name: string): THREE.Bone {
    const bone = this.byName.get(name);
    if (!bone) throw new Error(`Unknown bone "${name}".`);
    return bone;
  }

  index(name: string): number {
    const index = this.indexByName.get(name);
    if (index === undefined) throw new Error(`Unknown bone "${name}".`);
    return index;
  }

  rest(name: string): THREE.Vector3 {
    return this.restPositions[this.index(name)] as THREE.Vector3;
  }

  /** Returns every joint to the rest pose, with the root at the origin. */
  resetPose(): void {
    for (let index = 0; index < this.jointCount; index += 1) {
      const bone = this.bones[index] as THREE.Bone;
      bone.quaternion.identity();
      bone.scale.set(1, 1, 1);
    }
    this.root.position.copy(this.restPositions[0] as THREE.Vector3);
    this.root.updateMatrixWorld(true);
  }
}

export function muscleRestMatrix(muscle: MuscleSpec): THREE.Matrix4 {
  const [u, v, w] = muscle.basis;
  return new THREE.Matrix4().makeBasis(
    new THREE.Vector3().fromArray(u),
    new THREE.Vector3().fromArray(v),
    new THREE.Vector3().fromArray(w),
  ).setPosition(muscle.restCentre[0], muscle.restCentre[1], muscle.restCentre[2]);
}

export function softRestMatrix(mass: SoftMassSpec): THREE.Matrix4 {
  return new THREE.Matrix4().makeTranslation(mass.restCentre[0], mass.restCentre[1], mass.restCentre[2]);
}
