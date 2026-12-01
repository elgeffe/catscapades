import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildCatAnatomy, DEFAULT_BUILD } from "../cat/anatomy";
import { CreatureSkeleton } from "./creature-skeleton";

describe("CreatureSkeleton", () => {
  it("takes on the same creature with other flesh, and keeps its pose", () => {
    const skeleton = new CreatureSkeleton(buildCatAnatomy({ ...DEFAULT_BUILD, chonk: 0 }));
    const fat = buildCatAnatomy({ ...DEFAULT_BUILD, chonk: 1 });
    skeleton.bone("spine2").rotation.x = 0.3;
    skeleton.root.updateMatrixWorld(true);
    const posed = skeleton.bone("chest").matrixWorld.clone();
    const belly = skeleton.rest("s:bellyPouch").clone();

    skeleton.redefine(fat);
    expect(skeleton.definition).toBe(fat);
    expect(skeleton.bone("chest").matrixWorld.equals(posed)).toBe(true);
    // The belly of a fat cat hangs lower, and the skin bound to it is bound to it there.
    expect(skeleton.rest("s:bellyPouch").y).toBeLessThan(belly.y - 0.005);
    const born = new CreatureSkeleton(fat);
    skeleton.skeleton.boneInverses.forEach((inverse, index) => {
      expect(inverse.equals(born.skeleton.boneInverses[index] as THREE.Matrix4), skeleton.bones[index]?.name).toBe(true);
    });
  });

  it("will not take on a creature with other bones, or with its bones somewhere else", () => {
    const anatomy = buildCatAnatomy();
    const skeleton = new CreatureSkeleton(anatomy);
    expect(() => skeleton.redefine({ ...anatomy, softMasses: anatomy.softMasses.slice(1) })).toThrow(/bones it has/);
    const moved = anatomy.bones.map((bone) => (bone.name === "chest" ? { ...bone, head: [bone.head[0], bone.head[1] + 0.01, bone.head[2]] as const } : bone));
    expect(() => skeleton.redefine({ ...anatomy, bones: moved })).toThrow(/has moved/);
    // And it is none the worse for having been asked.
    expect(skeleton.definition).toBe(anatomy);
  });
});
