import * as THREE from "three";
import { buildBody, mergeBodies, paintBody, type CoatFunction, type MergedBody } from "../creature/body-builder";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildBook } from "./book";
import { buildHumanAnatomy, HumanRegion, SIDES, type HumanAnatomy, type Side } from "./human-anatomy";

export type Expression = "neutral" | "cross" | "surprised" | "pleased" | "sleepy";

export interface HumanColours {
  readonly skin: number;
  readonly hair: number;
  readonly top: number;
  readonly trousers: number;
  readonly slippers: number;
  /** False for somebody who does not wear glasses. */
  readonly glasses?: boolean;
}

export const DEFAULT_COLOURS: HumanColours = { skin: 0xd9a385, hair: 0x3b2a26, top: 0xd98f3a, trousers: 0x3c4b63, slippers: 0xb24a3c };

/** How finely the body's skin is drawn, and the hands': the length of the side of a sample cell, metres. A finger is 16 mm thick. */
const BODY_CELL = 0.0085;
const HAND_CELL = 0.0025;
/** A finger lies askew across the cells it is sampled in, and comes out ribbed unless its skin is put back where it belongs. */
const HAND_SMOOTHING = 2;
const HAND_SETTLE = 2;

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
  readonly body: MergedBody;
  /** How many of the body's vertices are the hands': the last ones. */
  readonly handVertices: number;
  /** How long the hands took to grow, seconds. */
  readonly handSeconds: number;
  /** What they read: shown in their hands when they have it out. */
  private readonly book: THREE.Mesh;
  private readonly brows: Record<Side, THREE.Mesh>;
  private readonly lids: Record<Side, THREE.Mesh>;
  private readonly mouth: THREE.Mesh;
  private readonly lips: THREE.Mesh;
  private readonly lipsRest: number;
  /** Set while they are saying something: the mouth goes. */
  speaking = false;
  private talk = 0;
  private expression: Expression = "neutral";
  private blink = 0;
  private blinkTimer = 2.4;

  /** How much of each vertex belongs to skin, hair and each piece of clothing: what it takes to dress the same body in other colours. */
  private readonly regions: Float32Array;

  /**
   * `hands` says how finely the hands are drawn, if not as finely as usual:
   * for trying it out in the lab. Given somebody to be `like`, nothing is
   * grown at all: this is the same body, in other clothes.
   */
  constructor(colours: HumanColours = DEFAULT_COLOURS, hands: { readonly cell?: number; readonly smoothing?: number; readonly settle?: number } = {}, like?: HumanModel) {
    this.anatomy = like?.anatomy ?? buildHumanAnatomy();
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
    const coat: CoatFunction = (sample, out) => {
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
    };
    const { boneCount, regionCount } = this.anatomy;
    if (like) {
      this.body = { ...like.body, colors: new Float32Array(like.body.colors.length) };
      this.regions = like.regions;
      this.handVertices = like.handVertices;
      this.handSeconds = 0;
      const count = this.body.vertexCount;
      paintBody({ ...this.body, regions: this.regions, fur: new Float32Array(count * 4), furLength: new Float32Array(count) }, regionCount, coat);
    } else {
      const trunk = buildBody({ parts: this.anatomy.parts, boneCount, regionCount, cell: BODY_CELL, smoothing: 2, coat });
      // The hands are grown by themselves, three times as finely, and come out of the ends of the sleeves.
      const grown = buildBody({
        parts: this.anatomy.handParts,
        boneCount,
        regionCount,
        cell: hands.cell ?? HAND_CELL,
        smoothing: hands.smoothing ?? HAND_SMOOTHING,
        settle: hands.settle ?? HAND_SETTLE,
        coat,
      });
      this.body = mergeBodies(trunk, [grown]);
      this.regions = new Float32Array(trunk.regions.length + grown.regions.length);
      this.regions.set(trunk.regions);
      this.regions.set(grown.regions, trunk.regions.length);
      this.handVertices = grown.vertexCount;
      this.handSeconds = (grown.timings.surface ?? 0) + (grown.timings.skin ?? 0);
    }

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
    this.book = buildBook();
    this.book.visible = false;
    this.book.userData.noAO = true;
    this.group.add(this.book);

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
      if (colours.glasses === false) continue;
      // Round glasses.
      const rim = attach(new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0021, 8, 28), frames), ex, ey - 0.002, ez + 0.012);
      rim.rotation.y = sign * 0.22;
      const arm = attach(new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.1, 6), frames), sign * 0.078, ey + 0.002, ez - 0.045);
      arm.rotation.x = Math.PI / 2;
      arm.rotation.z = sign * 0.42;
    }
    if (colours.glasses !== false) {
      const bridge = attach(new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.024, 6), frames), 0, marks.eye.L[1] + 0.004, marks.eye.L[2] + 0.017);
      bridge.rotation.z = Math.PI / 2;
    }
    this.brows = brows;
    this.lids = lids;
    // The mouth: a line that turns up at the corners or down at them, and behind it the dark of it open.
    this.mouth = attach(new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 10), dark), marks.mouth[0], marks.mouth[1], marks.mouth[2]);
    this.mouth.scale.set(0.01, 0.01, 0.5);
    this.lips = attach(new THREE.Mesh(lipLine(), dark), marks.mouth[0], marks.mouth[1], marks.mouth[2] + 0.0035);
    this.lips.morphTargetInfluences = [0];
    this.lipsRest = this.lips.position.y;
    this.setExpression("neutral");
  }

  setExpression(expression: Expression): void {
    this.expression = expression;
  }

  /** Shows what they are reading where their hands have it, as much of it as is out, 0..1; or nothing, if none of it is. */
  showBook(shown: number, position: THREE.Vector3, rotation: THREE.Quaternion): void {
    const book = this.book;
    book.visible = shown > 0.02;
    if (!book.visible) return;
    book.position.copy(position);
    book.quaternion.copy(rotation);
    book.scale.setScalar(shown);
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
    // Talking, the jaw goes a few times a second and never quite evenly.
    this.talk = this.speaking ? this.talk + dt : 0;
    const flap = this.speaking ? 0.5 + 0.5 * Math.sin(this.talk * 19) * Math.sin(this.talk * 5.3 + 1.1) : 0;
    const open = Math.max(face.mouthOpen, flap * TALK_OPEN);
    const mouth = this.mouth;
    mouth.scale.x += ((open > 0.05 ? (face.mouthOpen > flap * TALK_OPEN ? face.mouthWide : TALK_WIDE * face.lipsWide) : 0.01) - mouth.scale.x) * rate;
    mouth.scale.y += (Math.max(open, 0.01) - mouth.scale.y) * (1 - Math.exp(-30 * dt));
    mouth.scale.z = 0.5;
    // The line of the lips rides on top of whatever is open under it, and gives way to a mouth that is wide open.
    const lips = this.lips;
    const influences = lips.morphTargetInfluences as number[];
    influences[0] = (influences[0] as number) + (face.smile - (influences[0] as number)) * rate;
    lips.scale.x += (face.lipsWide * (open > 0.8 ? 0.55 : 1) - lips.scale.x) * rate;
    lips.position.y += (this.lipsRest + mouth.scale.y * 0.0105 - lips.position.y) * (1 - Math.exp(-30 * dt));
  }

  private browRest(side: Side): number {
    return this.anatomy.landmarks.eye[side][1] + 0.031 - this.skeleton.rest("head").y;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.book.geometry.dispose();
    (this.book.material as THREE.Material).dispose();
  }
}

/**
 * What each expression does to the face. `smile` is how far the corners of
 * the mouth are turned up (down, if negative); `lipsWide` how wide the line
 * of it is; `mouthOpen` and `mouthWide` the dark of it when it is open.
 */
interface Face {
  browTilt: number;
  browRaise: number;
  lids: number;
  smile: number;
  lipsWide: number;
  mouthWide: number;
  mouthOpen: number;
}

const FACES: Record<Expression, Face> = {
  neutral: { browTilt: 0.06, browRaise: 0, lids: 0.12, smile: 0.12, lipsWide: 0.9, mouthWide: 1, mouthOpen: 0 },
  cross: { browTilt: -0.38, browRaise: -0.006, lids: 0.3, smile: -0.7, lipsWide: 0.8, mouthWide: 1, mouthOpen: 0 },
  surprised: { browTilt: 0.16, browRaise: 0.012, lids: 0, smile: 0, lipsWide: 0.6, mouthWide: 0.85, mouthOpen: 1.05 },
  pleased: { browTilt: 0.05, browRaise: 0.005, lids: 0.22, smile: 1, lipsWide: 1.15, mouthWide: 1, mouthOpen: 0 },
  sleepy: { browTilt: 0.1, browRaise: -0.002, lids: 0.7, smile: 0.05, lipsWide: 0.75, mouthWide: 1, mouthOpen: 0 },
};
/** How far the mouth opens on the loudest syllable, as a share of wide open, and how wide: most of the way to the corners of the lips. */
const TALK_OPEN = 0.6;
const TALK_WIDE = 1.15;

/**
 * The line of a closed mouth: a thin tube from corner to corner that follows
 * the curve of the face, with a second shape to blend towards in which the
 * corners are turned up into a smile. Blending the other way turns them down.
 */
function lipLine(): THREE.BufferGeometry {
  const halfWidth = 0.0165;
  const thickness = 0.0021;
  const rise = 0.0085;
  const segments = 16;
  const sides = 6;
  const positions: number[] = [];
  const smiling: number[] = [];
  const indices: number[] = [];
  for (let along = 0; along <= segments; along += 1) {
    const u = (along / segments) * 2 - 1;
    // Thinner towards the corners, which sit a little further back round the face.
    const taper = Math.sqrt(Math.max(0.08, 1 - u * u * 0.9));
    const back = -u * u * 0.0045;
    for (let round = 0; round < sides; round += 1) {
      const angle = (round / sides) * Math.PI * 2;
      const x = u * halfWidth;
      const y = Math.cos(angle) * thickness * taper;
      const z = back + Math.sin(angle) * thickness * 0.6 * taper;
      positions.push(x, y, z);
      // Corners up, and the middle down by less: the mouth as a whole does not climb the face.
      smiling.push(x * 1.06, y + rise * (u * u - 0.3), z);
    }
  }
  for (let along = 0; along < segments; along += 1) {
    for (let round = 0; round < sides; round += 1) {
      const a = along * sides + round;
      const b = along * sides + ((round + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(smiling, 3)];
  return geometry;
}
