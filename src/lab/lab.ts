import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DEFAULT_BUILD, LEG_IDS } from "../cat/anatomy";
import { Cat } from "../cat/cat";
import { CatModel } from "../cat/cat-model";
import { CatController, createCommand } from "../cat/controller";
import { BoxEnvironment } from "../cat/environment";
import { CatHang } from "../cat/hang";
import { CatJump, createJumpTarget } from "../cat/jump";
import { CatRig } from "../cat/rig";
import { clamp01, dampAngle } from "../core/math";
import { installCreatureShader } from "../creature/fur";
import { Script } from "../game/script";
import type { HandShapeName } from "../human/hand";
import type { Side } from "../human/human-anatomy";
import { HumanBody, ROOM_HEIGHTS, type Gesture, type Handhold } from "../human/human-body";
import { HumanModel, type Expression } from "../human/human-model";
import { Lift, type Liftable } from "../human/lift";

/**
 * Creature lab: the generated cat on a contact sheet, without the game
 * around it. Used to judge (and regression-capture) anatomy, coat, rig and
 * motion.
 *
 *   lab.html?views=side,quarter,face&coat=ginger&chonk=0.8&mat=clay
 *   lab.html?views=face&jaw=1                                                      mouth open; 0 is shut
 *   lab.html?scene=walk&speed=0&views=top&breath=1                                 lungs full; -0.35 is breathed out
 *   lab.html?scene=walk&speed=0&views=face&light=1&hunting=0                       its pupils by the light, 0 night .. 1 full sun, and by what it is after
 *   lab.html?views=side,rearQuarter&mat=clay&weights=femur.L,m:bicepsFemoris.L    how much of the skin those bones own
 *   lab.html?scene=walk&speed=1.7&t=2&strip=8&interval=0.05&views=side
 *   lab.html?scene=walk&speed=1.9&chase=-45&t=2&strip=8&interval=0.04&views=top&spin=1   the stick held 45 degrees to the right of a camera that swings round after the cat, as the game's does (W and D together)
 *   lab.html?scene=steps&speed=0.7&t=1.6&strip=6
 *   lab.html?scene=idle&t=12&strip=8&interval=0.8                                  the cat left to itself
 *   lab.html?scene=idle&posture=sit&do=wash&doAt=1.5&t=1.5&strip=12&interval=0.4   one thing it does then: yawn, wash or stretch
 *   lab.html?scene=play&drive=idle:0.5,jump:1.4&t=0.6&strip=8&interval=0.1&views=rump   the cat as the game runs it, played by a script (game/script.ts)
 *   lab.html?scene=play&box=-0.5,0,0.6,0.5,0.4,1.4&drive=idle:0.4,jump:1,idle:1    with something to jump onto: min x,y,z then max x,y,z, as often as wanted
 *   lab.html?scene=play&drive=idle:0.5,jump:3&t=2&strip=8&interval=0.035&views=rump&mat=clay&loose=0   the same with the flesh frozen to the bones
 *   lab.html?scene=play&prey=0,0.005,0.95&drive=idle:0.5,jump:1.6,idle:2&t=2&strip=10&interval=0.07    something on the floor to spring on: x,y,z
 *
 *   lab.html?scene=human&views=hquarter&speed=1.15&t=1&strip=8&interval=0.1
 *   lab.html?scene=human&views=hfront,hside,hface&gesture=hips&expr=cross
 *   lab.html?scene=human&views=hface&expr=pleased&talk=1&t=0.3&strip=8&interval=0.06   saying something
 *   lab.html?scene=human&gesture=warn&views=handFront,handSide,handBack,handTop&hand=R   one of their hands, wherever it has got to
 *   lab.html?scene=human&shape=fist&views=handFront,handInside&mat=clay                  a hand in one of the shapes it has a name for
 *   lab.html?scene=human&speed=0&views=hquarter&box=-0.3,0,0.32,0.3,0.4,0.9&gesture=reach&reach=0,0.447,0.5&grasp=around&girth=0.041&depth=0.047&thing=1&take=0.9&put=2&t=0.3&strip=8&interval=0.3
 *       stood still in front of a box, going for a thing of that size on top of it, taking it `around`, `over` or in `both` hands, and putting it back
 *
 *   lab.html?scene=held&views=hside&on=0.9&catYaw=90&takeAt=0.3&showAt=2&showFor=1.5&turnAt=3.6&turnTo=150&downAt=5.4&t=0.2&strip=12&interval=0.68
 *       the two of them: the cat stood on a box `on` high in front of the person, turned `catYaw` degrees from the way they
 *       face (`catSit=1` to have it sat there); picked up, held up to be spoken to, turned away with and put down on the
 *       floor. `walkAt` and `walkFor` walk them off with it at `speed`, `struggleAt` is when it starts to fight (`struggle`
 *       is how hard), `biteAt` when it bites and `dropAt` when the hands just open.
 *
 * `strip=N` renders N successive moments instead of N views.
 */

declare global {
  interface Window {
    __ready?: boolean;
    __info?: unknown;
    __cat?: Cat;
    /** Moves time on by this many seconds and draws one view again: for filming, a frame at a time. */
    __film?: (seconds: number, drive?: string) => void;
  }
}

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => {
  const raw = params.get(name);
  return raw === null || raw === "" || Number.isNaN(Number(raw)) ? fallback : Number(raw);
};
const sceneName = params.get("scene") ?? "model";
const viewNames = (params.get("views") ?? (sceneName === "model" ? "side,quarter,front,top" : "side")).split(",");
const material = params.get("mat") ?? "fur";
const strip = Math.max(0, Math.floor(number("strip", 0)));

const canvas = document.querySelector<HTMLCanvasElement>("#lab")!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2d33);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.55;
const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -0.8;
key.shadow.camera.right = 0.8;
key.shadow.camera.top = 0.8;
key.shadow.camera.bottom = -0.8;
key.shadow.camera.near = 0.1;
key.shadow.camera.far = 6;
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.004;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0x9db8ff, 1.0);
rim.position.set(1.2, 0.8, -1.4);
scene.add(rim);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40),
  new THREE.MeshStandardMaterial({ color: 0x51555e, roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
if (params.get("grid") !== "0") {
  const grid = new THREE.GridHelper(40, 400, 0x8a8f9a, 0x676c76);
  grid.position.y = 0.0005;
  scene.add(grid);
}

// ---- world ---------------------------------------------------------------------
const environment = new BoxEnvironment();
const addBox = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number): void => {
  environment.addBox(minX, minY, minZ, maxX, maxY, maxZ);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(maxX - minX, maxY - minY, maxZ - minZ),
    new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.8 }),
  );
  mesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
};
if (sceneName === "steps") {
  addBox(-0.5, 0, 0.55, 0.5, 0.07, 0.95);
  addBox(-0.5, 0, 0.95, 0.5, 0.14, 1.6);
  addBox(-0.5, 0, 1.6, 0.5, 0.07, 1.9);
}
// lab.html?scene=jump&h=0.75&d=0.5&depth=0.8      up onto a box `d` ahead
// lab.html?scene=jump&h=0.75&on=1                 down off it
// lab.html?scene=jump&h=0.3&depth=0.12&wall=1     over a low wall
const jumpHeight = number("h", 0.45);
const jumpDistance = number("d", 0.55);
const jumpDepth = number("depth", 0.8);
const jumpFromTop = params.get("on") === "1";
if (sceneName === "jump") {
  if (jumpFromTop) addBox(-0.5, 0, -1.2, 0.5, jumpHeight, 0.3);
  else if (jumpHeight > 0) addBox(-0.5, params.get("slab") === "1" ? jumpHeight - 0.04 : 0, jumpDistance, 0.5, jumpHeight, jumpDistance + jumpDepth);
  const second = number("h2", 0);
  if (second > 0) addBox(-0.5, 0, number("d2", 1.6), 0.5, second, number("d2", 1.6) + number("depth2", 0.8));
}

for (const box of params.getAll("box")) {
  const [minX, minY, minZ, maxX, maxY, maxZ] = box.split(",").map(Number);
  if ([minX, minY, minZ, maxX, maxY, maxZ].every((value) => Number.isFinite(value))) addBox(minX!, minY!, minZ!, maxX!, maxY!, maxZ!);
}

// ---- human ---------------------------------------------------------------------
const humanModel =
  sceneName === "human" || sceneName === "held"
    ? new HumanModel(undefined, { cell: params.has("handcell") ? number("handcell", 0.0025) : undefined, smoothing: params.has("handsmooth") ? number("handsmooth", 2) : undefined, settle: params.has("handsettle") ? number("handsettle", 2) : undefined })
    : null;
const human = humanModel ? new HumanBody(humanModel) : null;
if (humanModel && human) {
  scene.add(humanModel.group);
  humanModel.setExpression((params.get("expr") ?? "neutral") as Expression);
  humanModel.speaking = params.get("talk") === "1";
  human.gesture = (params.get("gesture") ?? "swing") as Gesture;
  if (params.has("shape")) human.shape = params.get("shape") as HandShapeName;
  human.crouch = number("crouch", 0);
  human.stumble = number("stumble", 0);
  if (params.get("sit") === "1") {
    human.seat = { position: new THREE.Vector3(0, 0.46, 0), yaw: 0 };
    addBox(-0.25, 0, -0.3, 0.25, 0.44, 0.2);
  }
  if (params.has("reach")) human.reach.copy(new THREE.Vector3(...((params.get("reach") ?? "0,1,0.5").split(",").map(Number) as [number, number, number])));
  if (params.has("grasp")) {
    const girth = number("girth", 0.041);
    human.grasp = { grasp: params.get("grasp") as Handhold["grasp"], girth, depth: number("depth", 0.047), bulk: number("bulk", girth) };
  }
  if (params.has("lookat")) human.lookAt = new THREE.Vector3(...((params.get("lookat") ?? "0,1,2").split(",").map(Number) as [number, number, number]));
}

// Something for them to take hold of: where `reach` is until `take` seconds have gone by, in their hands from then
// until `put`, and back where it was after that.
const thing = (() => {
  const grasp = human?.grasp;
  if (!human || !grasp || params.get("thing") !== "1") return null;
  const geometry =
    grasp.grasp === "around"
      ? new THREE.CylinderGeometry(grasp.girth, grasp.girth, grasp.depth * 2, 24)
      : grasp.grasp === "over"
        ? new THREE.BoxGeometry(grasp.girth * 2, grasp.depth * 2, number("long", 0.16))
        : new THREE.BoxGeometry(grasp.girth * 2, grasp.depth * 2, grasp.bulk * 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x3f7f8f, roughness: 0.6 }));
  mesh.castShadow = true;
  mesh.position.copy(human.reach);
  scene.add(mesh);
  return mesh;
})();
const takeAt = number("take", Infinity);
const putAt = number("put", Infinity);
const putFor = number("putFor", 0.8);

// ---- cat -----------------------------------------------------------------------
const model = new CatModel({
  build: { chonk: number("chonk", DEFAULT_BUILD.chonk), fluff: number("fluff", DEFAULT_BUILD.fluff) },
  coat: params.get("coat") ?? "tabby",
  cell: number("cell", 0.003),
  shells: material === "fur" ? number("shells", 24) : 0,
  relax: params.has("relax") ? number("relax", 0.025) : undefined,
});
if (!human || sceneName === "held") scene.add(model.group);

if (material === "clay") {
  const clay = new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.75 });
  installCreatureShader(clay, model.fur.uniforms, "skin");
  model.skinMesh.material = clay;
  // The gum on the teeth is skin as well.
  model.teeth.setGumMaterial(new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.75 }));
  const wanted = (params.get("weights") ?? "").split(",").filter((name) => name !== "");
  if (wanted.length > 0) {
    // Paint each vertex by how much of it the named bones own: cold for none, hot for all.
    const owned = new Set<number>();
    for (const [name, index] of model.anatomy.boneIndex) if (wanted.some((prefix) => name.startsWith(prefix))) owned.add(index);
    const body = model.body;
    const colours = new Float32Array(body.vertexCount * 3);
    const heat = new THREE.Color();
    for (let v = 0; v < body.vertexCount; v += 1) {
      let share = 0;
      for (let n = 0; n < 4; n += 1) {
        if (owned.has(body.skinIndex0[v * 4 + n] as number)) share += body.skinWeight0[v * 4 + n] as number;
        if (owned.has(body.skinIndex1[v * 4 + n] as number)) share += body.skinWeight1[v * 4 + n] as number;
      }
      heat.setHSL(0.66 * (1 - share), 0.85, 0.2 + 0.35 * share);
      colours[v * 3] = heat.r;
      colours[v * 3 + 1] = heat.g;
      colours[v * 3 + 2] = heat.b;
    }
    model.skinMesh.geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    clay.vertexColors = true;
    clay.color.set(0xffffff);
  }
}
if (params.get("wire") === "1") {
  const wire = new THREE.MeshBasicMaterial({ color: 0x101010, wireframe: true, transparent: true, opacity: 0.3 });
  installCreatureShader(wire, model.fur.uniforms, "skin");
  const lines = new THREE.SkinnedMesh(model.skinMesh.geometry, wire);
  lines.bind(model.skeleton.skeleton, new THREE.Matrix4());
  lines.frustumCulled = false;
  model.group.add(lines);
}
if (params.get("bones") === "1") {
  const helper = new THREE.SkeletonHelper(model.skeleton.root);
  (helper.material as THREE.LineBasicMaterial).depthTest = false;
  helper.renderOrder = 10;
  scene.add(helper);
}

const cat = sceneName === "model" || (human && sceneName !== "held") ? null : new Cat(environment, { model });
// The skin is grown with the mouth ajar, which is not how a cat holds it. So
// the bare model is shown as the rig holds it at rest: mouth shut, or as far
// open as `jaw` says.
if (sceneName === "model") {
  const rig = new CatRig(model.skeleton);
  rig.pose.jaw = clamp01(number("jaw", 0)) * 0.5;
  rig.pose.breath = number("breath", 0);
  rig.solve();
}
window.__cat = cat ?? undefined;
// How loose the flesh is on the bones: 0 freezes it to them, to see what it adds.
if (cat && params.has("loose")) cat.flesh.looseness = number("loose", 1);
const jump = cat ? new CatJump(cat) : null;
// The cat as the game runs it, left to itself or made to do one of the things it does then.
const controller = cat && (sceneName === "idle" || sceneName === "play") ? new CatController(cat) : null;
const script = controller && params.has("drive") ? new Script(params.get("drive") ?? "") : null;
// Something for it to hunt: a speck that sits where it is put.
if (controller && params.has("prey")) {
  const [x, y, z] = (params.get("prey") ?? "").split(",").map(Number);
  if (x !== undefined && y !== undefined && z !== undefined && [x, y, z].every((value) => Number.isFinite(value))) {
    const prey = new THREE.Vector3(x, y, z);
    controller.prey = prey;
    const speck = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 8), new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.4 }));
    speck.position.copy(prey);
    scene.add(speck);
    // Caught, it is gone.
    controller.senses.onPounce = (paws) => {
      const caught = Math.hypot(paws.x - prey.x, paws.z - prey.z) < 0.12;
      if (caught) {
        speck.visible = false;
        controller.prey = null;
      }
      return caught;
    };
  }
}
const command = createCommand();
const wantedPosture = params.get("posture");
const wantedAct = params.get("do");
let actDone = false;
const jumpTarget = createJumpTarget();
let jumped = false;
if (cat && sceneName === "jump" && jumpFromTop) cat.place(new THREE.Vector3(0, jumpHeight, 0), 0);
const footMarkers: THREE.Mesh[] = [];
if (cat && params.get("feet") === "1") {
  for (let index = 0; index < 4; index += 1) {
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff3366, depthTest: false }));
    marker.renderOrder = 11;
    footMarkers.push(marker);
    scene.add(marker);
  }
}

// ---- the cat in the person's hands ------------------------------------------------
const hang = cat && human && sceneName === "held" ? new CatHang(cat) : null;
const heldTop = number("on", 0.9);
const heldEdge = number("edge", 0.3);
const lift = (() => {
  if (!cat || !human || !hang) return null;
  if (heldTop > 0) addBox(-0.7, 0, heldEdge, 0.7, heldTop, heldEdge + 0.9);
  cat.place(new THREE.Vector3(number("catX", 0), heldTop, number("catZ", heldEdge + 0.3)), THREE.MathUtils.degToRad(number("catYaw", 0)));
  // The door the person knows the cat through, as the game has it: see `Liftable`.
  const door: Liftable = {
    catRibs: (out, turned) => cat.ribs(out, turned),
    takeCat: (at, turned) => {
      hang.take(at, turned);
      return true;
    },
    carryCat: (at, turned) => {
      hang.holder.x = human.position.x;
      hang.holder.z = human.position.z;
      hang.holder.radius = 0.2;
      hang.carry(at, turned);
    },
    dropCat: () => hang.letGo(),
    get catHeld() {
      return hang.held;
    },
    get catStanding() {
      return hang.standing;
    },
    get catStruggle() {
      return hang.struggle;
    },
  };
  return new Lift(human, door);
})();
const held = { begun: false, lowered: false, bitten: false, dropped: false, log: [] as string[] };
const heldFloor = new THREE.Vector3();
const heldEyes = new THREE.Vector3();
const heldGround = { y: 0, normal: new THREE.Vector3(0, 1, 0) };

const speed = number("speed", 0.7);
const turn = number("turn", 0);
const heading = number("heading", 0);
/** The way the stick is held from straight ahead, degrees, and the way a camera that swings round after the cat has got to: see `FollowCamera`. */
const chase = params.has("chase") ? THREE.MathUtils.degToRad(number("chase", 0)) : null;
let lens = heading;
const STEP = 1 / 60;
let clock = 0;

/** Scripted input for the motion scenes. */
function drive(time: number): void {
  if (!cat) return;
  const locomotion = cat.locomotion;
  locomotion.crouch = number("crouch", 0);
  const poseAt = number("poseAt", 0.3);
  locomotion.sit = time >= poseAt ? Math.min(1, locomotion.sit + STEP * 3) * number("sit", 0) : 0;
  locomotion.lie = time >= poseAt ? Math.min(1, locomotion.lie + STEP * 3) * number("lie", 0) : 0;
  locomotion.rearUp = time >= poseAt ? number("rear", 0) : 0;
  if (params.has("bow")) locomotion.bow = clamp01((time - poseAt) / 1.1) * number("bow", 0);
  cat.mood.alert = number("alert", 0.5);
  cat.mood.annoyed = number("annoyed", 0);
  cat.mood.smug = number("smug", 0);
  cat.mood.hunting = number("hunting", 0);
  cat.mouthOpen = number("jaw", 0);
  if (params.has("breath")) cat.breathOverride = number("breath", 0);
  if (params.has("puff")) cat.exertion = number("puff", 0);
  cat.light = number("light", 0.42);
  const stopAt = number("stop", Infinity);
  const startAt = number("start", 0.2);
  if (chase !== null) {
    const pace = locomotion.velocity.length();
    if (pace > 0.4) lens = dampAngle(lens, locomotion.yaw, 0.5 + Math.min(1.3, pace * 0.45), STEP);
  }
  const yaw = chase !== null ? lens + chase : heading + turn * Math.max(0, time - startAt);
  const moving = time >= startAt && time < stopAt;
  locomotion.desiredVelocity.set(Math.sin(yaw) * (moving ? speed : 0), 0, Math.cos(yaw) * (moving ? speed : 0));
  if (sceneName === "jump" && jump) {
    if (params.get("run") !== "1") locomotion.desiredVelocity.set(0, 0, 0);
    if (!jumped && time >= number("jumpAt", 0.5)) {
      jumped = true;
      const found = jump.plan(heading + number("aim", 0), number("power", 0), jumpTarget);
      (window.__info as Record<string, unknown> | undefined) ?? (window.__info = {});
      (window.__info as Record<string, unknown>).target = found
        ? { kind: jumpTarget.kind, point: jumpTarget.point.toArray().map((value) => Number(value.toFixed(3))), yaw: Number(jumpTarget.yaw.toFixed(2)), boost: jumpTarget.boost }
        : null;
      if (found) jump.begin(jumpTarget, number("power", 0));
    }
    if (jump.airborne && params.get("run") === "1") jump.exitSpeed = speed;
  }
}

const bookAt = new THREE.Vector3();
const bookTurn = new THREE.Quaternion();

/** The person picking the cat up, as whoever is in charge of them would have it done: see the lifting in human.ts. */
function simulateHeld(seconds: number): void {
  if (!human || !humanModel || !cat || !hang || !lift) return;
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const was = lift.phase;
    if (!held.begun && clock >= number("takeAt", 0.3)) {
      held.begun = true;
      lift.begin();
    }
    if (!hang.active) cat.locomotion.sit = params.get("catSit") === "1" && !held.begun ? Math.min(1, cat.locomotion.sit + STEP * 3) : Math.max(0, cat.locomotion.sit - STEP * 4);
    else cat.locomotion.sit = Math.max(0, cat.locomotion.sit - STEP * 4);
    lift.shown = lift.phase === "have" && clock >= number("showAt", Infinity) && clock < number("showAt", Infinity) + number("showFor", 1.5);
    // Round with it, in against their chest for as long as that takes, and off.
    lift.close = false;
    if (clock >= number("turnAt", Infinity)) {
      const to = THREE.MathUtils.degToRad(number("turnTo", 150));
      lift.close = lift.phase === "have" && Math.abs(to - human.yaw) > 1e-4;
      human.yaw += Math.sign(to - human.yaw) * Math.min(Math.abs(to - human.yaw), 2.2 * STEP);
    }
    human.speed = clock >= number("walkAt", Infinity) && clock < number("walkAt", Infinity) + number("walkFor", 1.5) ? speed : 0;
    human.position.x += Math.sin(human.yaw) * human.speed * STEP;
    human.position.z += Math.cos(human.yaw) * human.speed * STEP;
    if (!held.lowered && lift.phase === "have" && clock >= number("downAt", Infinity)) {
      held.lowered = true;
      const ahead = number("downAhead", 0.5);
      heldFloor.set(human.position.x + Math.sin(human.yaw) * ahead, 0, human.position.z + Math.cos(human.yaw) * ahead);
      if (environment.sampleGround(heldFloor.x, heldFloor.z, 1.4, -1, heldGround)) heldFloor.y = heldGround.y;
      lift.setDown(heldFloor);
    }
    if (hang.held) hang.struggle = clock >= number("struggleAt", Infinity) ? number("struggle", 1) : 0;
    // It has them to look at, as it does in the game: `catLooks=0` leaves its head alone.
    hang.look = params.get("catLooks") === "0" ? null : human.eyes(heldEyes);
    if (!held.bitten && hang.held && clock >= number("biteAt", Infinity)) {
      held.bitten = true;
      hang.bite(number("biteSide", 1) < 0 ? -1 : 1);
    }
    if (!held.dropped && clock >= number("dropAt", Infinity)) {
      held.dropped = true;
      lift.release();
    }
    // What is in front of them, while a hand is going out or down: the box, as long as they are facing it.
    const facingBox = Math.abs(human.yaw) < 0.6 && (human.gesture === "reach" || human.gesture === "place");
    for (let at = 0; at < ROOM_HEIGHTS.length; at += 1) human.room[at] = facingBox && heldTop > 0 && (ROOM_HEIGHTS[at] as number) < heldTop ? heldEdge : Infinity;
    // The person first, and the cat where their hands have got to: it is theirs to move while they have it.
    lift.update(STEP);
    human.lookAt = lift.active ? cat.rig.pose.headPosition : null;
    human.update(STEP);
    lift.follow();
    humanModel.update(STEP);
    // Let go of with nothing under it, it falls: away from whoever had it.
    if (hang.falling && jump) {
      hang.end();
      cat.centre(heldFloor);
      jump.drop(Math.atan2(heldFloor.x - human.position.x, heldFloor.z - human.position.z));
      held.log.push(`${clock.toFixed(2)} falls`);
    }
    cat.update(STEP, () => (jump?.active ? jump.update(STEP) : hang.update(STEP)));
    if (lift.phase !== was) held.log.push(`${clock.toFixed(2)} ${lift.phase}`);
    clock += STEP;
  }
}

function simulate(seconds: number): void {
  if (lift) {
    simulateHeld(seconds);
    return;
  }
  if (human && humanModel) {
    const steps = Math.round(seconds / STEP);
    for (let index = 0; index < steps; index += 1) {
      human.speed = clock >= number("start", 0) && clock < number("stop", Infinity) ? speed : 0;
      human.yaw += turn * STEP;
      human.position.x += Math.sin(human.yaw) * human.speed * STEP;
      human.position.z += Math.cos(human.yaw) * human.speed * STEP;
      if (thing) {
        // As whoever is in charge of them would have it: see the tidying in human.ts.
        const home = clock >= putAt + putFor;
        human.gesture = clock < takeAt || home ? (clock < takeAt ? "reach" : "swing") : clock < putAt ? "hold" : "place";
        human.update(STEP);
        if (clock >= takeAt && !home) human.held(thing.position, thing.quaternion);
        else {
          thing.position.copy(human.reach);
          thing.quaternion.setFromAxisAngle(UP, human.grasp?.grasp === "over" ? Math.PI / 2 : 0);
        }
      } else human.update(STEP);
      humanModel.showBook(human.book(bookAt, bookTurn), bookAt, bookTurn);
      humanModel.update(STEP);
      clock += STEP;
    }
    return;
  }
  if (!cat) return;
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    if (controller) {
      // Sitting is one press of the button and lying down two.
      const presses = wantedPosture === "lie" ? 2 : wantedPosture === "sit" ? 1 : 0;
      const press = Math.round(clock / STEP);
      command.sit = (press === 6 && presses >= 1) || (press === 30 && presses >= 2);
      if (params.has("breath")) cat.breathOverride = number("breath", 0);
      if (params.has("puff")) cat.exertion = number("puff", 0);
      if (!actDone && (wantedAct === "yawn" || wantedAct === "wash" || wantedAct === "stretch") && clock >= number("doAt", 1.5)) {
        actDone = true;
        controller.leisure.begin(wantedAct);
      }
      const locomotion = cat.locomotion;
      controller.update(STEP, script ? script.advance(STEP, { x: locomotion.chest.x, z: locomotion.chest.z, yaw: locomotion.yaw }) : command);
    } else {
      drive(clock);
      cat.update(STEP, () => jump?.update(STEP));
    }
    clock += STEP;
  }
}

// ---- views ---------------------------------------------------------------------
interface View {
  readonly camera: THREE.Camera;
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  /** Set on a view that is of one of the human's hands, and goes where it goes. */
  readonly ofHand?: boolean;
}

function ortho(position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3, halfWidth: number): View {
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfWidth, -halfWidth, 0.01, 10);
  camera.up.copy(up);
  camera.userData.halfWidth = halfWidth;
  return { camera, position, target };
}

function perspective(position: THREE.Vector3, target: THREE.Vector3, fov = 28, ofHand = false): View {
  return { camera: new THREE.PerspectiveCamera(fov, 1, 0.01, 30), position, target, ofHand };
}

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const VIEWS: Record<string, View> = {
  side: ortho(v3(-2, 0.185, -0.06), v3(0, 0.185, -0.06), UP, number("zoom", 0.42)),
  front: ortho(v3(0, 0.2, 2), v3(0, 0.2, 0), UP, 0.24),
  rear: ortho(v3(0, 0.2, -2), v3(0, 0.2, 0), UP, 0.24),
  top: ortho(v3(0, 2, -0.06), v3(0, 0, -0.06), v3(1, 0, 0), number("zoom", 0.42)),
  quarter: perspective(v3(-0.62, 0.42, 0.78), v3(0, 0.17, 0.0)),
  rearQuarter: perspective(v3(-0.7, 0.4, -0.75), v3(0, 0.16, -0.08)),
  hero: perspective(v3(-0.55, 0.3, 0.8), v3(0, 0.19, 0.04), 24),
  low: perspective(v3(-0.75, 0.1, 0.5), v3(0, 0.17, 0.0), 24),
  face: perspective(v3(-0.1, 0.3, 0.62), v3(0, 0.275, 0.25), 14),
  faceSide: ortho(v3(-2, 0.28, 0.24), v3(0, 0.28, 0.24), UP, 0.085),
  faceFront: ortho(v3(0, 0.28, 2), v3(0, 0.28, 0), UP, 0.085),
  paw: perspective(v3(-0.16, 0.1, 0.3), v3(0.02, 0.02, 0.11), 16),
  rump: perspective(v3(-0.3, 0.3, -0.62), v3(0, 0.17, -0.1), 20),
  hside: ortho(v3(-4, 0.9, 0), v3(0, 0.9, 0), UP, number("zoom", 1.05)),
  hfront: ortho(v3(0, 0.9, 4), v3(0, 0.9, 0), UP, number("zoom", 1.05)),
  hquarter: perspective(v3(-2.2, 1.5, 2.6), v3(0, 0.88, 0), 30),
  hface: perspective(v3(-0.25, 1.62, 0.9), v3(0, 1.58, 0), 22),
  // A hand, from in front of the person, from their right, from behind them, from above and from below.
  handFront: perspective(v3(0.08, 0.06, 0.8), v3(0, 0, 0), number("handfov", 20), true),
  handSide: perspective(v3(-0.8, 0.06, 0.08), v3(0, 0, 0), number("handfov", 20), true),
  handInside: perspective(v3(0.8, 0.06, 0.08), v3(0, 0, 0), number("handfov", 20), true),
  handBack: perspective(v3(-0.08, 0.06, -0.8), v3(0, 0, 0), number("handfov", 20), true),
  handTop: perspective(v3(0.03, 0.8, 0.08), v3(0, 0, 0), number("handfov", 20), true),
  handUnder: perspective(v3(0.03, -0.8, 0.08), v3(0, 0, 0), number("handfov", 20), true),
};

// lab.html?views=custom&cam=-0.5,0.2,0.1&look=0,0.12,-0.05&fov=12
const vectorParam = (name: string, fallback: THREE.Vector3): THREE.Vector3 => {
  const parts = (params.get(name) ?? "").split(",").map(Number);
  return parts.length === 3 && parts.every((value) => Number.isFinite(value)) ? v3(parts[0]!, parts[1]!, parts[2]!) : fallback;
};
VIEWS.custom = perspective(vectorParam("cam", v3(-0.6, 0.3, 0.6)), vectorParam("look", v3(0, 0.15, 0)), number("fov", 20));

const focus = new THREE.Vector3();
const focusYaw = { value: 0 };
const handFocus = new THREE.Vector3();
const handSide: Side = params.get("hand") === "L" ? "L" : "R";

function renderCell(view: View, x: number, y: number, w: number, h: number): void {
  renderer.setViewport(x, y, w, h);
  renderer.setScissor(x, y, w, h);
  const aspect = w / h;
  const camera = view.camera;
  // Views are authored around a cat at the origin facing +Z; carry them to the cat.
  const follow = params.get("follow") !== "0";
  const turnBy = follow && params.get("spin") === "1" ? focusYaw.value : 0;
  camera.position.copy(view.position).applyAxisAngle(UP, turnBy);
  const target = view.target.clone().applyAxisAngle(UP, turnBy);
  if (view.ofHand && human) {
    // The knuckles are nearer the middle of a hand than the middle of its palm is.
    human.palm(handSide, handFocus).lerp(human.knuckles(handSide, target.clone()), 0.5);
    camera.position.add(handFocus);
    target.copy(view.target).add(handFocus);
  } else if (follow) {
    camera.position.add(focus);
    target.add(focus);
  }
  camera.lookAt(target);
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  } else if (camera instanceof THREE.OrthographicCamera) {
    const half = camera.userData.halfWidth as number;
    camera.left = -half;
    camera.right = half;
    camera.top = half / aspect;
    camera.bottom = -half / aspect;
    camera.updateProjectionMatrix();
  }
  key.position.set(focus.x - 0.8, focus.y + 1.6, focus.z + 1.0);
  key.target.position.copy(focus);
  key.target.updateMatrixWorld();
  renderer.clear(true, true, true);
  renderer.render(scene, camera);
}

const fixedFocus = params.get("center");
function updateFocus(): void {
  if (human) {
    focus.set(human.position.x, 0, human.position.z);
    focusYaw.value = human.yaw;
    return;
  }
  if (!cat) return;
  cat.centre(focus);
  focus.y = jump?.active ? Math.max(0, focus.y - 0.2) : Math.min(cat.locomotion.frontPoint.y, cat.locomotion.rearPoint.y);
  if (fixedFocus) focus.copy(vectorParam("center", focus));
  focusYaw.value = cat.locomotion.yaw;
  footMarkers.forEach((marker, index) => {
    marker.position.copy(cat.locomotion.feet[LEG_IDS[index] as (typeof LEG_IDS)[number]].position);
  });
}

function render(): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  renderer.setSize(width, height, false);
  renderer.setScissorTest(true);
  const cells = strip > 0 ? strip : viewNames.length;
  const columns = strip > 0 ? Math.min(cells, Math.floor(number("columns", Math.ceil(Math.sqrt(cells * 1.6))))) : Math.ceil(Math.sqrt(cells));
  const rows = Math.ceil(cells / columns);
  const w = Math.floor(width / columns);
  const h = Math.floor(height / rows);
  for (let index = 0; index < cells; index += 1) {
    const view = VIEWS[strip > 0 ? (viewNames[0] as string) : (viewNames[index] as string)];
    if (!view) continue;
    if (strip > 0 && index > 0) simulate(number("interval", 1 / 15));
    updateFocus();
    renderCell(view, (index % columns) * w, height - (Math.floor(index / columns) + 1) * h, w, h);
  }
}

simulate(number("t", sceneName === "model" ? 0 : 1.5));
if (humanModel) {
  (window.__info as Record<string, unknown> | undefined) ?? (window.__info = {});
  (window.__info as Record<string, unknown>).human = {
    vertices: humanModel.body.vertexCount,
    triangles: humanModel.body.indices.length / 3,
    handVertices: humanModel.handVertices,
    handMs: Math.round(humanModel.handSeconds * 1000),
  };
}
render();

const info: Record<string, unknown> = {
  ...((window.__info as Record<string, unknown> | undefined) ?? {}),
  vertices: model.body.vertexCount,
  triangles: model.body.indices.length / 3,
  bones: model.anatomy.boneCount,
  buildMs: Math.round(model.buildSeconds * 1000),
  relaxMs: Math.round((model.body.timings.relax ?? 0) * 1000),
};
if (lift && hang && cat) {
  const round = (vector: THREE.Vector3): number[] => vector.toArray().map((value) => Number(value.toFixed(3)));
  info.lift = { phases: held.log, phase: lift.phase, held: hang.held, standing: hang.standing, chest: round(cat.rig.pose.chestPosition), pelvis: round(cat.rig.pose.pelvisPosition) };
}
if (cat) {
  const locomotion = cat.locomotion;
  info.time = Number(clock.toFixed(3));
  info.gait = locomotion.gait;
  info.speed = Number(locomotion.velocity.length().toFixed(3));
  info.position = locomotion.centre(new THREE.Vector3()).toArray().map((value) => Number(value.toFixed(3)));
  info.reach = Object.fromEntries(LEG_IDS.map((id) => [id, Number(cat.rig.reachError[id].toFixed(4))]));
}
document.querySelector("#hud")!.textContent = JSON.stringify(info);
window.__info = info;
window.__ready = true;

window.__film = (seconds) => {
  simulate(seconds);
  render();
};

// Live preview when opened by hand.
if (params.get("live") === "1" && cat) {
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    drive(clock);
    cat.update(dt, () => jump?.update(dt));
    clock += dt;
    updateFocus();
    const view = VIEWS[viewNames[0] as string] ?? VIEWS.quarter!;
    renderCell(view, 0, 0, canvas.clientWidth, canvas.clientHeight);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
