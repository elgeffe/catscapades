import type { BodyPart } from "./body-builder";
import type { V3 } from "./sdf";

/**
 * Data that fully describes a creature: its skeleton, the tissue hung on it,
 * and how that tissue moves. A definition is pure data plus SDF shapes, so it
 * can be built, measured and tested without a renderer.
 */

export interface BoneSpec {
  readonly name: string;
  readonly parent: string | null;
  /** Rest position of the joint this bone rotates about, in creature space. */
  readonly head: V3;
}

/**
 * A muscle: a spindle of tissue between an origin and an insertion that live
 * on different bones.
 *
 * At runtime the muscle is its own deforming bone. When the joints it crosses
 * move, its attachments move apart or together; the belly stretches along its
 * line of action and swells or thins to conserve volume. Activation stiffens
 * it and adds bulge; relaxed, it lags and wobbles under its own inertia.
 */
export interface MuscleSpec {
  readonly name: string;
  readonly originBone: string;
  /** Attachment points in rest space. */
  readonly origin: V3;
  readonly insertionBone: string;
  readonly insertion: V3;
  /** Rest belly centre as a fraction of the way from origin to insertion. */
  readonly centre: number;
  /** Activation channel, e.g. "FL.ext". Channels are driven by the animator. */
  readonly channel: string;
  /** Natural frequency (Hz) of the belly's wobble when fully relaxed / fully tensed. */
  readonly relaxedHz: number;
  readonly tenseHz: number;
  /** Damping ratio of that wobble (lower = more jiggle). */
  readonly damping: number;
  /** Extra radial swell at full activation, as a fraction of the rest radius. */
  readonly bulge: number;
  /** How far the belly may slide from its kinematic position, in metres. */
  readonly travel: number;
  /** Rest radii `[side, front]`, used to draw the muscle in the lab. */
  readonly radii: readonly [number, number];
  /** Belly frame in rest space (unit axes; z runs origin -> insertion). */
  readonly basis: readonly [V3, V3, V3];
  readonly restCentre: V3;
  readonly restLength: number;
}

/**
 * A passive soft mass: belly pouch, cheeks, scruff, rump fat.
 *
 * It hangs off one bone and is simulated as a damped pendulum-spring, so it
 * sways with gravity and overshoots when its host accelerates.
 */
export interface SoftMassSpec {
  readonly name: string;
  readonly hostBone: string;
  readonly restCentre: V3;
  readonly hz: number;
  readonly damping: number;
  readonly travel: number;
  /** Fraction of gravity the mass feels: how much it sags and swings. */
  readonly gravity: number;
  /** Per-axis freedom in host space; 0 locks an axis. */
  readonly freedom: V3;
  /** Rest semi-axes, used for volume-preserving squash and the lab overlay. */
  readonly radii: V3;
}

export interface CreatureDefinition {
  readonly bones: readonly BoneSpec[];
  readonly muscles: readonly MuscleSpec[];
  readonly softMasses: readonly SoftMassSpec[];
  readonly parts: readonly BodyPart[];
  /**
   * Total skinning bones: skeleton first, then one per muscle, then one per
   * soft mass. Body parts index into this combined list.
   */
  readonly boneCount: number;
  readonly regionCount: number;
}

/** Fluent helper for assembling a skeleton and resolving bone names to indices. */
export class SkeletonBuilder {
  readonly bones: BoneSpec[] = [];
  private readonly lookup = new Map<string, number>();

  bone(name: string, parent: string | null, head: V3): number {
    if (this.lookup.has(name)) throw new Error(`Duplicate bone "${name}".`);
    if (parent !== null && !this.lookup.has(parent)) throw new Error(`Bone "${name}" has unknown parent "${parent}".`);
    this.lookup.set(name, this.bones.length);
    this.bones.push({ name, parent, head });
    return this.bones.length - 1;
  }

  index(name: string): number {
    const index = this.lookup.get(name);
    if (index === undefined) throw new Error(`Unknown bone "${name}".`);
    return index;
  }

  head(name: string): V3 {
    return (this.bones[this.index(name)] as BoneSpec).head;
  }
}
