import type * as THREE from "three";
import type { CatBuild } from "../cat/anatomy";
import type { CatModel } from "../cat/cat-model";
import type { Posture } from "../cat/controller";
import type { HumanMood } from "../human/human";
import type { HumanColours, HumanModel } from "../human/human-model";
import type { Physics } from "../physics/physics";
import type { Prop, Props } from "../world/props";

/**
 * What everybody who is not the cat's own person knows of the world: the
 * strangers, the other cats, the birds and the dogs. They see the player's
 * cat only as `PlayerCat` describes it, and do things to the world only
 * through `CastWorld`, so that any of them can be played in a test with no
 * picture and put in any place.
 */

/** The player's cat as it looks from outside, brought up to date once a step. */
export interface PlayerCat {
  /** Its chest, the middle of it, and its head. */
  readonly chest: THREE.Vector3;
  readonly centre: THREE.Vector3;
  readonly head: THREE.Vector3;
  /** Which way it faces, and how fast it is going over the ground, m/s. */
  yaw: number;
  speed: number;
  /** How high what it stands on is. */
  ground: number;
  posture: Posture;
  /** True while it is creeping. */
  sneaking: boolean;
  /** 0..1 as it makes itself big, and 0..1 as its eyes are shut on purpose. */
  puffed: number;
  blinking: number;
  airborne: boolean;
  /** What it has in its mouth. */
  carrying: Prop | null;
  /** True for the one step in which it began a meow. */
  meowed: boolean;
}

/** Where the pictures of people and cats come from, when there are to be pictures. */
export interface CastModels {
  human(colours: HumanColours): HumanModel;
  cat(coat: string, build: Partial<CatBuild>): CatModel;
}

export interface CastWorld {
  readonly physics: Physics;
  readonly props: Props;
  readonly player: PlayerCat;
  readonly models: CastModels | null;
  /** Seconds since the place was set out. */
  readonly time: number;
  /** Somebody says something, at `where`. */
  say(text: string, mood: HumanMood, where: THREE.Vector3): void;
  /** Something has happened that the story may care about: "flock:up", "shoo:fishmonger". */
  tell(beat: string, where?: THREE.Vector3): void;
  /** Gives the player's cat a fright, from that side. */
  startleCat(fromX: number, fromZ: number): void;
  /** Takes whatever the player's cat has in its mouth out of it, and returns it; null if there was nothing. */
  snatch(): Prop | null;
}
