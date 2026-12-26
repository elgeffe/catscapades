import * as THREE from "three";
import { BeastModel } from "../beasts/beast-model";
import { BeastRig } from "../beasts/beast-rig";
import { beastPlan } from "../beasts/kinds";
import type { BirdName } from "../beasts/birds";
import type { BeastPlan } from "../beasts/plan";
import type { Critter, CritterKind } from "../cast/critter";
import type { BirdLike } from "../cast/flock";
import type { Raptor } from "../cast/raptor";
import { lerp, smoothstep } from "../core/math";
import { BirdView } from "./bird-view";

/**
 * The other animals as they are seen: rabbits, a tortoise, a dog, a fox, a
 * badger, a hedgehog, frogs, marmots, goats, deer and a lynx, whose bodies
 * and the way they move are in `src/beasts`. The birds among them are the
 * garden bird in other feathers. Nothing here decides
 * anything: each is drawn where its `Critter` says it is.
 */

const BIRD_KINDS: Partial<Record<CritterKind, BirdName>> = { parrot: "parrot", duck: "duck", duckling: "duckling" };

/** How much of an animal's fur is worth drawing from a distance, metres: from across a field nobody can see the hairs. */
export function thinned(distance: number): number {
  return lerp(1, 0.3, smoothstep(4, 14, distance));
}

/** One of the animals on four legs: its body, and what moves it. */
class BeastView {
  readonly model: BeastModel;
  /** Which coat it has on. */
  readonly coat: string;
  private readonly rig: BeastRig;

  constructor(private readonly critter: Critter, seed: number) {
    const { kind } = critter;
    const { tint } = critter.spec;
    this.coat = `${kind}:${tint ?? ""}`;
    this.model = new BeastModel(this.coat, () => beastPlan(kind, tint) as BeastPlan);
    this.rig = new BeastRig(this.model, seed);
    this.model.group.scale.setScalar(critter.size);
  }

  /** How far it is from somewhere, metres; no distance at all if it is not to be seen. */
  from(eye: THREE.Vector3): number {
    return this.critter.gone ? Infinity : this.critter.position.distanceTo(eye);
  }

  update(dt: number, fur: number): void {
    const critter = this.critter;
    const group = this.model.group;
    group.visible = !critter.gone;
    if (critter.gone) return;
    group.position.copy(critter.position);
    group.rotation.y = critter.heading;
    this.model.setFur(fur);
    // A small one has further to go for its size.
    this.rig.update({ speed: critter.speed / critter.size, pace: critter.pace / critter.size, alert: critter.alert, blinking: critter.blinking, carrying: critter.carrying !== null }, dt);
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
  private readonly nearest = new Map<string, number>();
  private readonly birds: { bird: Perched; view: BirdView }[] = [];
  private readonly raptors: { raptor: Raptor; view: BirdView; shadow: THREE.Mesh }[] = [];

  constructor(critters: readonly Critter[], raptors: readonly Raptor[]) {
    for (const critter of critters) {
      const bird = BIRD_KINDS[critter.kind];
      if (!bird) {
        const view = new BeastView(critter, this.beasts.length + 1);
        this.beasts.push(view);
        this.group.add(view.model.group);
      } else {
        const view = new BirdView(bird);
        this.birds.push({ bird: new Perched(critter), view });
        this.group.add(view.group);
      }
    }
    for (const raptor of raptors) {
      const view = new BirdView("eagle");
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

  /** `fur` is how much of their fur is drawn, 0..1, on one that is near `eye`. */
  update(dt: number, fur: number, eye?: THREE.Vector3): void {
    // Those of a kind wear the same coat, so it is as thick on all of them as the nearest of them needs.
    const { nearest } = this;
    nearest.clear();
    if (eye) for (const beast of this.beasts) nearest.set(beast.coat, Math.min(nearest.get(beast.coat) ?? Infinity, beast.from(eye)));
    for (const beast of this.beasts) beast.update(dt, fur * thinned(nearest.get(beast.coat) ?? 0));
    for (const { bird, view } of this.birds) {
      bird.update(dt);
      view.update(bird, dt, fur);
    }
    for (const { raptor, view, shadow } of this.raptors) {
      view.update(raptor, dt, fur);
      shadow.visible = raptor.shadow.y > -50;
      shadow.position.copy(raptor.shadow);
      shadow.rotation.z = raptor.heading;
    }
  }
}
