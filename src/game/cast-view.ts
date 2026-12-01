import * as THREE from "three";
import type { Cast } from "../cast/cast";
import type { Dog } from "../cast/dog";
import type { BirdLike } from "../cast/flock";
import type { Warden } from "../cast/warden";
import { damp } from "../core/math";
import { BirdView, GULL, PIGEON } from "./bird-view";
import { CritterViews } from "./critter-view";

/**
 * Everybody else as they are seen. The strangers and the other cats bring
 * their own pictures with them (they are the person's body and the cat's,
 * in other clothes); the birds and the dogs are drawn here. Nothing in this
 * file decides anything: it looks at the cast once a frame and draws what
 * it finds.
 */

class DogView {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tail: THREE.Mesh;
  private readonly legs: THREE.Mesh[] = [];
  private readonly rope: THREE.Line;
  private time = 0;

  constructor(private readonly dog: Dog) {
    const size = dog.spec.size ?? 1;
    const coat = new THREE.MeshStandardMaterial({ color: dog.spec.tint ?? 0xe9e2d2, roughness: 0.95, flatShading: true });
    const patch = new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.95, flatShading: true });
    const black = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.5 });
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const part = (parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(ball, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    // A terrier, stood at the origin looking along +z: lengths in metres.
    this.body.position.y = 0.24;
    part(this.body, coat, 0, 0, 0, 0.085, 0.085, 0.17);
    part(this.body, patch, 0.02, 0.03, -0.05, 0.07, 0.065, 0.08);
    this.head.position.set(0, 0.09, 0.17);
    part(this.head, coat, 0, 0, 0, 0.065, 0.062, 0.07);
    part(this.head, coat, 0, -0.02, 0.07, 0.035, 0.032, 0.05);
    part(this.head, black, 0, -0.012, 0.118, 0.014, 0.012, 0.012);
    for (const side of [-1, 1]) {
      part(this.head, patch, side * 0.045, 0.05, -0.005, 0.02, 0.035, 0.028);
      part(this.head, black, side * 0.03, 0.015, 0.058, 0.008, 0.008, 0.008);
    }
    this.body.add(this.head);
    this.tail = part(this.body, coat, 0, 0.09, -0.17, 0.015, 0.06, 0.015);
    for (const [x, z] of [[-0.055, 0.11], [0.055, 0.11], [-0.055, -0.11], [0.055, -0.11]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.017, 0.2, 6), coat);
      leg.position.set(x, 0.1, z);
      leg.castShadow = true;
      this.group.add(leg);
      this.legs.push(leg);
    }
    this.group.add(this.body);
    this.group.scale.setScalar(size);
    const line = new THREE.BufferGeometry();
    line.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
    this.rope = new THREE.Line(line, new THREE.LineBasicMaterial({ color: 0x8a6f52 }));
    this.rope.frustumCulled = false;
    this.group.traverse((object) => (object.userData.noAO = true));
    this.rope.userData.noAO = true;
  }

  get extras(): THREE.Object3D {
    return this.rope;
  }

  update(dt: number): void {
    const dog = this.dog;
    this.time += dt;
    const size = dog.spec.size ?? 1;
    this.group.position.copy(dog.position);
    this.group.rotation.y = dog.heading;
    // Lying down, it is on its belly with its legs under it.
    const up = dog.stood;
    this.body.position.y = 0.1 + 0.14 * up;
    for (const leg of this.legs) leg.scale.y = 0.15 + 0.85 * up;
    for (const leg of this.legs) leg.position.y = 0.1 * (0.15 + 0.85 * up);
    const barking = dog.state === "rush";
    // Straining at the rope it leans into it; barking, its head goes with every bark.
    this.body.rotation.x = -0.18 * dog.taut;
    this.head.rotation.x = barking ? -0.25 - 0.3 * Math.max(0, Math.sin(this.time * 11)) : 0.1 * (1 - up);
    this.tail.rotation.z = dog.state === "down" ? 0 : Math.sin(this.time * (barking ? 22 : 9)) * 0.5;
    const points = this.rope.geometry.getAttribute("position") as THREE.BufferAttribute;
    points.setXYZ(0, dog.spec.anchor.x, dog.spec.anchor.y + 0.25, dog.spec.anchor.z);
    points.setXYZ(1, dog.position.x, dog.position.y + (0.12 + 0.2 * up) * size, dog.position.z);
    points.needsUpdate = true;
  }
}

export class CastView {
  readonly group = new THREE.Group();
  private readonly birds: { bird: BirdLike; view: BirdView }[] = [];
  private readonly dogs: DogView[] = [];
  private shown = 0;
  private readonly torches: { warden: Warden; light: THREE.SpotLight }[] = [];
  private readonly critters: CritterViews;

  constructor(cast: Cast) {
    for (const stranger of cast.strangers) if (stranger.model) this.group.add(stranger.model.group);
    for (const cat of cast.cats) if (cat.model) this.group.add(cat.model.group);
    for (const flock of cast.flocks) {
      for (const bird of flock.birds) this.addBird(bird, new BirdView(PIGEON));
    }
    for (const gull of cast.gulls) this.addBird(gull, new BirdView(GULL));
    for (const dog of cast.dogs) {
      const view = new DogView(dog);
      this.dogs.push(view);
      this.group.add(view.group, view.extras);
    }
    for (const warden of cast.wardens) {
      // The torch: a cone of light as wide and as long as what the warden can see by it.
      const light = new THREE.SpotLight(0xfff2cf, 60, warden.spec.reach * 1.15, warden.spec.spread, 0.35, 1.2);
      this.torches.push({ warden, light });
      this.group.add(light, light.target);
    }
    this.critters = new CritterViews(cast.critters, cast.raptors);
    this.group.add(this.critters.group);
  }

  private addBird(bird: BirdLike, view: BirdView): void {
    this.birds.push({ bird, view });
    this.group.add(view.group);
  }

  update(dt: number): void {
    // Birds come into being over a moment: at the very start they are simply there.
    this.shown = damp(this.shown, 1, 8, dt);
    for (const { bird, view } of this.birds) view.update(bird, this.shown < 0.5 ? 1 : dt);
    for (const dog of this.dogs) dog.update(dt);
    this.critters.update(dt);
    for (const { warden, light } of this.torches) {
      light.visible = warden.hasTorch;
      warden.beamFrom(light.position);
      light.target.position.set(light.position.x + Math.sin(warden.beamYaw) * 4, 0.2, light.position.z + Math.cos(warden.beamYaw) * 4);
      light.target.updateMatrixWorld();
    }
  }
}
