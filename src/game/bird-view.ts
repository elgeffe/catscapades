import * as THREE from "three";
import { BirdModel } from "../beasts/bird-model";
import { BIRDS, type BirdName } from "../beasts/birds";
import type { BirdLike } from "../cast/flock";
import { clamp, clamp01, damp, drift, smoothstep } from "../core/math";

/**
 * A bird as it is seen: which way up it is, what its wings are doing, and
 * where its head is. On the ground it stands on two thin legs and puts its
 * head down; in the air its wings go; under a pair of paws it is flat and
 * very still. The bird itself is made in `src/beasts/bird-model.ts`.
 */

/** Beats a second, for a bird a third of a metre long. A big one is slower. */
const BEAT = 5.2;

export class BirdView {
  readonly group = new THREE.Group();
  private readonly model: BirdModel;
  private readonly seed: number;
  private static made = 0;
  private readonly turnNeck: number;
  private size = 0;
  private time = 0;
  private pitch = 0;
  private spread = 0;
  private stroke = 0;
  private stepped = 0;
  private effort = 1;
  private readonly bodyHeight: number;

  constructor(name: BirdName = "robin") {
    this.model = new BirdModel(BIRDS[name]);
    this.group.add(this.model.group);
    this.group.visible = false;
    this.seed = BirdView.made++ % 17;
    this.time = this.seed * 1.7;
    this.bodyHeight = this.model.body.position.y;
    const [root, , top] = [this.model.plan.neck[0], 0, this.model.plan.neck[this.model.plan.neck.length - 1]];
    // How upright the neck is: a long one has further to go to reach the ground.
    this.turnNeck = root && top ? 0.7 + (top[0] - root[0]) * 4 : 1;
  }

  /** Brings the picture up to date. `fur` is how much of its down is drawn, 0..1. */
  update(bird: BirdLike, dt: number, fur = 1): void {
    this.time += dt;
    const { model, time } = this;
    const { plan } = model;
    const flying = bird.state === "flying";
    const caught = bird.state === "caught";
    const shown = bird.state !== "away";
    this.size = shown ? Math.min(1, this.size + dt / 0.15) : Math.max(0, this.size - dt / 0.2);
    this.group.visible = this.size > 0.01;
    if (!this.group.visible) return;
    model.setFur(fur);

    this.group.position.copy(bird.position);
    this.group.rotation.set(0, bird.heading, 0);
    this.group.scale.setScalar(this.size);
    const speed = Math.hypot(bird.velocity.x, bird.velocity.z);
    const pace = flying || caught ? 0 : clamp01(speed / plan.long / 0.8);
    this.stepped += (dt * speed) / plan.long * 1.7;
    const step = this.stepped * Math.PI * 2;

    // Nose down to the grass, level on the wing, and flat on its side under a paw.
    const peck = flying || caught ? 0 : bird.peck;
    const want = flying ? clamp(-Math.atan2(bird.velocity.y, Math.max(speed, 0.5)) * 0.6, -0.6, 0.6) + 0.12 : peck * 0.42;
    this.pitch = damp(this.pitch, want, 16, dt);
    const waddle = plan.gait === "waddle" ? Math.sin(step) * 0.13 * pace : 0;
    const hop = plan.gait === "hop" ? Math.abs(Math.sin(step * 0.5)) * 0.12 * pace : 0;
    model.body.rotation.set(this.pitch, waddle * 0.6, caught ? 1.35 : waddle);
    model.body.position.y = caught ? 0.14 : flying ? this.bodyHeight * 0.8 : this.bodyHeight + hop - Math.sin(clamp01(peck) * Math.PI * 0.5) * 0.03;

    // The head keeps still in the air while the body goes on, and then catches up: that is what a pigeon's nod is.
    const nod = plan.gait === "walk" ? Math.asin(Math.sin(step * 2)) * 0.16 * pace : 0;
    const looking = flying || caught ? 0 : 1 - peck;
    model.neck.rotation.set(peck * this.turnNeck + nod + (flying ? 0.45 : 0) + drift(time * 0.5, this.seed) * 0.05 * looking, glance(time * 0.55, this.seed) * 0.35 * looking, 0);
    model.head.rotation.set(peck * 0.35 - nod - (flying ? 0.5 : 0) - this.pitch * (1 - peck) * 0.6 + Math.max(0, Math.sin(time * 13)) * 0.22 * smoothstep(0.7, 1, peck), glance(time * 0.8, this.seed + 4) * 0.5 * looking, glance(time * 0.7, this.seed + 8) * 0.22 * looking);
    model.blink(Math.pow(Math.max(0, Math.sin(time * 1.3 + this.seed)), 90));

    model.legs.forEach((leg, index) => {
      leg.visible = !flying && !caught;
      const phase = plan.gait === "hop" ? 0 : index * Math.PI;
      leg.rotation.x = -Math.sin(step + phase) * 0.55 * pace;
      leg.position.y = plan.leg.hip[0] + hop + Math.max(0, Math.cos(step + phase)) * 0.03 * pace;
    });

    this.spread = damp(this.spread, flying ? 1 : caught ? 0.5 : 0, 20, dt);
    // Climbing, it works; on the level a big one beats now and then and glides between.
    const climbing = clamp01(0.5 + bird.velocity.y * 0.5);
    const glides = smoothstep(0.35, 0.9, plan.long);
    this.effort = damp(this.effort, Math.max(climbing * (1 - glides * 0.4), 1 - glides * (0.55 + 0.45 * Math.sign(Math.sin(time * 0.9 + this.seed)))), 3, dt);
    this.stroke += dt * BEAT * Math.sqrt(0.33 / plan.long) * Math.PI * 2;
    const beat = flying ? Math.sin(this.stroke) * 0.85 * this.effort + 0.12 : caught ? Math.sin(time * 60) * 0.25 : 0;
    const late = flying ? Math.sin(this.stroke - 1.0) * 0.42 * this.effort + 0.04 : 0;
    const open = this.spread > 0.3;
    for (const wing of model.shut) wing.visible = !open;
    model.arms.forEach((arm, index) => {
      const side = index === 0 ? 1 : -1;
      arm.visible = open;
      arm.scale.setScalar(Math.max(0.001, this.spread));
      arm.rotation.set(-0.08, side * 0.06, side * beat);
      (model.hands[index] as THREE.Object3D).rotation.set(0, side * (0.1 + 0.18 * Math.max(0, -late)), side * late);
    });
    model.tail.scale.x = 1 + this.spread * 1.1;
    model.tail.rotation.x = (plan.tail?.tilt ?? 0) * (1 - 0.8 * this.spread) + (plan.gait === "hop" ? 0.16 * Math.pow(Math.max(0, Math.sin(time * 2.1 + this.seed)), 14) : 0);
  }
}

/** The way a bird looks about: one thing, held, and then quite another. */
function glance(time: number, seed: number): number {
  const at = Math.floor(time);
  const next = smoothstep(0, 0.14, time - at);
  return drift(at * 2.3, seed) * (1 - next) + drift((at + 1) * 2.3, seed) * next;
}
