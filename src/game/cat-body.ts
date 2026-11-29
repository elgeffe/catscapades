import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { Cat } from "../cat/cat";
import { PAW_SIZE } from "../cat/controller";
import type { Physics } from "../physics/physics";

/**
 * The cat as the physics scene sees it: a few kinematic shapes carried by
 * the rig. They are what shoves a mug along a table when the cat walks
 * through it, and what pushes it along when a paw is laid against it. (A
 * blow from a paw is another matter: the simulation gives the thing a knock.)
 */
export class CatBody {
  private readonly torso: RAPIER.RigidBody;
  private readonly legs: RAPIER.RigidBody;
  private readonly head: RAPIER.RigidBody;
  private readonly paws: Record<"FL" | "FR", RAPIER.RigidBody>;
  private readonly bones: { head: THREE.Bone; FL: THREE.Bone; FR: THREE.Bone; HL: THREE.Bone; HR: THREE.Bone };
  private solid = true;
  private pawsOut = false;
  private placed = false;

  constructor(private readonly physics: Physics, private readonly cat: Cat) {
    const half = cat.locomotion.restLength / 2;
    this.torso = physics.addKinematic({ type: "capsule", halfHeight: half, radius: 0.068 }, "cat");
    this.legs = physics.addKinematic({ type: "capsule", halfHeight: half * 0.9, radius: 0.042 }, "cat");
    this.head = physics.addKinematic({ type: "ball", radius: 0.052 }, "cat");
    this.paws = {
      FL: physics.addKinematic({ type: "ball", radius: PAW_SIZE }, "cat"),
      FR: physics.addKinematic({ type: "ball", radius: PAW_SIZE }, "cat"),
    };
    physics.setLayer(this.paws.FL, "none");
    physics.setLayer(this.paws.FR, "none");
    const skeleton = cat.skeleton;
    this.bones = {
      head: skeleton.bone("head"),
      FL: skeleton.bone("toesF.L"),
      FR: skeleton.bone("toesF.R"),
      HL: skeleton.bone("toesH.L"),
      HR: skeleton.bone("toesH.R"),
    };
  }

  /** Forgets where the body was, so that a teleport does not sweep the room. */
  reset(): void {
    this.placed = false;
  }

  /**
   * Carries the shapes to where the rig is now. `laid` makes solid the front
   * paw that is lying against something to push it; `ghost` makes the whole
   * cat pass through props (in the air, where it would otherwise land on
   * things like a hammer).
   */
  update(laid: "FL" | "FR" | null, ghost: boolean): void {
    const pose = this.cat.rig.pose;
    const bones = this.bones;
    if (ghost === this.solid) {
      this.solid = !ghost;
      for (const body of [this.torso, this.legs, this.head]) this.physics.setLayer(body, ghost ? "none" : "cat");
    }
    const armed = laid !== null && !ghost;
    if (armed !== this.pawsOut || armed) {
      this.pawsOut = armed;
      this.physics.setLayer(this.paws.FL, laid === "FL" && armed ? "cat" : "none");
      this.physics.setLayer(this.paws.FR, laid === "FR" && armed ? "cat" : "none");
    }

    // Trunk: a capsule along the spine.
    a.copy(pose.pelvisPosition);
    b.copy(pose.chestPosition);
    this.place(this.torso, a, b);
    // Legs: a thinner capsule slung between the hind and fore paws.
    a.setFromMatrixPosition(bones.HL.matrixWorld).add(c.setFromMatrixPosition(bones.HR.matrixWorld)).multiplyScalar(0.5);
    b.setFromMatrixPosition(bones.FL.matrixWorld).add(c.setFromMatrixPosition(bones.FR.matrixWorld)).multiplyScalar(0.5);
    a.y += 0.045;
    b.y += 0.045;
    this.place(this.legs, a, b);
    c.set(0, -0.005, 0.035).applyQuaternion(pose.headRotation).add(a.setFromMatrixPosition(bones.head.matrixWorld));
    this.move(this.head, c, identity);
    this.move(this.paws.FL, a.setFromMatrixPosition(bones.FL.matrixWorld), identity);
    this.move(this.paws.FR, a.setFromMatrixPosition(bones.FR.matrixWorld), identity);
    this.placed = true;
  }

  private place(body: RAPIER.RigidBody, from: THREE.Vector3, to: THREE.Vector3): void {
    direction.subVectors(to, from);
    const length = direction.length();
    if (length > 1e-5) rotation.setFromUnitVectors(Y, direction.multiplyScalar(1 / length));
    else rotation.identity();
    middle.addVectors(from, to).multiplyScalar(0.5);
    this.move(body, middle, rotation);
  }

  private move(body: RAPIER.RigidBody, position: THREE.Vector3, turn: THREE.Quaternion): void {
    if (this.placed) {
      body.setNextKinematicTranslation(position);
      body.setNextKinematicRotation(turn);
    } else {
      body.setTranslation(position, true);
      body.setRotation(turn, true);
    }
  }
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const middle = new THREE.Vector3();
const direction = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const identity = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
