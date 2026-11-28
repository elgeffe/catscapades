import * as THREE from "three";
import { buildBody, type BodyMesh } from "../creature/body-builder";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildHumanAnatomy, HumanRegion, SIDES, type HumanAnatomy, type Side } from "./human-anatomy";

export type Expression = "neutral" | "cross" | "surprised" | "pleased" | "sleepy";

export interface HumanColours {
  readonly skin: number;
  readonly hair: number;
  readonly top: number;
  readonly trousers: number;
  readonly slippers: number;
}

export const DEFAULT_COLOURS: HumanColours = { skin: 0xd9a385, hair: 0x3b2a26, top: 0xd98f3a, trousers: 0x3c4b63, slippers: 0xb24a3c };

const smooth = (a: number, b: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The human you can see: a generated, skinned body with a few features stuck on its face. */
export class HumanModel {
  readonly group = new THREE.Group();
  readonly anatomy: HumanAnatomy;
  readonly skeleton: CreatureSkeleton;
  readonly mesh: THREE.SkinnedMesh;
  readonly body: BodyMesh;
  private readonly brows: Record<Side, THREE.Mesh>;
  private readonly lids: Record<Side, THREE.Mesh>;
  private readonly mouth: THREE.Mesh;
  private expression: Expression = "neutral";
  private blink = 0;
  private blinkTimer = 2.4;

  constructor(colours: HumanColours = DEFAULT_COLOURS) {
    this.anatomy = buildHumanAnatomy();
    const palette: Record<number, THREE.Color> = {
      [HumanRegion.SKIN]: new THREE.Color(colours.skin),
      [HumanRegion.HAIR]: new THREE.Color(colours.hair),
      [HumanRegion.TOP]: new THREE.Color(colours.top),
      [HumanRegion.TROUSERS]: new THREE.Color(colours.trousers),
      [HumanRegion.SLIPPERS]: new THREE.Color(colours.slippers),
    };
    // Clothes lie over skin, hair over everything: where layers meet, the outer one wins.
    const layers = [HumanRegion.HAIR, HumanRegion.TOP, HumanRegion.TROUSERS, HumanRegion.SLIPPERS];
    const skin = palette[HumanRegion.SKIN] as THREE.Color;
    this.body = buildBody({
      parts: this.anatomy.parts,
      boneCount: this.anatomy.boneCount,
      regionCount: this.anatomy.regionCount,
      cell: 0.0085,
      smoothing: 2,
      coat: (sample, out) => {
        let left = 1;
        let r = 0;
        let g = 0;
        let b = 0;
        for (const region of layers) {
          const cover = smooth(0.22, 0.36, sample.regions[region] as number) * left;
          if (cover <= 0) continue;
          const colour = palette[region] as THREE.Color;
          r += colour.r * cover;
          g += colour.g * cover;
          b += colour.b * cover;
          left -= cover;
        }
        // A flush on the cheeks and nose keeps the face from looking like putty.
        const blush = sample.z > 0.07 && sample.y > 1.5 && sample.y < 1.59 ? 0.12 * smooth(0.035, 0.06, Math.abs(sample.x)) * smooth(1.5, 1.53, sample.y) : 0;
        out.r = r + (skin.r + blush * 0.25) * left;
        out.g = g + (skin.g - blush * 0.12) * left;
        out.b = b + (skin.b - blush * 0.1) * left;
        out.furScale = 0;
      },
    });

    // The body is built for eight influences a vertex; four is plenty here, as long as they add up to one.
    const count = this.body.vertexCount;
    const weights = new Float32Array(count * 4);
    for (let v = 0; v < count; v += 1) {
      let sum = 0;
      for (let n = 0; n < 4; n += 1) sum += this.body.skinWeight0[v * 4 + n] as number;
      for (let n = 0; n < 4; n += 1) weights[v * 4 + n] = sum > 0 ? (this.body.skinWeight0[v * 4 + n] as number) / sum : n === 0 ? 1 : 0;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.body.positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(this.body.normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.body.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(this.body.skinIndex0, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    geometry.setIndex(new THREE.BufferAttribute(this.body.indices, 1));

    this.skeleton = new CreatureSkeleton(this.anatomy);
    this.group.name = "human";
    this.group.add(this.skeleton.root);
    this.mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
    this.mesh.name = "human-body";
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.bind(this.skeleton.skeleton, new THREE.Matrix4());
    this.group.add(this.mesh);

    // ---- face ------------------------------------------------------------------------
    const head = this.skeleton.bone("head");
    const origin = this.skeleton.rest("head");
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d1614, roughness: 0.35 });
    const frames = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.4, metalness: 0.2 });
    const lidMaterial = new THREE.MeshStandardMaterial({ color: colours.skin, roughness: 0.9 });
    const hairMaterial = new THREE.MeshStandardMaterial({ color: colours.hair, roughness: 0.9 });
    const attach = (mesh: THREE.Mesh, x: number, y: number, z: number): THREE.Mesh => {
      mesh.position.set(x - origin.x, y - origin.y, z - origin.z);
      mesh.castShadow = false;
      mesh.userData.noAO = true;
      head.add(mesh);
      return mesh;
    };
    const marks = this.anatomy.landmarks;
    const brows = {} as Record<Side, THREE.Mesh>;
    const lids = {} as Record<Side, THREE.Mesh>;
    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      const [ex, ey, ez] = marks.eye[s];
      const eye = attach(new THREE.Mesh(new THREE.SphereGeometry(0.0115, 16, 12), dark), ex, ey, ez);
      eye.scale.set(1, 1.25, 0.6);
      eye.rotation.y = sign * 0.3;
      const lid = attach(new THREE.Mesh(new THREE.SphereGeometry(0.0128, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), lidMaterial), ex, ey, ez);
      lid.rotation.y = sign * 0.3;
      lid.scale.set(1, 1.25, 0.66);
      lids[s] = lid;
      const brow = attach(new THREE.Mesh(new THREE.CapsuleGeometry(0.0036, 0.022, 4, 8), hairMaterial), ex * 1.02, ey + 0.031, ez - 0.001);
      brow.rotation.z = Math.PI / 2;
      brows[s] = brow;
      // Round glasses.
      const rim = attach(new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0021, 8, 28), frames), ex, ey - 0.002, ez + 0.012);
      rim.rotation.y = sign * 0.22;
      const arm = attach(new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.1, 6), frames), sign * 0.078, ey + 0.002, ez - 0.045);
      arm.rotation.x = Math.PI / 2;
      arm.rotation.z = sign * 0.42;
    }
    const bridge = attach(new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.024, 6), frames), 0, marks.eye.L[1] + 0.004, marks.eye.L[2] + 0.017);
    bridge.rotation.z = Math.PI / 2;
    this.brows = brows;
    this.lids = lids;
    this.mouth = attach(new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 10), dark), marks.mouth[0], marks.mouth[1], marks.mouth[2]);
    this.setExpression("neutral");
  }

  setExpression(expression: Expression): void {
    this.expression = expression;
  }

  /** Moves the face towards its expression and blinks. */
  update(dt: number): void {
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 2 + Math.random() * 3.5;
      this.blink = 1;
    }
    this.blink = Math.max(0, this.blink - dt * 8);
    const face = FACES[this.expression];
    const rate = 1 - Math.exp(-14 * dt);
    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      const brow = this.brows[s];
      // Inner ends down for cross, whole brow up for surprise.
      const tilt = Math.PI / 2 - sign * face.browTilt;
      brow.rotation.z += (tilt - brow.rotation.z) * rate;
      const height = this.browRest(s) + face.browRaise;
      brow.position.y += (height - brow.position.y) * rate;
      const closed = Math.max(this.blink, face.lids);
      const lid = this.lids[s];
      const angle = -1.25 + closed * 1.5;
      lid.rotation.x += (angle - lid.rotation.x) * (1 - Math.exp(-40 * dt));
    }
    const mouth = this.mouth;
    mouth.scale.x += (face.mouthWide - mouth.scale.x) * rate;
    mouth.scale.y += (face.mouthOpen - mouth.scale.y) * rate;
    mouth.scale.z = 0.5;
  }

  private browRest(side: Side): number {
    return this.anatomy.landmarks.eye[side][1] + 0.031 - this.skeleton.rest("head").y;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const FACES: Record<Expression, { browTilt: number; browRaise: number; lids: number; mouthWide: number; mouthOpen: number }> = {
  neutral: { browTilt: 0.06, browRaise: 0, lids: 0.12, mouthWide: 1.25, mouthOpen: 0.22 },
  cross: { browTilt: -0.38, browRaise: -0.006, lids: 0.3, mouthWide: 1.05, mouthOpen: 0.2 },
  surprised: { browTilt: 0.16, browRaise: 0.012, lids: 0, mouthWide: 0.85, mouthOpen: 1.05 },
  pleased: { browTilt: 0.14, browRaise: 0.004, lids: 0.35, mouthWide: 1.7, mouthOpen: 0.3 },
  sleepy: { browTilt: 0.1, browRaise: -0.002, lids: 0.7, mouthWide: 1.0, mouthOpen: 0.2 },
};
