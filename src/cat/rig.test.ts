import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildCatAnatomy, LEG_IDS, type CatAnatomy } from "./anatomy";
import { CatRig } from "./rig";

function build(): { rig: CatRig; skeleton: CreatureSkeleton; anatomy: CatAnatomy } {
  const anatomy = buildCatAnatomy();
  const skeleton = new CreatureSkeleton(anatomy);
  return { rig: new CatRig(skeleton, anatomy), skeleton, anatomy };
}

const angleOf = (q: THREE.Quaternion): number => 2 * Math.acos(Math.min(1, Math.abs(q.w)));

describe("CatRig", () => {
  it("returns the rest pose for the rest goals", () => {
    const { rig, skeleton, anatomy } = build();
    // The skin is grown with the mouth ajar; at rest the rig holds it shut.
    rig.pose.jaw = anatomy.landmarks.jawAjar;
    rig.solve();
    let worstAngle = 0;
    let worstName = "";
    let worstOffset = 0;
    for (let index = 1; index < skeleton.jointCount; index += 1) {
      const bone = skeleton.bones[index] as THREE.Bone;
      const angle = angleOf(bone.quaternion);
      if (angle > worstAngle) {
        worstAngle = angle;
        worstName = bone.name;
      }
      const world = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
      worstOffset = Math.max(worstOffset, world.distanceTo(skeleton.restPositions[index] as THREE.Vector3));
    }
    expect(worstAngle, `largest joint rotation at rest (${worstName})`).toBeLessThan(0.05);
    expect(worstOffset).toBeLessThan(0.0015);
    for (const id of LEG_IDS) expect(rig.reachError[id]).toBe(0);
  });

  it("keeps the legs exact: rest goals give identity limb rotations", () => {
    const { rig, skeleton } = build();
    rig.solve();
    for (const name of ["humerus.L", "radius.R", "metacarpus.L", "femur.R", "tibia.L", "metatarsus.R", "toesF.L", "toesH.R", "scapula.L"]) {
      expect(angleOf(skeleton.bone(name).quaternion), name).toBeLessThan(1e-4);
    }
  });

  it("plants every paw on its goal and preserves bone lengths when the body moves", () => {
    const { rig, skeleton } = build();
    const pose = rig.pose;
    // Crouch, twist and lean while the paws stay where they are.
    pose.pelvisPosition.y -= 0.03;
    pose.pelvisPosition.x += 0.012;
    pose.chestPosition.y -= 0.045;
    pose.chestPosition.z -= 0.012;
    pose.chestRotation.setFromEuler(new THREE.Euler(0.12, 0.3, -0.08));
    pose.pelvisRotation.setFromEuler(new THREE.Euler(-0.1, -0.15, 0.06));
    pose.headPosition.y -= 0.05;
    pose.legs.FL.position.z += 0.05;
    pose.legs.HR.position.z -= 0.04;
    rig.solve();
    for (const id of LEG_IDS) {
      expect(rig.reachError[id], id).toBe(0);
      const toes = skeleton.bone(`${id[0] === "F" ? "toesF" : "toesH"}.${id[1]}`);
      const world = new THREE.Vector3().setFromMatrixPosition(toes.matrixWorld);
      expect(Math.hypot(world.x - pose.legs[id].position.x, world.z - pose.legs[id].position.z), id).toBeLessThan(1e-5);
    }
    const lengthOf = (a: string, b: string): number =>
      new THREE.Vector3().setFromMatrixPosition(skeleton.bone(a).matrixWorld)
        .distanceTo(new THREE.Vector3().setFromMatrixPosition(skeleton.bone(b).matrixWorld));
    for (const [a, b] of [["femur.L", "tibia.L"], ["tibia.L", "metatarsus.L"], ["humerus.R", "radius.R"], ["radius.R", "metacarpus.R"], ["spine2", "spine3"], ["neck2", "neck3"]] as const) {
      const rest = skeleton.rest(a).distanceTo(skeleton.rest(b));
      expect(Math.abs(lengthOf(a, b) - rest) / rest, `${a}-${b}`).toBeLessThan(0.05);
    }
  });

  it("lifts a paw off its goal instead of stretching the leg", () => {
    const { rig } = build();
    rig.pose.legs.FR.position.z += 0.4;
    rig.solve();
    expect(rig.reachError.FR).toBeGreaterThan(0.1);
  });

  it("slides the shoulder blade up when the foreleg is compressed", () => {
    const { rig } = build();
    rig.pose.chestPosition.y -= 0.05;
    rig.solve();
    expect(rig.scapulaLift.L).toBeGreaterThan(0.01);
  });
});
