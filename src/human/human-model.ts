import * as THREE from "three";
import { fbm3 } from "../core/math";
import { buildBody, mergeBodies, paintBody, type BodyMesh, type CoatFunction, type MergedBody } from "../creature/body-builder";
import { CreatureSkeleton } from "../creature/creature-skeleton";
import { buildBook } from "./book";
import { clothAttributes, clothMaterial } from "./cloth";
import { eyeball, eyebrow, eyelid, lipGeometry } from "./face";
import { buildHumanAnatomy, HumanRegion, SIDES, type HumanAnatomy, type Side } from "./human-anatomy";
import { lookOf, type Look } from "./look";
import { hat, overclothes } from "./wardrobe";

export type Expression = "neutral" | "cross" | "surprised" | "pleased" | "sleepy";

export interface HumanColours {
  readonly skin: number;
  readonly hair: number;
  readonly top: number;
  readonly trousers: number;
  readonly slippers: number;
  /** False for somebody who does not wear glasses. */
  readonly glasses?: boolean;
  /** How they are built, how they do their hair and what they have on, where it is not what the person in the flat has. */
  readonly look?: Partial<Look>;
}

export const DEFAULT_COLOURS: HumanColours = { skin: 0xd9a385, hair: 0x3b2a26, top: 0xd98f3a, trousers: 0x3c4b63, slippers: 0xb24a3c };

/** How finely the body's skin is drawn, the head's, and the hands': the length of the side of a sample cell, metres. A finger is 16 mm thick. */
const BODY_CELL = 0.0092;
const HEAD_CELL = 0.0042;
const HAND_CELL = 0.0025;
/** A finger lies askew across the cells it is sampled in, and comes out ribbed unless its skin is put back where it belongs. */
const HAND_SMOOTHING = 2;
const HAND_SETTLE = 2;

const smooth = (a: number, b: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How finely somebody is grown, where it is not as finely as the person in the flat: cells in metres. */
export interface Fineness {
  readonly body?: number;
  readonly head?: number;
  /** The hands. */
  readonly cell?: number;
  readonly smoothing?: number;
  readonly settle?: number;
}

/** Somebody grown, and not yet coloured in: there is one of these for each build and set of clothes, however many people have it. */
interface Grown {
  readonly anatomy: HumanAnatomy;
  readonly body: MergedBody;
  /** How much of each vertex belongs to skin, hair and each piece of clothing: what it takes to dress the same body in other colours. */
  readonly regions: Float32Array;
  readonly weights: Float32Array;
  readonly stuffs: Float32Array;
  readonly weave: Float32Array;
  /** How far forward the face is at a point across from the middle of the mouth and up from it, metres. */
  readonly front: (x: number, y: number) => number;
  readonly handVertices: number;
  readonly handSeconds: number;
}

const grown = new Map<string, Grown>();
const hands = new Map<string, BodyMesh>();
const unpainted: CoatFunction = (_sample, out) => {
  out.furScale = 0;
};

function grow(look: Look, options: Fineness): Grown {
  // Colours and patterns are painted on: only what changes the shape makes somebody else of them.
  const { eyes: _eyes, lips: _lips, brow: _brow, glasses: _glasses, cloth: _cloth, pattern: _pattern, accent: _accent, overColour: _over, hatColour: _hat, ...shape } = look;
  const key = JSON.stringify([shape, options]);
  const had = grown.get(key);
  if (had) return had;
  const anatomy = buildHumanAnatomy(look);
  const common = { boneCount: anatomy.boneCount, regionCount: anatomy.regionCount, coat: unpainted };
  const trunk = buildBody({ ...common, parts: anatomy.parts, cell: options.body ?? BODY_CELL, smoothing: 1 });
  const head = buildBody({ ...common, parts: anatomy.headParts, cell: options.head ?? HEAD_CELL, smoothing: 1 });
  // The hands are grown by themselves, more finely still, and come out of the ends of the sleeves. Everybody's are the same.
  const handKey = JSON.stringify([options.cell, options.smoothing, options.settle]);
  let hand = hands.get(handKey);
  const fresh = !hand;
  if (!hand) {
    hand = buildBody({ ...common, parts: anatomy.handParts, cell: options.cell ?? HAND_CELL, smoothing: options.smoothing ?? HAND_SMOOTHING, settle: options.settle ?? HAND_SETTLE });
    hands.set(handKey, hand);
  }
  const body = mergeBodies(trunk, [head, hand]);
  const regions = new Float32Array(trunk.regions.length + head.regions.length + hand.regions.length);
  regions.set(trunk.regions);
  regions.set(head.regions, trunk.regions.length);
  regions.set(hand.regions, trunk.regions.length + head.regions.length);
  // The body is built for eight influences a vertex; four is plenty here, as long as they add up to one.
  const count = body.vertexCount;
  const weights = new Float32Array(count * 4);
  for (let v = 0; v < count; v += 1) {
    let sum = 0;
    for (let n = 0; n < 4; n += 1) sum += body.skinWeight0[v * 4 + n] as number;
    for (let n = 0; n < 4; n += 1) weights[v * 4 + n] = sum > 0 ? (body.skinWeight0[v * 4 + n] as number) / sum : n === 0 ? 1 : 0;
  }
  const made: Grown = {
    anatomy, body, regions, weights,
    ...clothAttributes(body.positions, regions, anatomy.regionCount, anatomy.landmarks),
    front: faceFront(head, anatomy.landmarks.mouth[1]),
    handVertices: hand.vertexCount,
    handSeconds: fresh ? (hand.timings.surface ?? 0) + (hand.timings.skin ?? 0) : 0,
  };
  grown.set(key, made);
  return made;
}

/** The face round the mouth, for lips to be laid on. */
function faceFront(head: BodyMesh, mouth: number): (x: number, y: number) => number {
  const near: number[] = [];
  for (let at = 0; at < head.vertexCount; at += 1) {
    const x = head.positions[at * 3] as number;
    const y = (head.positions[at * 3 + 1] as number) - mouth;
    const z = head.positions[at * 3 + 2] as number;
    if (z > 0.07 && Math.abs(x) < 0.036 && Math.abs(y) < 0.022) near.push(x, y, z);
  }
  return (x, y) => {
    let sum = 0;
    let all = 0;
    for (let at = 0; at < near.length; at += 3) {
      const away = ((near[at] as number) - x) ** 2 + ((near[at + 1] as number) - y) ** 2;
      const weight = Math.exp(-away / 0.0000065);
      sum += weight * (near[at + 2] as number);
      all += weight;
    }
    return all > 1e-9 ? sum / all : 0.1;
  };
}

/** The human you can see: a generated, skinned body, a face that moves, and whatever they have on over their clothes. */
export class HumanModel {
  readonly group = new THREE.Group();
  readonly anatomy: HumanAnatomy;
  readonly skeleton: CreatureSkeleton;
  readonly mesh: THREE.SkinnedMesh;
  readonly body: MergedBody;
  readonly look: Look;
  /** How many of the body's vertices are the hands': the last ones. */
  readonly handVertices: number;
  /** How long the hands took to grow, seconds. */
  readonly handSeconds: number;
  /** What they read: shown in their hands when they have it out. */
  private readonly book: THREE.Mesh;
  private readonly brows: Record<Side, THREE.Mesh>;
  private readonly lids: Record<Side, THREE.Mesh>;
  private readonly eyes: Record<Side, THREE.Mesh>;
  private readonly mouth: THREE.Mesh;
  private readonly lips: THREE.Mesh;
  private readonly lipsRest: number;
  /** Set while they are saying something: the mouth goes. */
  speaking = false;
  private talk = 0;
  /** Everything of them is inside this, whatever they are doing. */
  private readonly reach = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), REACH);
  private expression: Expression = "neutral";
  private blink = 0;
  private blinkTimer = 2.4;
  /** Where the eyes are turned to, and when they next go somewhere else. */
  private glance = 0;
  private glanceTimer = 1;

  /** `options` says how finely they are drawn, if not as finely as usual: strangers are not seen from as near as the person in the flat, and there are more of them. */
  constructor(colours: HumanColours = DEFAULT_COLOURS, options: Fineness = {}) {
    const look = lookOf(colours.glasses === false ? { glasses: "none", ...colours.look } : colours.look);
    this.look = look;
    const made = grow(look, options);
    this.anatomy = made.anatomy;
    this.body = { ...made.body, colors: new Float32Array(made.body.colors.length) };
    this.handVertices = made.handVertices;
    this.handSeconds = made.handSeconds;
    const count = this.body.vertexCount;
    paintBody({ ...this.body, regions: made.regions, fur: new Float32Array(count * 4), furLength: new Float32Array(count) }, this.anatomy.regionCount, complexion(colours, look));

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.body.positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(this.body.normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(this.body.colors, 3));
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(this.body.skinIndex0, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(made.weights, 4));
    geometry.setAttribute("stuffs", new THREE.BufferAttribute(made.stuffs, 4));
    geometry.setAttribute("weave", new THREE.BufferAttribute(made.weave, 2));
    geometry.setIndex(new THREE.BufferAttribute(this.body.indices, 1));

    const skin = new THREE.Color(colours.skin);
    const hair = new THREE.Color(colours.hair);
    this.skeleton = new CreatureSkeleton(this.anatomy);
    this.group.name = "human";
    this.group.add(this.skeleton.root);
    this.mesh = new THREE.SkinnedMesh(geometry, clothMaterial(look, skin));
    this.mesh.name = "human-body";
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.bind(this.skeleton.skeleton, new THREE.Matrix4());
    this.group.add(this.mesh, ...overclothes(look, this.anatomy, this.skeleton, colours.top, colours.trousers));
    // Somebody out of sight is not drawn: them, or anything they have on.
    this.group.traverse((thing) => {
      if (thing instanceof THREE.SkinnedMesh) thing.boundingSphere = this.reach;
    });
    this.book = buildBook();
    this.book.visible = false;
    this.book.userData.noAO = true;
    this.group.add(this.book);

    // ---- face ------------------------------------------------------------------------
    const head = this.skeleton.bone("head");
    const origin = this.skeleton.rest("head");
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a1210, roughness: 0.5 });
    const frames = new THREE.MeshStandardMaterial({ color: look.glasses === "square" ? 0x1a1a1c : 0x2b2420, roughness: 0.35, metalness: 0.3 });
    const attach = <Thing extends THREE.Object3D>(thing: Thing, x: number, y: number, z: number): Thing => {
      thing.position.set(x - origin.x, y - origin.y, z - origin.z);
      thing.castShadow = false;
      head.add(thing);
      return thing;
    };
    const marks = this.anatomy.landmarks;
    const brows = {} as Record<Side, THREE.Mesh>;
    const lids = {} as Record<Side, THREE.Mesh>;
    const eyes = {} as Record<Side, THREE.Mesh>;
    for (const s of SIDES) {
      const sign = s === "L" ? 1 : -1;
      const [ex, ey, ez] = marks.eye[s];
      const socket = attach(new THREE.Group(), ex - sign * 0.0008, ey, ez - 0.0108);
      socket.rotation.y = sign * 0.16;
      const eye = eyeball(look.eyes);
      const lid = eyelid(skin, look.bust > 0 ? 1 : 0.55);
      lid.receiveShadow = true;
      const lower = eyelid(skin, 0.18);
      lower.scale.y = -1;
      lower.rotation.x = 0.44;
      socket.add(eye, lid, lower);
      eyes[s] = eye;
      lids[s] = lid;
      const brow = attach(eyebrow(hair.clone().multiplyScalar(0.85), look.brow), ex * 1.08, ey + BROW_HEIGHT, ez + 0.0015);
      brow.scale.x = sign;
      brows[s] = brow;
      if (look.glasses === "none") continue;
      const lens = new THREE.Group();
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0019, 8, look.glasses === "square" ? 4 : 32), frames);
      if (look.glasses === "square") {
        rim.rotation.z = Math.PI / 4;
        lens.scale.set(1.2, 0.98, 1);
      }
      lens.add(rim);
      attach(lens, ex, ey - 0.002, ez + 0.0195);
      lens.rotation.y = sign * 0.2;
      const arm = attach(new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.115, 6), frames), sign * 0.0785, ey + 0.002, ez - 0.043);
      arm.rotation.x = Math.PI / 2;
      arm.rotation.z = sign * 0.36;
    }
    if (look.glasses !== "none") {
      const bridge = attach(new THREE.Mesh(new THREE.TorusGeometry(0.0125, 0.0016, 6, 12, Math.PI), frames), 0, marks.eye.L[1] - 0.002, marks.eye.L[2] + 0.0235);
      bridge.scale.y = 0.55;
    }
    if (look.hat) attach(hat(look.hat, look.hatColour, look.accent), 0, 1.638, -0.014);
    this.brows = brows;
    this.lids = lids;
    this.eyes = eyes;
    // The mouth: lips that turn up at the corners or down at them, and behind them the dark of it open.
    this.mouth = attach(new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 10), dark), 0, marks.mouth[1], made.front(0, 0) - 0.003);
    this.mouth.scale.set(0.01, 0.01, 0.5);
    const lipColour = skin.clone().lerp(new THREE.Color(look.lips), 0.55);
    this.lips = attach(new THREE.Mesh(lipGeometry(lipColour, made.front), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide })), 0, marks.mouth[1], 0);
    this.lips.position.z = -origin.z;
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
    this.reach.center.copy(this.skeleton.bone("pelvis").position);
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
      const tilt = -sign * face.browTilt;
      brow.rotation.z += (tilt - brow.rotation.z) * rate;
      const height = this.browRest(s) + face.browRaise;
      brow.position.y += (height - brow.position.y) * rate;
      const closed = Math.max(this.blink, face.lids);
      const lid = this.lids[s];
      const angle = -0.72 + closed * 1.2;
      lid.rotation.x += (angle - lid.rotation.x) * (1 - Math.exp(-40 * dt));
    }
    // Eyes are never still: they go from one thing to another, both together.
    this.glanceTimer -= dt;
    if (this.glanceTimer <= 0) {
      this.glanceTimer = 0.6 + Math.random() * 2.4;
      this.glance = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 0.5;
    }
    for (const s of SIDES) {
      const eye = this.eyes[s];
      const inward = (s === "L" ? -1 : 1) * 0.13;
      eye.rotation.y += (this.glance + inward - eye.rotation.y) * (1 - Math.exp(-30 * dt));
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
    return this.anatomy.landmarks.eye[side][1] + BROW_HEIGHT - this.skeleton.rest("head").y;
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
/** From their hips to the furthest they can get a hand or a foot, metres. */
const REACH = 1.45;
/** How far above the middle of the eye the brow is, metres. */
const BROW_HEIGHT = 0.0265;

/** The colour of every bit of somebody: cloth where there is cloth, and a face with some blood in it. */
function complexion(colours: HumanColours, look: Look): CoatFunction {
  const skin = new THREE.Color(colours.skin);
  const palette: Record<number, THREE.Color> = {
    [HumanRegion.HAIR]: new THREE.Color(colours.hair),
    [HumanRegion.TOP]: new THREE.Color(colours.top),
    [HumanRegion.SLEEVE]: new THREE.Color(colours.top),
    [HumanRegion.TROUSERS]: look.legs === "skirt" ? skin.clone().lerp(new THREE.Color(0x3a2a2a), 0.35) : new THREE.Color(colours.trousers),
    [HumanRegion.SLIPPERS]: new THREE.Color(colours.slippers),
  };
  const sole = new THREE.Color(look.shoes === "trainers" ? 0xf0ede6 : 0x1a1614);
  const { HAIR, TOP, SLEEVE, TROUSERS, SLIPPERS } = HumanRegion;
  // Clothes lie over skin, hair over everything: where layers meet, the outer one wins.
  const layers = [[HAIR], [TOP, SLEEVE], [TROUSERS], [SLIPPERS]] as const;
  return (sample, out) => {
    let left = 1;
    let r = 0;
    let g = 0;
    let b = 0;
    const { x, y, z } = sample;
    for (const layer of layers) {
      let share = 0;
      for (const region of layer) share += sample.regions[region] as number;
      const cover = smooth(0.34, 0.5, share) * left;
      if (cover <= 0) continue;
      let colour = palette[layer[0]] as THREE.Color;
      if (layer[0] === SLIPPERS && look.shoes !== "slippers" && y < 0.0225) colour = sole;
      r += colour.r * cover;
      g += colour.g * cover;
      b += colour.b * cover;
      left -= cover;
    }
    let sr = skin.r;
    let sg = skin.g;
    let sb = skin.b;
    if (y > 1.46) {
      // Redder on the cheeks, the end of the nose and the ears; darker round the eyes, and under the jaw.
      const ax = Math.abs(x);
      const cheek = Math.exp(-(((ax - 0.046) / 0.02) ** 2) - ((y - 1.552) / 0.018) ** 2) * smooth(0.05, 0.08, z);
      const tip = Math.exp(-((x / 0.014) ** 2) - ((y - 1.555) / 0.014) ** 2) * smooth(0.11, 0.122, z);
      const flush = 0.75 * cheek + 0.55 * tip + 0.5 * smooth(0.09, 0.098, ax);
      sr *= 1 + 0.06 * flush;
      sg *= 1 - 0.2 * flush;
      sb *= 1 - 0.2 * flush;
      const round = Math.exp(-(((ax - 0.035) / 0.024) ** 2) - ((y - 1.584) / 0.016) ** 2) * smooth(0.06, 0.09, z);
      const deep = 1 - (0.1 + 0.12 * look.age) * round;
      sr *= deep;
      sg *= deep * (1 - 0.04 * round);
      sb *= deep;
      if (look.beard === "stubble") {
        const shadow = smooth(1.545, 1.52, y + ax * -0.25) * smooth(0.0, 0.04, z) * 0.34;
        const hairs = palette[HAIR] as THREE.Color;
        sr += (hairs.r * 0.45 - sr) * shadow;
        sg += (hairs.g * 0.45 - sg) * shadow;
        sb += (hairs.b * 0.6 - sb) * shadow;
      }
      // Lines: across the forehead, and from the nose to the corners of the mouth.
      if (look.age > 0.4) {
        const lines = smooth(0.4, 0.9, Math.sin(y * 640 + fbm3(x * 30, y * 10, 1, 2, 2) * 5)) * smooth(1.61, 1.62, y) * smooth(1.665, 1.65, y) * smooth(0.05, 0.08, z);
        const fold = Math.exp(-(((ax - 0.021 - (1.55 - y) * 0.45) / 0.0035) ** 2)) * smooth(1.512, 1.522, y) * smooth(1.556, 1.546, y) * smooth(0.08, 0.09, z);
        const crease = 1 - look.age * (0.16 * lines + 0.2 * fold);
        sr *= crease;
        sg *= crease * 0.99;
        sb *= crease * 0.98;
      }
    }
    // Knuckles and fingertips have more colour in them too, and nobody is quite even.
    const uneven = 0.965 + 0.07 * fbm3(x * 45, y * 45, z * 45, 2, 6);
    out.r = r + sr * uneven * left;
    out.g = g + sg * uneven * left;
    out.b = b + sb * uneven * left;
    out.furScale = 0;
  };
}

/** How far the mouth opens on the loudest syllable, as a share of wide open, and how wide: most of the way to the corners of the lips. */
const TALK_OPEN = 0.6;
const TALK_WIDE = 1.15;
