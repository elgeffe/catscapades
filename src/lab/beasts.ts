import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BeastModel } from "../beasts/beast-model";
import { BeastRig, type BeastMood } from "../beasts/beast-rig";
import { beastPlan, terrierPlan } from "../beasts/kinds";
import { BIRDS, type BirdName } from "../beasts/birds";
import { PEOPLE, type PersonName } from "../cast/people";
import type { CritterKind } from "../cast/critter";
import type { BirdLike } from "../cast/flock";
import { BirdView } from "../game/bird-view";
import { HumanBody, type Gesture } from "../human/human-body";
import { HumanModel, type Expression } from "../human/human-model";

/**
 * Animal lab: one of the other animals on a contact sheet, without a place
 * round it; and the people, who are all in it too.
 *
 *   beasts.html?kind=fox&views=side,quarter,face,front,top,rear
 *   beasts.html?kind=deer&speed=0.8&strip=8&interval=0.1      eight moments of it walking
 *   beasts.html?kind=lynx&t=6                                 six seconds after it was left alone
 *   beasts.html?kind=marmot&alert=1&t=2
 *   beasts.html?kind=dog,fox,goat&views=quarter               several, one to a row
 *   beasts.html?kind=person:florist,person:busker&views=front,quarter,rear,face,profile&expr=pleased
 *       `body=0.0125&head=0.0052&hand=0.004` for how finely they are grown, which for strangers in the game is less than usual
 */

declare global {
  interface Window {
    __ready?: boolean;
    __info?: unknown;
  }
}

const params = new URLSearchParams(location.search);
const number = (name: string, or: number): number => Number(params.get(name) ?? or);
const kinds = (params.get("kind") ?? "fox").split(",");
const strip = number("strip", 0);
const views = strip > 0 ? Array.from({ length: strip }, () => params.get("views") ?? "side") : (params.get("views") ?? "side,quarter,face").split(",");
const canvas = document.getElementById("lab") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9aa3a8);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.45;
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048);
sun.shadow.normalBias = 0.006;
sun.shadow.bias = -0.0004;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x8c8a80, roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(sun, sun.target, floor);
const camera = new THREE.PerspectiveCamera(26, 1, 0.01, 60);

const WAYS: Record<string, readonly [number, number, number]> = {
  side: [1, 0.12, 0], other: [-1, 0.12, 0], quarter: [0.75, 0.35, 0.8], front: [0, 0.15, 1], rear: [0.35, 0.3, -1], top: [0.01, 1, 0], face: [0.55, 0.12, 0.85], profile: [1, 0.05, 0],
};

const info: string[] = [];
kinds.forEach((kind, row) => {
  if (kind.startsWith("person:")) {
    personRow(kind.slice(7) as PersonName, row);
    return;
  }
  if (kind in BIRDS) {
    birdRow(kind as BirdName, row);
    return;
  }
  const started = performance.now();
  const make = () => {
    const plan = kind === "terrier" ? terrierPlan() : beastPlan(kind as CritterKind, params.has("tint") ? Number(params.get("tint")) : undefined);
    if (!plan) throw new Error(`No animal called ${kind}.`);
    return plan;
  };
  const model = new BeastModel(kind, make);
  const rig = new BeastRig(model, number("seed", 1));
  scene.add(model.group);
  const geometry = model.skin.geometry;
  info.push(`${kind}: ${geometry.getAttribute("position").count} points, ${(geometry.getIndex()?.count ?? 0) / 3} triangles, ${model.plan.shells} layers, ${Math.round(performance.now() - started)} ms`);
  const speed = number("speed", 0);
  const mood: BeastMood = {
    speed, pace: speed, alert: number("alert", 0), blinking: params.has("blink"), barking: params.has("bark"),
    stood: params.has("stood") ? number("stood", 1) : undefined, strain: number("strain", 0),
  };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) rig.update(mood, 1 / 60);
  };
  run(number("t", 0.6));
  if (params.has("rest")) model.skeleton.resetPose();
  const sphere = geometry.boundingSphere as THREE.Sphere;
  views.forEach((name, column) => {
    if (strip > 0 && column > 0) run(number("interval", 0.1));
    const close = name === "face" || name === "profile";
    scene.updateMatrixWorld(true);
    const head = model.skeleton.bone("head").getWorldPosition(new THREE.Vector3());
    const skull = model.plan.skull;
    shoot(name, column, row, close ? head.add(new THREE.Vector3(0, 0, skull.size[2] * 0.5)) : sphere.center.clone(), close ? skull.size[2] * 3.1 : sphere.radius * 0.7, sphere.radius);
  });
  scene.remove(model.group);
});
/** One picture on the sheet: `reach` of whatever is round `target`, with the light set for something `size` across. */
function shoot(name: string, column: number, row: number, target: THREE.Vector3, reach: number, size: number): void {
  const way = new THREE.Vector3(...(WAYS[name] ?? [1, 0.1, 0])).normalize();
  const w = innerWidth / views.length;
  const h = innerHeight / kinds.length;
  camera.aspect = w / h;
  const away = reach / Math.sin((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect);
  camera.position.copy(target).addScaledVector(way, away);
  camera.up.set(0, name === "top" ? 0 : 1, name === "top" ? 1 : 0);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  sun.position.copy(target).add(new THREE.Vector3(3, 5, 3.2));
  sun.target.position.copy(target);
  const c = sun.shadow.camera;
  c.left = c.bottom = -size * 1.4;
  c.right = c.top = size * 1.4;
  c.updateProjectionMatrix();
  renderer.setViewport(column * w, (kinds.length - 1 - row) * h, w, h);
  renderer.setScissor(column * w, (kinds.length - 1 - row) * h, w, h);
  renderer.render(scene, camera);
}

/** Stood or, with `speed`, walking on the spot. `expr` is the face they have on, and `gesture` what their hands are doing. */
function personRow(name: PersonName, row: number): void {
  const started = performance.now();
  const model = new HumanModel(PEOPLE[name], params.has("body") ? { body: number("body", 0.0125), head: number("head", 0.0052), cell: number("hand", 0.004) } : {});
  info.push(`${name}: ${model.mesh.geometry.getAttribute("position").count} points, ${(model.mesh.geometry.getIndex()?.count ?? 0) / 3} triangles, ${Math.round(performance.now() - started)} ms`);
  const body = new HumanBody(model);
  body.gesture = (params.get("gesture") ?? "swing") as Gesture;
  body.speed = number("speed", 0);
  if (params.has("sit")) body.seat = { position: new THREE.Vector3(0, 0.46, 0), yaw: 0 };
  model.setExpression((params.get("expr") ?? "neutral") as Expression);
  model.speaking = params.has("talk");
  scene.add(model.group);
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      body.update(1 / 60);
      model.update(1 / 60);
    }
  };
  run(number("t", 1.5));
  views.forEach((view, column) => {
    if (strip > 0 && column > 0) run(number("interval", 0.1));
    scene.updateMatrixWorld(true);
    const close = view === "face" || view === "profile";
    const head = model.skeleton.bone("head").getWorldPosition(new THREE.Vector3());
    shoot(view, column, row, close ? head.add(new THREE.Vector3(0, 0.055, 0.04)) : new THREE.Vector3(0, 0.88, 0), close ? 0.17 : 0.92, 1);
  });
  scene.remove(model.group);
}

/** `fly=1` puts it in the air, `peck=1` has its head down. */
function birdRow(kind: BirdName, row: number): void {
  const view = new BirdView(kind);
  scene.add(view.group);
  const speed = number("speed", 0);
  const flies = params.has("fly");
  const bird: BirdLike = { state: flies ? "flying" : "perched", position: new THREE.Vector3(0, flies ? BIRDS[kind].long : 0, 0), velocity: new THREE.Vector3(0, number("climb", 0), speed), heading: 0, peck: number("peck", 0) };
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) view.update(bird, 1 / 60);
  };
  run(number("t", 1));
  views.forEach((name, column) => {
    if (strip > 0 && column > 0) run(number("interval", 0.1));
    const { long, head } = BIRDS[kind];
    const close = name === "face" || name === "profile";
    const centre = new THREE.Vector3(0, bird.position.y + long * (close ? head.at[0] : 0.37), close ? long * (head.at[1] + 0.04) : -long * 0.08);
    shoot(name, column, row, centre, long * (close ? 0.2 : flies ? 1.1 : 0.56), long);
  });
  scene.remove(view.group);
}

window.__info = info.join("\n");
window.__ready = true;
