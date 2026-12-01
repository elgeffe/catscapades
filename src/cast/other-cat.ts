import * as THREE from "three";
import type { CatBuild } from "../cat/anatomy";
import { Cat } from "../cat/cat";
import type { CatModel } from "../cat/cat-model";
import { CatController, createCommand, type CatCommand, type Posture } from "../cat/controller";
import { angleDelta, clamp01 } from "../core/math";
import { inZone, type Zone } from "../world/level";
import type { CastWorld } from "./world";

/**
 * Another cat. It is the same animal as the player's, with another coat and
 * another build: the same bones, the same legs finding the same ground. All
 * that is different is who is steering.
 *
 * What it is for is the standoff. Two cats that meet stop, some way apart,
 * and what the player's cat does next settles it:
 *
 *   - it holds the stare and makes itself big, and the other's nerve goes;
 *   - it sits, and shuts its eyes slowly, and the other may decide it is
 *     no trouble;
 *   - it turns tail, and the other has learned something about it.
 *
 * Which of those works depends on the other cat's temper. An `easy` cat
 * gives way to either. A `proud` one can be faced down but is only made
 * worse by being blinked at, unless it has been given a reason to think
 * better of the blinker. An `unmovable` one cannot be faced down at all.
 */

export type Temper = "easy" | "proud" | "unmovable";
/** How a meeting went, from the other cat's side: it was faced down, it was made a friend of, or it saw the player's cat off. */
export type Outcome = "faced" | "friends" | "fled";

export interface OtherCatSpec {
  readonly id: string;
  readonly coat: string;
  readonly build?: Partial<CatBuild>;
  /** Where it is when left alone, and how. */
  readonly home: { readonly position: THREE.Vector3; readonly yaw: number };
  readonly rest: Posture;
  /** Asleep there until something wakes it. */
  readonly asleep?: boolean;
  readonly temper: Temper;
  /** How long it holds out against a cat that is making itself big, as a multiple of the usual few seconds. */
  readonly nerve?: number;
  /** What it thinks is its own. It comes to meet a cat it sees there; without one, it meets whoever comes near. */
  readonly territory?: Zone;
  /** A round it walks when it has nothing better to do, and how long it stops at each point. */
  readonly beat?: readonly THREE.Vector3[];
  readonly pause?: number;
  /** Where it takes itself off to when it has been faced down. */
  readonly retreat?: THREE.Vector3;
  /** How things already stand between it and the player's cat, when a place is being carried on with and not begun. */
  readonly settled?: "faced" | "friends";
}

type State = "home" | "beat" | "meet" | "standoff" | "retreat" | "sulk" | "chase" | "lead" | "friend";

/** How near it has to be to wake a sleeping cat, metres; how near two cats come before they stop; and how far off one has to get to have left. */
const WAKE = 1.5;
const MEET = 3.4;
const APART = 1.5;
const LEFT = 5.2;
/** How far to one side of dead ahead a cat can be looking and still be looking at the other, radians. */
const FACING = 0.85;
/** How fast nerve goes under a stare with the coat up, and under a plain one, per second; and how fast a slow blink warms things. */
const STARE_BIG = 0.3;
const STARE = 0.045;
const WARM = 0.5;
/** How long it chases a cat that has turned tail, seconds, and how long before it will bother with it again. */
const CHASE = 2.2;
const REST = 5;
/** How far behind the cat it is showing the way to may fall before it waits, metres. */
const FOLLOWED = 3;

const va = new THREE.Vector3();
const vb = new THREE.Vector3();

export class OtherCat {
  readonly id: string;
  readonly cat: Cat;
  readonly controller: CatController;
  readonly model: CatModel | null;
  state: State = "home";
  /** How it went the last time it and the player's cat settled anything; null until they have. */
  outcome: Outcome | null = null;
  /** What it has left to hold out with, 1 down to 0; and how far it has come round to the other cat, 0 up to 1. */
  nerve = 1;
  warmth = 0;
  /** True once it has been given a reason to think well of the player's cat: a proud one will then take a slow blink. */
  softened = false;
  awake: boolean;
  /** How many times it has seen the player's cat off. Each one makes it surer of itself. */
  wins = 0;

  private readonly command: CatCommand = createCommand();
  private readonly spec: OtherCatSpec;
  private stop = 0;
  private waited = 0;
  private timer = 0;
  private rest = 0;
  private turnedTail = 0;
  private route: readonly THREE.Vector3[] = [];
  private routeAt = 0;
  private ledTo: (() => void) | null = null;
  private sitWait = 0;
  /** True while it is going somewhere at a run, and not showing anybody the way. */
  private rushing = false;

  constructor(private readonly world: CastWorld, spec: OtherCatSpec) {
    this.spec = spec;
    this.id = spec.id;
    this.model = world.models?.cat(spec.coat, spec.build ?? {}) ?? null;
    this.cat = new Cat(world.physics.environment, { model: this.model ?? undefined, seed: 977 + spec.id.length * 131 });
    this.cat.place(spec.home.position, spec.home.yaw);
    this.controller = new CatController(this.cat, {});
    // What it does with itself is decided here, and not by how long it has been left alone.
    this.controller.autoRest = false;
    this.awake = !spec.asleep;
    this.state = spec.beat && this.awake ? "beat" : "home";
    if (spec.settled) {
      // Nothing is said about it: it was said the first time.
      this.outcome = spec.settled;
      this.softened = spec.settled === "friends";
      this.awake = true;
      this.state = spec.settled === "friends" ? "friend" : "retreat";
      if (spec.settled === "faced" && spec.retreat) this.cat.place(spec.retreat, spec.home.yaw);
    }
  }

  get position(): THREE.Vector3 {
    return this.cat.locomotion.chest;
  }

  /** True while the two of them are stopped, looking at each other, with nothing settled. */
  get standing(): boolean {
    return this.state === "standoff";
  }

  /** Gives it a reason to think well of the player's cat. Something that was already going on between them is over. */
  soften(): void {
    this.softened = true;
    if (this.state === "standoff" || this.state === "meet" || this.state === "chase") this.settle("friends");
  }

  /** Makes a friend of it there and then, whatever it was doing: it has been brought something. */
  befriend(): void {
    this.softened = true;
    this.awake = true;
    if (this.outcome !== "friends") this.settle("friends");
  }

  /**
   * Shows the player's cat the way: along `route`, waiting whenever it is
   * not being followed, and sitting down at the end of it.
   */
  lead(route: readonly THREE.Vector3[], then: (() => void) | null = null): void {
    this.rushing = false;
    this.route = route;
    this.routeAt = 0;
    this.ledTo = then;
    this.state = "lead";
    this.awake = true;
  }

  /**
   * Sends it along `route` at a run, waiting for nobody, and home again
   * afterwards: a cat that has somewhere to be, or somebody to go for.
   */
  rush(route: readonly THREE.Vector3[], then: (() => void) | null = null): void {
    this.route = route;
    this.routeAt = 0;
    this.ledTo = then;
    this.state = "lead";
    this.awake = true;
    this.rushing = true;
  }

  /** True while it is on its way somewhere at a run. */
  get running(): boolean {
    return this.state === "lead" && this.rushing;
  }

  update(dt: number): void {
    const world = this.world;
    const player = world.player;
    const controller = this.controller;
    const locomotion = this.cat.locomotion;
    const command = this.command;
    command.moveX = 0;
    command.moveZ = 0;
    command.sprint = false;
    command.sit = false;
    command.puff = false;
    command.blink = false;
    command.meow = false;
    controller.face = null;
    this.rest = Math.max(0, this.rest - dt);
    this.sitWait = Math.max(0, this.sitWait - dt);

    const here = locomotion.chest;
    const dx = player.chest.x - here.x;
    const dz = player.chest.z - here.z;
    const apart = Math.hypot(dx, dz);
    const level = Math.abs(player.chest.y - here.y) < 0.9;
    const toPlayer = Math.atan2(dx, dz);
    // The player's cat is looking at this one if this one is more or less in front of its nose.
    const stared = apart > 0.05 && Math.abs(angleDelta(player.yaw, Math.atan2(-dx, -dz))) < FACING;

    if (!this.awake) {
      controller.lids = 1;
      if ((apart < WAKE && level && !player.sneaking) || (player.meowed && apart < 4.5)) {
        this.awake = true;
        world.tell(`woke:${this.id}`, here);
      }
    } else controller.lids = 0;

    switch (this.state) {
      case "home": {
        this.goTo(this.spec.home.position, 0.5);
        if (this.at(this.spec.home.position)) {
          controller.face = this.spec.home.yaw;
          this.want(this.spec.rest);
        }
        if (this.mayMeet(apart, level)) this.state = "meet";
        break;
      }
      case "beat": {
        const beat = this.spec.beat as readonly THREE.Vector3[];
        const to = beat[this.stop % beat.length] as THREE.Vector3;
        if (this.at(to)) {
          this.want("sit");
          this.waited += dt;
          if (this.waited > (this.spec.pause ?? 5)) {
            this.waited = 0;
            this.stop += 1;
          }
        } else this.goTo(to, 0.5);
        if (this.mayMeet(apart, level)) this.state = "meet";
        break;
      }
      case "meet": {
        // Up, and towards it, and then no nearer.
        this.want("stand");
        if (apart > LEFT + 1 || !level) {
          this.state = this.spec.beat ? "beat" : "home";
          break;
        }
        if (apart > APART + 0.6) this.goTo(player.chest, 0.5);
        else {
          controller.face = toPlayer;
          this.state = "standoff";
          this.nerve = 1;
          this.warmth = 0;
          this.timer = 0;
          this.turnedTail = 0;
          world.tell(`standoff:begin:${this.id}`, here);
        }
        break;
      }
      case "standoff": {
        this.want("stand");
        controller.face = toPlayer;
        this.timer += dt;
        const temper = this.spec.temper;
        const hold = (this.spec.nerve ?? 1) * (1 + 0.2 * this.wins);
        const takesBlink = temper === "easy" || (temper === "proud" && this.softened);
        if (stared && player.blinking > 0.6 && player.posture !== "stand") {
          if (takesBlink) this.warmth = clamp01(this.warmth + WARM * dt);
          // A proud cat takes it for cheek, and is the surer of itself for it.
          else if (temper === "proud") this.nerve = Math.min(1, this.nerve + 0.12 * dt);
        } else if (stared && temper !== "unmovable") {
          this.nerve -= ((player.puffed > 0.6 ? STARE_BIG : player.posture === "stand" ? STARE : 0) * dt) / hold;
        }
        // It answers in kind: big for big, and its eyes go shut as it comes round.
        command.puff = this.warmth < 0.25 && (player.puffed > 0.4 || this.nerve < 0.8 || temper === "unmovable");
        command.blink = this.warmth > 0.45;
        // Something that cannot be faced down does not stand there for ever: it comes on.
        if (temper === "unmovable" && this.timer > 2.5 && apart > 0.7) this.goTo(player.chest, 0.4);
        // Turned away and going: that is that.
        const away = Math.abs(angleDelta(player.yaw, toPlayer)) < 1.0 && player.speed > 0.6;
        this.turnedTail = away ? this.turnedTail + dt : 0;
        if (this.warmth >= 1) this.settle("friends");
        else if (this.nerve <= 0) this.settle("faced");
        else if (apart > LEFT || this.turnedTail > 0.45 || (temper === "unmovable" && apart < 0.75)) this.settle("fled");
        break;
      }
      case "chase": {
        this.want("stand");
        this.timer -= dt;
        command.sprint = true;
        command.puff = true;
        this.goTo(player.chest, 1);
        const strayed = this.spec.territory ? !inZone(this.spec.territory, here) : here.distanceTo(this.spec.home.position) > 9;
        if (this.timer <= 0 || strayed || apart < 0.6) {
          this.state = this.spec.beat ? "beat" : "home";
          this.rest = REST;
        }
        break;
      }
      case "retreat": {
        this.want("stand");
        const to = this.spec.retreat ?? this.spec.home.position;
        this.goTo(to, 0.5);
        if (this.at(to)) this.state = "sulk";
        break;
      }
      case "sulk": {
        // Sat with its back to all of it.
        controller.face = toPlayer + Math.PI;
        this.want("sit");
        break;
      }
      case "lead": {
        this.want("stand");
        const to = this.route[this.routeAt];
        if (!to) {
          this.state = this.rushing ? "home" : "friend";
          this.rushing = false;
          const then = this.ledTo;
          this.ledTo = null;
          then?.();
          break;
        }
        if (this.at(to)) this.routeAt += 1;
        else if (this.rushing) {
          command.sprint = true;
          this.goTo(to, 1);
        }
        // It waits for a cat that has fallen behind, and not for one that has gone on ahead.
        else if (apart > FOLLOWED && this.routeAt > 0 && Math.hypot(to.x - player.chest.x, to.z - player.chest.z) > Math.hypot(to.x - here.x, to.z - here.z)) controller.face = toPlayer;
        else this.goTo(to, 0.5);
        break;
      }
      default: {
        // A friend: sat where it has got to, with its eyes half shut at the cat it likes.
        this.want("sit");
        if (apart < 4) controller.face = toPlayer;
        command.blink = apart < 2.5 && stared && Math.sin(world.time * 0.9) > 0.55;
        break;
      }
    }
    controller.update(dt, command);
  }

  /** Whether there is anything to settle with the player's cat just now, and it is where that could be done. */
  private mayMeet(apart: number, level: boolean): boolean {
    if (!this.awake || this.outcome === "faced" || this.outcome === "friends" || this.rest > 0 || !level || apart > MEET) return false;
    const player = this.world.player;
    if (player.airborne) return false;
    if (this.spec.territory && !inZone(this.spec.territory, player.centre)) return false;
    // Not through a wall: it has to be able to see what it is squaring up to.
    const eyes = va.copy(this.cat.rig.pose.headPosition);
    const to = vb.subVectors(player.head, eyes);
    const distance = to.length();
    if (distance < 0.2) return true;
    to.multiplyScalar(1 / distance);
    return this.world.physics.raycast(eyes, to, distance, "solid") >= distance - 0.1;
  }

  private settle(outcome: Outcome): void {
    const world = this.world;
    const here = this.cat.locomotion.chest;
    this.outcome = outcome;
    if (outcome === "faced") this.state = "retreat";
    else if (outcome === "friends") this.state = "friend";
    else {
      this.state = "chase";
      this.timer = CHASE;
      this.wins += 1;
      world.startleCat(here.x, here.z);
    }
    world.tell(`standoff:${outcome}:${this.id}`, here);
  }

  private at(point: THREE.Vector3): boolean {
    const here = this.cat.locomotion.chest;
    return Math.hypot(point.x - here.x, point.z - here.z) < 0.28;
  }

  /** Steers for a point: `pace` is how hard the stick is pushed, 0..1. */
  private goTo(point: THREE.Vector3, pace: number): void {
    const here = this.cat.locomotion.chest;
    const dx = point.x - here.x;
    const dz = point.z - here.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.2) return;
    // Easing off as it gets there, so that it stops on the spot and not past it.
    const push = Math.min(pace, 0.3 + distance * 0.6);
    this.command.moveX = (dx / distance) * push;
    this.command.moveZ = (dz / distance) * push;
  }

  /** Gets into a posture by the only way there is: the button that goes round them. */
  private want(posture: Posture): void {
    const controller = this.controller;
    if (controller.posture === posture || this.sitWait > 0 || controller.jump.active) return;
    // Standing up is done by setting off; sitting and lying by pressing, one at a time.
    if (posture === "stand") {
      const yaw = this.cat.locomotion.yaw;
      this.command.moveX = Math.sin(yaw) * 0.2;
      this.command.moveZ = Math.cos(yaw) * 0.2;
      return;
    }
    if (posture === "sit" && controller.posture === "lie") {
      const yaw = this.cat.locomotion.yaw;
      this.command.moveX = Math.sin(yaw) * 0.2;
      this.command.moveZ = Math.cos(yaw) * 0.2;
      this.sitWait = 0.5;
      return;
    }
    this.command.sit = true;
    this.sitWait = 0.9;
  }
}
