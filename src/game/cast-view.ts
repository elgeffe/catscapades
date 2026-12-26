import * as THREE from "three";
import { BeastModel } from "../beasts/beast-model";
import { BeastRig } from "../beasts/beast-rig";
import { terrierPlan } from "../beasts/kinds";
import type { Cast } from "../cast/cast";
import type { Dog } from "../cast/dog";
import type { BirdLike } from "../cast/flock";
import type { Warden } from "../cast/warden";
import { damp } from "../core/math";
import { BirdView } from "./bird-view";
import { CritterViews, thinned } from "./critter-view";

/**
 * Everybody else as they are seen. The strangers and the other cats bring
 * their own pictures with them (they are the person's body and the cat's,
 * in other clothes); the birds and the dogs are drawn here. Nothing in this
 * file decides anything: it looks at the cast once a frame and draws what
 * it finds.
 */

/** How many pieces a rope is drawn in. */
const ROPE_PARTS = 22;

/** The dog on the rope, the rope, and what it is tied on to. */
class DogView {
  readonly group: THREE.Group;
  private readonly model: BeastModel;
  private readonly rig: BeastRig;
  private readonly rope: THREE.Mesh;
  private readonly collar: THREE.Object3D;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly last = new THREE.Vector3();
  private speed = 0;

  constructor(private readonly dog: Dog, seed: number) {
    const { tint, size, anchor, rope } = dog.spec;
    this.model = new BeastModel(`terrier:${tint ?? ""}`, () => terrierPlan(tint));
    this.rig = new BeastRig(this.model, seed);
    this.model.group.scale.setScalar(size ?? 1);
    this.group = this.model.group;
    this.last.copy(dog.position);
    // A red collar, round the middle of its neck, with the rope tied on to it.
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0042, 8, 28), new THREE.MeshStandardMaterial({ color: 0xa8342a, roughness: 0.6 }));
    collar.scale.y = 1.2;
    collar.castShadow = true;
    const neck = this.model.skeleton.bone("neck2");
    const lie = this.model.skeleton.rest("head").clone().sub(this.model.skeleton.rest("neck2"));
    collar.position.copy(lie).multiplyScalar(0.12);
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), lie.normalize());
    neck.add(collar);
    this.collar = collar;
    const cord = new THREE.CylinderGeometry(0.0065, 0.0065, 1, 7, ROPE_PARTS, true);
    cord.translate(0, 0.5, 0);
    this.rope = new THREE.Mesh(cord, new THREE.MeshStandardMaterial({ color: 0xa88a62, roughness: 1 }));
    this.rope.frustumCulled = false;
    this.rope.castShadow = true;
    this.long = rope;
    // What the other end is tied to: an iron stake with an eye to it.
    const iron = new THREE.MeshStandardMaterial({ color: 0x2c2d31, roughness: 0.5, metalness: 0.7 });
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.25, 10), iron);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.005, 8, 20), iron);
    stake.position.copy(anchor).setY(anchor.y + 0.115);
    ring.position.copy(anchor).setY(anchor.y + 0.25);
    stake.castShadow = ring.castShadow = true;
    this.extras.add(this.rope, stake, ring);
    this.from.copy(anchor).setY(anchor.y + 0.25);
  }

  private readonly long: number;

  /** The rope and what it is tied to, which do not go where the dog goes. */
  readonly extras = new THREE.Group();

  update(dt: number, fur: number): void {
    const dog = this.dog;
    const size = dog.spec.size ?? 1;
    const gone = this.last.distanceTo(dog.position) / Math.max(dt, 1e-4);
    this.last.copy(dog.position);
    this.speed = damp(this.speed, Math.min(gone, 6), 12, dt);
    this.group.position.copy(dog.position);
    // Lying down it is on top of its cushion, if it has one, and not in it.
    this.group.position.y += (dog.spec.cushion ?? 0) * (1 - dog.stood);
    this.group.rotation.y = dog.heading;
    this.model.setFur(fur);
    const barking = dog.state === "rush";
    this.rig.update({ speed: this.speed / size, pace: 1.2 / size, alert: dog.state === "down" ? 0 : 1, blinking: false, stood: dog.stood, barking, strain: dog.taut }, dt);
    this.group.updateMatrixWorld(true);
    this.hang(this.collar.getWorldPosition(this.to));
  }

  /** The rope, from the post to the collar: straight when it is tight, and on the ground in between when it is not. */
  private hang(to: THREE.Vector3): void {
    const { from } = this;
    const straight = from.distanceTo(to);
    const slack = Math.sqrt(Math.max(0, this.long * this.long - straight * straight)) * 0.5;
    const ground = this.dog.position.y + 0.007;
    const points = this.rope.geometry.getAttribute("position") as THREE.BufferAttribute;
    const round = points.count / (ROPE_PARTS + 1);
    const dx = (to.x - from.x) / (straight || 1);
    const dz = (to.z - from.z) / (straight || 1);
    for (let part = 0; part <= ROPE_PARTS; part += 1) {
      const t = 1 - part / ROPE_PARTS;
      const sag = 4 * t * (1 - t);
      // What there is to spare lies to one side in a lazy bend.
      const aside = Math.sin(t * Math.PI * 2) * slack * 0.22 * sag;
      const x = from.x + (to.x - from.x) * t - dz * aside;
      const y = Math.max(ground, from.y + (to.y - from.y) * t - slack * 1.4 * sag);
      const z = from.z + (to.z - from.z) * t + dx * aside;
      for (let step = 0; step < round; step += 1) {
        const a = (step / (round - 1)) * Math.PI * 2;
        points.setXYZ(part * round + step, x - dz * Math.cos(a) * 0.0065, y + Math.sin(a) * 0.0065, z + dx * Math.cos(a) * 0.0065);
      }
    }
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
      for (const bird of flock.birds) this.addBird(bird, new BirdView("pigeon"));
    }
    for (const gull of cast.gulls) this.addBird(gull, new BirdView("gull"));
    for (const dog of cast.dogs) {
      const view = new DogView(dog, this.dogs.length + 2);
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

  /** `fur` is how much of the animals' fur is drawn, 0..1: less on a slow machine, and less again far from `eye`. */
  update(dt: number, fur = 1, eye?: THREE.Vector3): void {
    // Birds come into being over a moment: at the very start they are simply there.
    this.shown = damp(this.shown, 1, 8, dt);
    for (const { bird, view } of this.birds) view.update(bird, this.shown < 0.5 ? 1 : dt, fur);
    for (const dog of this.dogs) dog.update(dt, fur * (eye ? thinned(dog.group.position.distanceTo(eye)) : 1));
    this.critters.update(dt, fur, eye);
    for (const { warden, light } of this.torches) {
      light.visible = warden.hasTorch;
      warden.beamFrom(light.position);
      light.target.position.set(light.position.x + Math.sin(warden.beamYaw) * 4, 0.2, light.position.z + Math.cos(warden.beamYaw) * 4);
      light.target.updateMatrixWorld();
    }
  }
}
