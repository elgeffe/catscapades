import * as THREE from "three";
import { damp } from "../core/math";
import type { BirdLike } from "../cast/flock";

/**
 * The bird as it is seen: a small brown garden bird with a pale front and a
 * red-orange bib, a little bigger than life so that it can be picked out
 * across a lawn. On the ground it stands on two thin legs and puts its head
 * down; in the air its wings go; under a pair of paws it is flat and very
 * still.
 */

/** Bigger than life. A real one is about fourteen centimetres from beak to tail. */
const SCALE = 1.25;

/** What sort of bird: its colours, and how big it is beside the garden bird. */
export interface Plumage {
  readonly back: number;
  readonly wing: number;
  readonly front: number;
  readonly bib: number;
  readonly beak: number;
  readonly size: number;
}

export const GARDEN_BIRD: Plumage = { back: 0x7a5a3c, wing: 0x4f3a28, front: 0xe9dfcc, bib: 0xd9643a, beak: 0x3a2d22, size: 1 };
export const PIGEON: Plumage = { back: 0x8b939c, wing: 0x5c636b, front: 0xa9afb6, bib: 0x6f8a7c, beak: 0xd9b48a, size: 1.75 };
export const GULL: Plumage = { back: 0xf3f1ea, wing: 0x8f989f, front: 0xffffff, bib: 0xf3f1ea, beak: 0xe3b23a, size: 2.6 };

export class BirdView {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly wings: THREE.Object3D[] = [];
  private readonly folded: THREE.Object3D[] = [];
  private readonly legs: THREE.Object3D;
  private size = 0;
  private time = 0;
  private pitch = 0;
  private spread = 0;

  constructor(private readonly plumage: Plumage = GARDEN_BIRD) {
    const brown = new THREE.MeshStandardMaterial({ color: plumage.back, roughness: 0.9, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: plumage.wing, roughness: 0.9, flatShading: true });
    const pale = new THREE.MeshStandardMaterial({ color: plumage.front, roughness: 0.95, flatShading: true });
    const bib = new THREE.MeshStandardMaterial({ color: plumage.bib, roughness: 0.9, flatShading: true });
    const black = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.4 });
    const horn = new THREE.MeshStandardMaterial({ color: plumage.beak, roughness: 0.6 });
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const part = (parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(ball, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    // Lengths in metres, with the bird stood at the origin looking along +z.
    this.body.position.y = 0.045;
    part(this.body, brown, 0, 0, 0, 0.03, 0.03, 0.045);
    part(this.body, pale, 0, -0.008, 0.006, 0.027, 0.025, 0.038);
    part(this.body, bib, 0, 0.002, 0.026, 0.022, 0.022, 0.022);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.005, 0.05), dark);
    tail.position.set(0, 0.008, -0.058);
    tail.rotation.x = -0.25;
    tail.castShadow = true;
    this.body.add(tail);
    this.head.position.set(0, 0.026, 0.034);
    part(this.head, brown, 0, 0, 0, 0.021, 0.02, 0.022);
    part(this.head, bib, 0, -0.006, 0.008, 0.016, 0.013, 0.015);
    part(this.head, black, 0.014, 0.004, 0.01, 0.004, 0.004, 0.004);
    part(this.head, black, -0.014, 0.004, 0.01, 0.004, 0.004, 0.004);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.005, 0.016, 6), horn);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, -0.001, 0.027);
    this.head.add(beak);
    this.body.add(this.head);
    for (const sign of [1, -1]) {
      const hinge = new THREE.Group();
      hinge.position.set(sign * 0.024, 0.01, 0.004);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.004, 0.05), dark);
      wing.position.set(sign * 0.03, 0, -0.008);
      wing.castShadow = true;
      hinge.add(wing);
      this.body.add(hinge);
      this.wings.push(hinge);
    }
    for (const sign of [1, -1]) this.folded.push(part(this.body, dark, sign * 0.024, 0.006, -0.012, 0.009, 0.019, 0.036));
    const points: number[] = [];
    for (const sign of [1, -1]) points.push(sign * 0.01, 0.03, -0.004, sign * 0.012, 0, 0.002, sign * 0.012, 0, 0.002, sign * 0.012, 0, 0.016);
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    this.legs = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x2a2018 }));
    this.group.add(this.body, this.legs);
    this.group.traverse((object) => {
      object.userData.noAO = true;
    });
    this.group.visible = false;
  }

  /** Brings the picture up to date. */
  update(bird: BirdLike, dt: number): void {
    this.time += dt;
    const flying = bird.state === "flying";
    const caught = bird.state === "caught";
    const shown = bird.state !== "away";
    this.size = shown ? Math.min(1, this.size + dt / 0.15) : Math.max(0, this.size - dt / 0.2);
    this.group.visible = this.size > 0.01;
    if (!this.group.visible) return;

    this.group.position.copy(bird.position);
    this.group.rotation.set(0, bird.heading, 0);
    this.group.scale.setScalar(SCALE * this.plumage.size * this.size);

    // Nose down to the grass, level on the wing, and flat on its side under a paw.
    const speed = Math.hypot(bird.velocity.x, bird.velocity.z);
    const want = flying ? -Math.atan2(bird.velocity.y, Math.max(speed, 0.5)) * 0.6 : bird.peck * 0.95;
    this.pitch = damp(this.pitch, want, 16, dt);
    this.body.rotation.set(this.pitch, 0, caught ? 1.35 : 0);
    this.body.position.y = caught ? 0.02 : flying ? 0.03 : 0.045 - bird.peck * 0.008;
    this.head.rotation.x = flying || caught ? 0 : bird.peck * 0.5 + Math.sin(this.time * 2.3) * 0.06;
    this.head.rotation.y = flying || caught ? 0 : Math.sin(this.time * 1.1) * 0.35 * (1 - bird.peck);
    this.legs.visible = !flying && !caught;

    this.spread = damp(this.spread, flying ? 1 : caught ? 0.5 : 0, 20, dt);
    const beat = flying ? Math.sin((this.time * 46) / Math.sqrt(this.plumage.size)) * 0.95 : caught ? Math.sin(this.time * 60) * 0.25 : 0;
    for (const wing of this.folded) wing.visible = this.spread < 0.5;
    this.wings.forEach((hinge, index) => {
      const sign = index === 0 ? 1 : -1;
      // Spread, a wing stands out and beats. Folded, it is put away, and what shows is the shape of it on the bird's side.
      hinge.rotation.set(0, 0, sign * beat * this.spread);
      hinge.scale.setScalar(Math.max(0.001, this.spread));
      hinge.visible = this.spread > 0.05;
    });
  }
}
