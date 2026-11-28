import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DEFAULT_BUILD } from "../cat/anatomy";
import { CatModel } from "../cat/cat-model";
import { installCreatureShader } from "../creature/fur";

/**
 * Creature lab: the generated cat on a contact sheet of fixed views, so the
 * anatomy, coat and fur can be judged (and regression-captured) without the
 * game around it.
 *
 *   lab.html?views=side,quarter,face&coat=ginger&chonk=0.8&mat=clay&shells=0
 */

declare global {
  interface Window {
    __ready?: boolean;
    __info?: unknown;
  }
}

const params = new URLSearchParams(location.search);
const number = (name: string, fallback: number): number => {
  const raw = params.get(name);
  return raw === null || raw === "" || Number.isNaN(Number(raw)) ? fallback : Number(raw);
};
const viewNames = (params.get("views") ?? "side,quarter,front,top").split(",");
const material = params.get("mat") ?? "fur";

const canvas = document.querySelector<HTMLCanvasElement>("#lab")!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2d33);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.55;
const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
key.position.set(-0.8, 1.6, 1.0);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -0.8;
key.shadow.camera.right = 0.8;
key.shadow.camera.top = 0.8;
key.shadow.camera.bottom = -0.8;
key.shadow.camera.near = 0.1;
key.shadow.camera.far = 5;
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.004;
scene.add(key);
const rim = new THREE.DirectionalLight(0x9db8ff, 1.0);
rim.position.set(1.2, 0.8, -1.4);
scene.add(rim);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(6, 6),
  new THREE.MeshStandardMaterial({ color: 0x51555e, roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
if (params.get("grid") !== "0") {
  const grid = new THREE.GridHelper(2, 20, 0x8a8f9a, 0x676c76);
  grid.position.y = 0.0005;
  scene.add(grid);
}

// ---- build ---------------------------------------------------------------------
const model = new CatModel({
  build: { chonk: number("chonk", DEFAULT_BUILD.chonk), fluff: number("fluff", DEFAULT_BUILD.fluff) },
  coat: params.get("coat") ?? "tabby",
  cell: number("cell", 0.003),
  shells: material === "fur" ? number("shells", 24) : 0,
});
scene.add(model.group);

if (material === "clay") {
  const clay = new THREE.MeshStandardMaterial({ color: 0xc9c2b6, roughness: 0.75 });
  installCreatureShader(clay, model.fur.uniforms, false);
  model.skinMesh.material = clay;
}
if (params.get("wire") === "1") {
  const wire = new THREE.MeshBasicMaterial({ color: 0x101010, wireframe: true, transparent: true, opacity: 0.3 });
  installCreatureShader(wire, model.fur.uniforms, false);
  const lines = new THREE.SkinnedMesh(model.skinMesh.geometry, wire);
  lines.bind(model.skeleton.skeleton, new THREE.Matrix4());
  lines.frustumCulled = false;
  model.group.add(lines);
}
if (params.get("bones") === "1") {
  const helper = new THREE.SkeletonHelper(model.skeleton.root);
  (helper.material as THREE.LineBasicMaterial).depthTest = false;
  scene.add(helper);
}

// ---- views ---------------------------------------------------------------------
interface View {
  camera: THREE.Camera;
}

function ortho(position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3, halfWidth: number): View {
  const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfWidth, -halfWidth, 0.01, 10);
  camera.position.copy(position);
  camera.up.copy(up);
  camera.lookAt(target);
  camera.userData.halfWidth = halfWidth;
  return { camera };
}

function perspective(position: THREE.Vector3, target: THREE.Vector3, fov = 28): View {
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.01, 20);
  camera.position.copy(position);
  camera.lookAt(target);
  return { camera };
}

const UP = new THREE.Vector3(0, 1, 0);
const VIEWS: Record<string, View> = {
  side: ortho(new THREE.Vector3(-2, 0.185, -0.1), new THREE.Vector3(0, 0.185, -0.1), UP, 0.46),
  front: ortho(new THREE.Vector3(0, 0.2, 2), new THREE.Vector3(0, 0.2, 0), UP, 0.24),
  rear: ortho(new THREE.Vector3(0, 0.2, -2), new THREE.Vector3(0, 0.2, 0), UP, 0.24),
  top: ortho(new THREE.Vector3(0, 2, -0.1), new THREE.Vector3(0, 0, -0.1), new THREE.Vector3(1, 0, 0), 0.46),
  quarter: perspective(new THREE.Vector3(-0.62, 0.42, 0.78), new THREE.Vector3(0, 0.17, 0.0)),
  rearQuarter: perspective(new THREE.Vector3(-0.7, 0.4, -0.75), new THREE.Vector3(0, 0.16, -0.08)),
  hero: perspective(new THREE.Vector3(-0.42, 0.24, 0.62), new THREE.Vector3(0, 0.2, 0.06), 24),
  face: perspective(new THREE.Vector3(-0.1, 0.3, 0.62), new THREE.Vector3(0, 0.285, 0.25), 14),
  faceSide: ortho(new THREE.Vector3(-2, 0.29, 0.25), new THREE.Vector3(0, 0.29, 0.25), UP, 0.085),
  faceFront: ortho(new THREE.Vector3(0, 0.29, 2), new THREE.Vector3(0, 0.29, 0), UP, 0.085),
  paw: perspective(new THREE.Vector3(-0.16, 0.1, 0.3), new THREE.Vector3(0.02, 0.02, 0.11), 16),
  rump: perspective(new THREE.Vector3(-0.3, 0.3, -0.62), new THREE.Vector3(0, 0.17, -0.14), 20),
};

function render(): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  renderer.setSize(width, height, false);
  renderer.setScissorTest(true);
  const columns = Math.ceil(Math.sqrt(viewNames.length));
  const rows = Math.ceil(viewNames.length / columns);
  viewNames.forEach((name, index) => {
    const view = VIEWS[name];
    if (!view) return;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const w = Math.floor(width / columns);
    const h = Math.floor(height / rows);
    const x = column * w;
    const y = height - (row + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    const aspect = w / h;
    const camera = view.camera;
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
    renderer.render(scene, camera);
  });
}

render();
const info = {
  vertices: model.body.vertexCount,
  triangles: model.body.indices.length / 3,
  bones: model.anatomy.boneCount,
  buildMs: Math.round(model.buildSeconds * 1000),
  timings: model.body.timings,
};
document.querySelector("#hud")!.textContent = JSON.stringify(info);
window.__info = info;
window.__ready = true;
