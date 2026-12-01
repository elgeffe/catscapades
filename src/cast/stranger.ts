import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { angleDelta, clamp } from "../core/math";
import type { HumanMood } from "../human/human";
import { HumanBody, type Gesture } from "../human/human-body";
import type { HumanColours, HumanModel } from "../human/human-model";
import { inZone, type Post, type Zone } from "../world/level";
import type { Prop } from "../world/props";
import type { Paths } from "./paths";
import type { CastWorld } from "./world";

/**
 * A stranger: somebody who is not the cat's person and has their own
 * business. It is the person's body with a much smaller mind in it. A
 * stranger has somewhere they are (a post), perhaps a beat they walk, and
 * perhaps something that is theirs to mind; they see with their eyes and
 * not through walls, they can have their attention taken elsewhere, and
 * what they do about a cat is one or two things and no more.
 *
 * Everything particular to one of them (what the flower seller does the
 * fourth time) belongs to the scene of the place they are in, which tells
 * them where to go and what to say. This is only what they all have.
 */

export type StrangerPost = Post;

export interface StrangerSpec {
  readonly id: string;
  readonly colours: HumanColours;
  /** Where they are when they have nothing else to do; or the stops of the round they walk, in order. */
  readonly post: StrangerPost | readonly StrangerPost[];
  /** What is theirs. A cat they see in it is seen off, unless they have come to like it. */
  readonly guard?: Zone;
  /** How far they see, metres, and how far to either side of straight ahead, radians. */
  readonly sight?: number;
  readonly field?: number;
  /** How fast they walk, m/s. */
  readonly pace?: number;
  /** What they say to a cat that is on what is theirs. */
  readonly shoo?: readonly string[];
}

const WALK = 1.15;
const TURN = 4.2;
/** How near a cat has to be for flapping at it to mean anything, metres; and how long before they will do it again, seconds. */
const SHOO_REACH = 1.7;
const SHOO_REST = 3.2;
const EYES = 1.55;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();

export class Stranger {
  readonly id: string;
  readonly body: HumanBody;
  /** The picture of them, if there is one. */
  readonly model: HumanModel | null;
  /** True once they have decided the cat is all right: nothing of theirs is minded any more. */
  friendly = false;
  /** How much further than usual they see, as a multiple: more than 1 for somebody who has learned to watch. */
  wary = 1;
  /** True while they can see the player's cat. */
  seesCat = false;
  /** How many times they have seen the cat off. */
  shooed = 0;
  /** Seconds left with their attention on something else. They see nothing of the cat meanwhile. */
  distracted = 0;
  /** How they find their way back to where they belong, if a straight line will not do. */
  paths: Paths | null = null;
  /** Called once a step with themselves, for whatever the scene wants of them. */
  mind: ((stranger: Stranger, dt: number) => void) | null = null;

  private readonly posts: readonly StrangerPost[];
  private stop = 0;
  private waited = 0;
  /** Where they are walking to, nearest first, and what to do on getting there. */
  private readonly way: THREE.Vector3[] = [];
  private arrived: (() => void) | null = null;
  private pace: number;
  /** Something to turn towards while standing, and for how long. */
  private readonly facing = new THREE.Vector3();
  private faceFor = 0;
  private gestureFor = 0;
  private shooRest = 0;
  private talking = 0;
  private feeling = 0;
  private readonly capsule: RAPIER.RigidBody;
  private placed = false;
  /** True while they are away from their post on some errand of the scene's: the beat waits. */
  private errand = false;

  constructor(private readonly world: CastWorld, readonly spec: StrangerSpec, model: HumanModel | null = world.models?.human(spec.colours) ?? null) {
    this.id = spec.id;
    this.model = model;
    this.body = new HumanBody(model ?? undefined);
    this.posts = Array.isArray(spec.post) ? (spec.post as readonly StrangerPost[]) : [spec.post as StrangerPost];
    this.pace = spec.pace ?? WALK;
    const first = this.posts[0] as StrangerPost;
    this.body.place(first.position, first.yaw);
    this.settle(first, true);
    this.capsule = world.physics.addKinematic({ type: "capsule", halfHeight: 0.55, radius: 0.2 }, "human");
    this.moveCapsule();
  }

  get position(): THREE.Vector3 {
    return this.body.position;
  }

  get yaw(): number {
    return this.body.yaw;
  }

  /** The post they are at, or are making for. */
  get post(): StrangerPost {
    return this.posts[this.stop] as StrangerPost;
  }

  /** True while they are sat down where they belong. */
  get seated(): boolean {
    return this.body.seat !== null && this.body.sitting > 0.7;
  }

  /** True while they are walking somewhere, or away on an errand. */
  get busy(): boolean {
    return this.errand || this.way.length > 0;
  }

  /** Where their eyes are. */
  eyes(out: THREE.Vector3): THREE.Vector3 {
    return this.body.eyes(out);
  }

  /** Just over their head, where what they say is written. */
  crown(out: THREE.Vector3): THREE.Vector3 {
    this.body.crown(out);
    out.y += 0.14;
    return out;
  }

  say(text: string, mood: HumanMood = "calm"): void {
    // Their mouth goes for about as long as the words take, and their face says the rest for a little longer.
    this.talking = Math.min(3.2, 0.5 + text.length * 0.045);
    this.feeling = this.talking + 1.2;
    this.model?.setExpression(mood === "cross" ? "cross" : mood === "alarmed" ? "surprised" : mood === "fond" ? "pleased" : "neutral");
    this.world.say(text, mood, this.crown(va));
  }

  /** Does something with their hands for a while. */
  gesture(gesture: Gesture, seconds: number, at?: THREE.Vector3): void {
    this.body.gesture = gesture;
    if (at) this.body.reach.copy(at);
    this.gestureFor = seconds;
  }

  /** Turns to look at something for a while. Their eyes are off whatever else there is for as long. */
  lookAt(point: THREE.Vector3, seconds: number, distracting = true): void {
    this.facing.copy(point);
    this.faceFor = seconds;
    if (distracting) this.distracted = Math.max(this.distracted, seconds);
  }

  /**
   * Sends them somewhere, by way of the points given, in straight lines: the
   * scene knows which lines are clear. They get up first if they are sat.
   * Until `release`, they do not go back to their beat.
   */
  walkTo(points: THREE.Vector3 | readonly THREE.Vector3[], then: (() => void) | null = null, pace: number = this.spec.pace ?? WALK): void {
    this.way.length = 0;
    for (const point of Array.isArray(points) ? (points as readonly THREE.Vector3[]) : [points as THREE.Vector3]) this.way.push(point.clone());
    this.arrived = then;
    this.pace = pace;
    this.errand = true;
    this.body.seat = null;
  }

  /** Stops them where they are. */
  halt(): void {
    this.way.length = 0;
    this.arrived = null;
  }

  /** Lets them go back to where they belong, and to their beat if they have one. */
  release(): void {
    if (!this.errand) return;
    const post = this.post;
    this.way.length = 0;
    this.way.push(...this.routeTo(post.position));
    this.pace = this.spec.pace ?? WALK;
    this.arrived = () => {
      this.errand = false;
      this.settle(post, false);
    };
  }

  /** Goes to `from`, puts `prop` back where it came from, and goes home. */
  tidy(prop: Prop, from: THREE.Vector3, then: (() => void) | null = null): void {
    this.walkTo(from, () => {
      this.gesture("place", 1.1, prop.home);
      this.world.props.place(prop, prop.home, prop.homeYaw);
      then?.();
      this.release();
    });
  }

  /** Whether they could see something at `point` just now: near enough, in front of them, and nothing in the way. */
  sees(point: THREE.Vector3): boolean {
    if (this.distracted > 0) return false;
    const eyes = this.eyes(va);
    const dx = point.x - eyes.x;
    const dz = point.z - eyes.z;
    const flat = Math.hypot(dx, dz);
    const range = (this.spec.sight ?? 6) * this.wary;
    if (flat > range) return false;
    // Anything right under their nose is seen whichever way they face.
    if (flat > 0.9 && Math.abs(angleDelta(this.body.yaw, Math.atan2(dx, dz))) > (this.spec.field ?? 1.25)) return false;
    const to = vb.set(dx, point.y - eyes.y, dz);
    const distance = to.length();
    if (distance < 0.3) return true;
    to.multiplyScalar(1 / distance);
    return this.world.physics.raycast(eyes, to, distance, "solid") >= distance - 0.12;
  }

  update(dt: number): void {
    const body = this.body;
    const cat = this.world.player;
    this.distracted = Math.max(0, this.distracted - dt);
    this.shooRest = Math.max(0, this.shooRest - dt);
    this.seesCat = this.sees(cat.centre);

    if (this.gestureFor > 0) {
      this.gestureFor -= dt;
      if (this.gestureFor <= 0) body.gesture = this.seated ? "lap" : "swing";
    }
    this.mind?.(this, dt);
    this.minding();

    const target = this.way[0];
    if (target && body.sitting < 0.25) {
      const dx = target.x - body.position.x;
      const dz = target.z - body.position.z;
      const distance = Math.hypot(dx, dz);
      const step = this.pace * dt;
      if (distance <= Math.max(step, 0.04)) {
        body.position.x = target.x;
        body.position.z = target.z;
        this.way.shift();
        if (this.way.length === 0) {
          body.speed = 0;
          const then = this.arrived;
          this.arrived = null;
          then?.();
        }
      } else {
        const heading = Math.atan2(dx, dz);
        const off = angleDelta(body.yaw, heading);
        body.yaw += clamp(off, -TURN * dt, TURN * dt);
        // Round to face the way first, and then off.
        const going = Math.abs(off) < 0.9 ? this.pace : 0;
        body.speed = going;
        body.position.x += (dx / distance) * going * dt;
        body.position.z += (dz / distance) * going * dt;
      }
    } else {
      body.speed = 0;
      if (this.faceFor > 0) {
        this.faceFor -= dt;
        if (!body.seat) {
          const off = angleDelta(body.yaw, Math.atan2(this.facing.x - body.position.x, this.facing.z - body.position.z));
          body.yaw += clamp(off, -TURN * dt, TURN * dt);
        }
        body.lookAt = this.facing;
      } else {
        body.lookAt = null;
        if (!this.errand && !body.seat) {
          const off = angleDelta(body.yaw, this.post.yaw);
          body.yaw += clamp(off, -TURN * dt, TURN * dt);
        }
      }
      if (!this.errand && this.posts.length > 1) this.round(dt);
    }
    body.update(dt);
    const model = this.model;
    if (model) {
      this.talking = Math.max(0, this.talking - dt);
      model.speaking = this.talking > 0;
      if (this.feeling > 0) {
        this.feeling -= dt;
        if (this.feeling <= 0) model.setExpression("neutral");
      }
      model.update(dt);
    }
    this.moveCapsule();
  }

  /** Sees a cat off what is theirs. */
  private minding(): void {
    const guard = this.spec.guard;
    if (!guard || this.friendly || this.shooRest > 0 || !this.seesCat) return;
    const cat = this.world.player;
    if (cat.airborne || !inZone(guard, cat.centre)) return;
    const from = this.body.position;
    const near = Math.hypot(cat.centre.x - from.x, cat.centre.z - from.z);
    this.shooRest = SHOO_REST;
    this.lookAt(cat.centre, 1.6, false);
    this.gesture("shoo", 1.4, cat.centre);
    const lines = this.spec.shoo ?? ["Shoo!", "Off! Go on!", "Not on there!"];
    this.say(lines[this.shooed % lines.length] as string, "cross");
    this.shooed += 1;
    if (near < SHOO_REACH) this.world.startleCat(from.x, from.z);
    this.world.tell(`shoo:${this.id}`, from);
  }

  /** Walks their beat: stays where they are for as long as that stop asks, and then goes on to the next. */
  private round(dt: number): void {
    this.waited += dt;
    if (this.waited < (this.post.wait ?? 6)) return;
    this.waited = 0;
    this.stop = (this.stop + 1) % this.posts.length;
    const next = this.post;
    this.body.seat = null;
    this.way.length = 0;
    this.way.push(...this.routeTo(next.position));
    this.pace = this.spec.pace ?? WALK;
    this.arrived = () => this.settle(next, false);
  }

  private routeTo(point: THREE.Vector3): THREE.Vector3[] {
    return this.paths ? this.paths.route(this.body.position, point) : [point.clone()];
  }

  /** Takes up a post: turned the right way, and sat down if it is somewhere to sit. */
  private settle(post: StrangerPost, now: boolean): void {
    const body = this.body;
    if (post.seat !== undefined) {
      body.seat = {
        position: new THREE.Vector3(post.position.x - Math.sin(post.yaw) * 0.24, post.seat, post.position.z - Math.cos(post.yaw) * 0.24),
        yaw: post.yaw,
      };
      body.yaw = post.yaw;
      if (now) body.sitting = 1;
      if (this.gestureFor <= 0) body.gesture = "lap";
    } else {
      body.seat = null;
      if (now) body.yaw = post.yaw;
    }
    body.update(0);
  }

  private moveCapsule(): void {
    const body = this.body;
    va.set(body.position.x, body.position.y + 0.76, body.position.z);
    this.world.physics.moveKinematic(this.capsule, va, 0, !this.placed);
    this.placed = true;
  }
}

/** The eye height of somebody standing, for whoever needs to guess at it before they are built. */
export const EYE_HEIGHT = EYES;
