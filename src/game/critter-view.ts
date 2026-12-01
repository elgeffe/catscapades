import * as THREE from "three";
import type { Critter, CritterKind } from "../cast/critter";
import type { BirdLike } from "../cast/flock";
import type { Raptor } from "../cast/raptor";
import { damp } from "../core/math";
import { BirdView, type Plumage } from "./bird-view";

/**
 * The other animals as they are seen: rabbits, a tortoise, a dog, a fox, a
 * badger, a hedgehog, frogs, marmots, goats, deer and a lynx, each made of
 * a handful of rounded lumps, the way the dog on the rope is. The birds
 * among them are the garden bird in other feathers. Nothing here decides
 * anything: each is drawn where its `Critter` says it is.
 */

interface Build {
  /** Body: half-width, half-height, half-length; and how high its middle is off the ground when stood. */
  readonly body: readonly [number, number, number];
  readonly stand: number;
  /** Head: its size, and where it is ahead of and above the middle of the body. */
  readonly head: readonly [number, number, number];
  readonly neck: readonly [number, number];
  readonly snout: number;
  readonly ears: "long" | "point" | "tuft" | "round" | "flop" | "horn" | "none";
  readonly tail: "scut" | "brush" | "stub" | "thin" | "none";
  readonly legs: number;
  readonly coat: number;
  readonly belly: number;
  readonly dark: number;
  /** How it moves: hops, trots, or plods. */
  readonly gait: "hop" | "trot" | "plod";
  /** Spots, a stripe down the face, prickles, a shell. */
  readonly mark?: "spots" | "stripe" | "spines" | "shell";
}

const BUILDS: Partial<Record<CritterKind, Build>> = {
  rabbit: { body: [0.06, 0.06, 0.1], stand: 0.08, head: [0.045, 0.04, 0.05], neck: [0.1, 0.06], snout: 0.02, ears: "long", tail: "scut", legs: 0.04, coat: 0x8a7a68, belly: 0xe9e2d2, dark: 0x3a2d22, gait: "hop" },
  tortoise: { body: [0.1, 0.05, 0.13], stand: 0.06, head: [0.03, 0.028, 0.035], neck: [0.15, 0.0], snout: 0.01, ears: "none", tail: "none", legs: 0.04, coat: 0x6f6a3a, belly: 0xb8a36a, dark: 0x4a3a22, gait: "plod", mark: "shell" },
  dog: { body: [0.12, 0.12, 0.24], stand: 0.38, head: [0.09, 0.085, 0.1], neck: [0.26, 0.12], snout: 0.06, ears: "flop", tail: "brush", legs: 0.3, coat: 0x9a6a3c, belly: 0xd9c3a0, dark: 0x2c2018, gait: "trot" },
  fox: { body: [0.075, 0.08, 0.2], stand: 0.26, head: [0.065, 0.06, 0.07], neck: [0.21, 0.08], snout: 0.06, ears: "point", tail: "brush", legs: 0.2, coat: 0xc4622c, belly: 0xf3efe7, dark: 0x2c2018, gait: "trot" },
  badger: { body: [0.13, 0.09, 0.22], stand: 0.17, head: [0.07, 0.06, 0.08], neck: [0.22, 0.02], snout: 0.05, ears: "round", tail: "stub", legs: 0.1, coat: 0x8c8c88, belly: 0x2c2d31, dark: 0x15130f, gait: "plod", mark: "stripe" },
  hedgehog: { body: [0.07, 0.055, 0.09], stand: 0.05, head: [0.035, 0.03, 0.04], neck: [0.08, -0.01], snout: 0.03, ears: "none", tail: "none", legs: 0.03, coat: 0x6b5140, belly: 0xc9b08a, dark: 0x15130f, gait: "plod", mark: "spines" },
  frog: { body: [0.04, 0.025, 0.05], stand: 0.03, head: [0.035, 0.02, 0.03], neck: [0.05, 0.005], snout: 0.0, ears: "none", tail: "none", legs: 0.02, coat: 0x5d8450, belly: 0xc9d39a, dark: 0x15130f, gait: "hop" },
  marmot: { body: [0.09, 0.09, 0.14], stand: 0.11, head: [0.055, 0.05, 0.055], neck: [0.14, 0.05], snout: 0.025, ears: "round", tail: "stub", legs: 0.06, coat: 0x8a6a48, belly: 0xc9a77a, dark: 0x3a2d22, gait: "trot" },
  goat: { body: [0.13, 0.15, 0.3], stand: 0.55, head: [0.07, 0.08, 0.1], neck: [0.32, 0.2], snout: 0.06, ears: "horn", tail: "stub", legs: 0.45, coat: 0xe9e2d2, belly: 0xd9cfbd, dark: 0x3a3530, gait: "trot" },
  deer: { body: [0.14, 0.15, 0.36], stand: 0.78, head: [0.07, 0.07, 0.11], neck: [0.4, 0.34], snout: 0.08, ears: "point", tail: "scut", legs: 0.7, coat: 0x9a6a42, belly: 0xe9dcc6, dark: 0x2c2018, gait: "trot", mark: "spots" },
  lynx: { body: [0.13, 0.15, 0.32], stand: 0.42, head: [0.11, 0.1, 0.1], neck: [0.33, 0.12], snout: 0.04, ears: "tuft", tail: "stub", legs: 0.36, coat: 0xb89a6a, belly: 0xe9dcc6, dark: 0x3a2d22, gait: "trot", mark: "spots" },
};

const PLUMAGE: Partial<Record<CritterKind, Plumage>> = {
  parrot: { back: 0x3f9a4a, wing: 0x2f5fa8, front: 0x6fbf5a, bib: 0xd9453a, beak: 0x2c2d31, size: 2.2 },
  duck: { back: 0x8a6a48, wing: 0x4f5a6a, front: 0xb8a37a, bib: 0x2f6f4a, beak: 0xe3b23a, size: 2.6 },
  duckling: { back: 0xd9c35a, wing: 0xc9a83a, front: 0xf3e3a0, bib: 0xf3e3a0, beak: 0xd98a3a, size: 1.2 },
};

/** The big bird: dark, broad, and bigger than anything else with feathers. */
const BIG_BIRD: Plumage = { back: 0x4a3a2c, wing: 0x2c2018, front: 0x6b5140, bib: 0xe9e2d2, beak: 0xe3b23a, size: 9 };

class BeastView {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs: THREE.Object3D[] = [];
  private readonly lids: THREE.Mesh[] = [];
  private tail: THREE.Object3D | null = null;
  private time = 0;
  private walk = 0;

  constructor(private readonly critter: Critter, private readonly build: Build) {
    const coat = new THREE.MeshStandardMaterial({ color: critter.spec.tint ?? build.coat, roughness: 0.95, flatShading: true });
    const belly = new THREE.MeshStandardMaterial({ color: build.belly, roughness: 0.95, flatShading: true });
    const dark = new THREE.MeshStandardMaterial({ color: build.dark, roughness: 0.7, flatShading: true });
    const eye = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.3 });
    const ball = new THREE.IcosahedronGeometry(1, 1);
    const part = (parent: THREE.Object3D, material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(ball, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const [bw, bh, bl] = build.body;
    this.body.position.y = build.stand;
    part(this.body, coat, 0, 0, 0, bw, bh, bl);
    part(this.body, belly, 0, -bh * 0.35, 0.02, bw * 0.85, bh * 0.7, bl * 0.85);
    if (build.mark === "shell") {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: build.coat, roughness: 0.6, flatShading: true }));
      shell.scale.set(bw * 1.15, bh * 1.9, bl * 1.1);
      shell.position.y = -bh * 0.3;
      shell.castShadow = true;
      this.body.add(shell);
      for (const [x, z] of [[0, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]] as const) part(this.body, belly, x * bw * 0.7, bh * 1.35 - Math.hypot(x, z) * bh * 0.6, z * bl * 0.7, bw * 0.22, bh * 0.08, bl * 0.2);
    }
    if (build.mark === "spines") {
      const spines = new THREE.MeshStandardMaterial({ color: 0x3a2d22, roughness: 1, flatShading: true });
      for (let index = 0; index < 22; index += 1) {
        const a = (index / 22) * Math.PI * 2;
        const ring = index % 2 ? 0.55 : 0.85;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 4), spines);
        cone.position.set(Math.sin(a) * bw * ring, bh * (1.05 - ring * 0.4), Math.cos(a) * bl * ring * 0.9 - 0.01);
        cone.lookAt(cone.position.clone().multiplyScalar(3).setY(cone.position.y + 0.1));
        cone.rotateX(Math.PI / 2);
        this.body.add(cone);
      }
    }
    if (build.mark === "spots") for (let index = 0; index < 9; index += 1) part(this.body, dark, ((index % 3) - 1) * bw * 0.75, bh * 0.55 + (index % 2) * bh * 0.2, ((Math.floor(index / 3)) - 1) * bl * 0.55, bw * 0.12, bh * 0.08, bl * 0.07);

    // The head, on its neck, looking along +z.
    const [hw, hh, hl] = build.head;
    this.head.position.set(0, build.neck[1], build.neck[0]);
    part(this.head, coat, 0, 0, 0, hw, hh, hl);
    if (build.snout > 0) {
      part(this.head, belly, 0, -hh * 0.35, hl * 0.75, hw * 0.45, hh * 0.45, build.snout);
      part(this.head, dark, 0, -hh * 0.2, hl * 0.75 + build.snout * 0.95, hw * 0.13, hw * 0.1, hw * 0.1);
    }
    if (build.mark === "stripe") {
      part(this.head, belly, 0, hh * 0.55, hl * 0.2, hw * 0.25, hh * 0.5, hl * 1.05);
      for (const side of [-1, 1]) part(this.head, belly, side * hw * 0.7, -hh * 0.1, hl * 0.2, hw * 0.25, hh * 0.6, hl * 0.9);
    }
    for (const side of [-1, 1]) {
      part(this.head, eye, side * hw * 0.62, hh * 0.25, hl * 0.62, hw * 0.13, hw * 0.13, hw * 0.1);
      // An eyelid, which comes down when it blinks.
      const lid = part(this.head, coat, side * hw * 0.62, hh * 0.32, hl * 0.66, hw * 0.16, hw * 0.06, hw * 0.12);
      lid.visible = false;
      this.lids.push(lid);
      switch (build.ears) {
        case "long":
          part(this.head, coat, side * hw * 0.4, hh * 2.0, -hl * 0.3, hw * 0.22, hh * 1.5, hw * 0.12);
          break;
        case "point":
          part(this.head, coat, side * hw * 0.6, hh * 1.15, -hl * 0.1, hw * 0.25, hh * 0.6, hw * 0.12);
          break;
        case "tuft":
          part(this.head, coat, side * hw * 0.6, hh * 1.05, -hl * 0.1, hw * 0.25, hh * 0.5, hw * 0.12);
          part(this.head, dark, side * hw * 0.62, hh * 1.6, -hl * 0.1, hw * 0.05, hh * 0.3, hw * 0.05);
          // The ruff round its face.
          part(this.head, belly, side * hw * 0.9, -hh * 0.45, 0, hw * 0.35, hh * 0.55, hl * 0.55);
          break;
        case "round":
          part(this.head, dark, side * hw * 0.65, hh * 0.85, -hl * 0.2, hw * 0.2, hw * 0.2, hw * 0.1);
          break;
        case "flop":
          part(this.head, dark, side * hw * 0.95, hh * 0.1, -hl * 0.2, hw * 0.2, hh * 0.8, hw * 0.25);
          break;
        case "horn": {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(hw * 0.18, hh * 2.2, 6), dark);
          horn.position.set(side * hw * 0.45, hh * 1.4, -hl * 0.4);
          horn.rotation.x = -0.6;
          this.head.add(horn);
          part(this.head, coat, side * hw * 1.0, hh * 0.3, -hl * 0.2, hw * 0.35, hw * 0.12, hw * 0.15);
          break;
        }
        default:
          break;
      }
    }
    if (build.ears === "horn") part(this.head, belly, 0, -hh * 1.1, hl * 0.6, hw * 0.15, hh * 0.45, hw * 0.12);
    this.body.add(this.head);

    switch (build.tail) {
      case "scut":
        this.tail = part(this.body, belly, 0, bh * 0.4, -bl * 1.0, bw * 0.3, bw * 0.3, bw * 0.3);
        break;
      case "brush": {
        const tail = new THREE.Group();
        tail.position.set(0, bh * 0.3, -bl * 0.95);
        part(tail, coat, 0, -bh * 0.4, -bl * 0.55, bw * 0.38, bw * 0.38, bl * 0.65);
        part(tail, belly, 0, -bh * 0.55, -bl * 1.15, bw * 0.28, bw * 0.28, bl * 0.18);
        tail.rotation.x = 0.35;
        this.body.add(tail);
        this.tail = tail;
        break;
      }
      case "stub":
        this.tail = part(this.body, dark, 0, bh * 0.45, -bl * 1.0, bw * 0.2, bw * 0.25, bw * 0.3);
        break;
      default:
        break;
    }
    const length = build.legs;
    if (length > 0) {
      for (const [x, z] of [[-bw * 0.6, bl * 0.6], [bw * 0.6, bl * 0.6], [-bw * 0.6, -bl * 0.6], [bw * 0.6, -bl * 0.6]] as const) {
        const hip = new THREE.Group();
        hip.position.set(x, build.stand, z);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(bw * 0.22, bw * 0.18, length + bh * 0.4, 6), coat);
        leg.position.y = -(length + bh * 0.4) / 2;
        leg.castShadow = true;
        hip.add(leg);
        const foot = new THREE.Mesh(ball, dark);
        foot.scale.set(bw * 0.22, bw * 0.12, bw * 0.28);
        foot.position.set(0, -(length + bh * 0.4) + bw * 0.1, bw * 0.08);
        hip.add(foot);
        this.group.add(hip);
        this.legs.push(hip);
      }
    }
    this.group.add(this.body);
    this.group.traverse((object) => (object.userData.noAO = true));
  }

  update(dt: number): void {
    const critter = this.critter;
    this.time += dt;
    this.group.visible = !critter.gone;
    this.group.position.copy(critter.position);
    this.group.rotation.y = critter.heading;
    this.group.scale.setScalar(critter.size);
    const build = this.build;
    const moving = Math.min(1, critter.speed / Math.max(0.05, critter.pace));
    this.walk += dt * critter.speed * (build.gait === "hop" ? 9 : 16) / Math.max(0.3, build.legs + build.stand) * 0.25;
    const swing = Math.sin(this.walk * Math.PI * 2);
    const bob = build.gait === "hop" ? Math.max(0, swing) * build.stand * 0.9 * moving : Math.abs(swing) * build.stand * 0.04 * moving;
    this.body.position.y = build.stand + bob;
    this.legs.forEach((leg, index) => {
      leg.position.y = build.stand + bob * (build.gait === "hop" ? 1 : 0);
      const phase = build.gait === "hop" ? (index < 2 ? 1 : -1) : index === 0 || index === 3 ? 1 : -1;
      leg.rotation.x = swing * phase * 0.5 * moving;
    });
    // Head up and still when it has its eye on something; about its own business otherwise.
    const alert = critter.alert;
    this.head.rotation.x = damp(this.head.rotation.x, (1 - alert) * (moving > 0.2 ? 0.1 : 0.35 + Math.sin(this.time * 0.7) * 0.15) - alert * 0.25, 6, dt);
    this.head.rotation.y = (1 - alert) * Math.sin(this.time * 0.43 + critter.id.length) * 0.4 * (1 - moving);
    if (this.tail) this.tail.rotation.y = Math.sin(this.time * (moving > 0.2 ? 7 : 2)) * 0.25;
    // A marmot that has seen something sits right up.
    if (critter.kind === "marmot") this.body.rotation.x = -1.0 * alert * (1 - moving);
    for (const lid of this.lids) lid.visible = critter.blinking;
  }
}

/** A bird as the bird picture wants it: the critter's own position and heading, and whether it is going anywhere. */
class Perched implements BirdLike {
  state: "flying" | "perched" | "caught" | "away" = "perched";
  readonly velocity = new THREE.Vector3();
  heading = 0;
  peck = 0;
  private readonly last = new THREE.Vector3();
  constructor(private readonly critter: Critter) {
    this.last.copy(critter.position);
  }
  get position(): THREE.Vector3 {
    return this.critter.position;
  }
  update(dt: number): void {
    const critter = this.critter;
    this.velocity.subVectors(critter.position, this.last).multiplyScalar(1 / Math.max(dt, 1e-4));
    this.last.copy(critter.position);
    this.heading = critter.heading;
    this.state = critter.gone ? "away" : critter.spec.flies && critter.speed > 0.3 ? "flying" : "perched";
    this.peck = critter.kind === "parrot" ? 0 : Math.max(0, Math.sin(Date.now() * 0.001 + critter.id.length) - 0.6);
  }
}

export class CritterViews {
  readonly group = new THREE.Group();
  private readonly beasts: BeastView[] = [];
  private readonly birds: { bird: Perched; view: BirdView }[] = [];
  private readonly raptors: { raptor: Raptor; view: BirdView; shadow: THREE.Mesh }[] = [];

  constructor(critters: readonly Critter[], raptors: readonly Raptor[]) {
    for (const critter of critters) {
      const build = BUILDS[critter.kind];
      const plumage = PLUMAGE[critter.kind];
      if (build) {
        const view = new BeastView(critter, build);
        this.beasts.push(view);
        this.group.add(view.group);
      } else if (plumage) {
        const view = new BirdView(plumage);
        this.birds.push({ bird: new Perched(critter), view });
        this.group.add(view.group);
      }
    }
    for (const raptor of raptors) {
      const view = new BirdView(BIG_BIRD);
      const shadow = new THREE.Mesh(
        new THREE.CircleGeometry(1, 24),
        new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(1.3, 0.55, 1);
      shadow.renderOrder = 3;
      shadow.userData.noAO = true;
      this.raptors.push({ raptor, view, shadow });
      this.group.add(view.group, shadow);
    }
  }

  update(dt: number): void {
    for (const beast of this.beasts) beast.update(dt);
    for (const { bird, view } of this.birds) {
      bird.update(dt);
      view.update(bird, dt);
    }
    for (const { raptor, view, shadow } of this.raptors) {
      view.update(raptor, dt);
      shadow.visible = raptor.shadow.y > -50;
      shadow.position.copy(raptor.shadow);
      shadow.rotation.z = raptor.heading;
    }
  }
}
