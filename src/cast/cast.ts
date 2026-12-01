import type * as THREE from "three";
import type { Critter } from "./critter";
import type { Dog } from "./dog";
import type { Flock } from "./flock";
import type { Gull } from "./gull";
import type { OtherCat } from "./other-cat";
import type { Raptor } from "./raptor";
import type { Stranger } from "./stranger";
import type { Warden } from "./warden";

/**
 * Everybody in a place who is not the cat or its own person. The scene of
 * the place puts them here; the simulation moves them on once a step, and
 * whoever draws the game draws what it finds here.
 */
export class Cast {
  readonly strangers: Stranger[] = [];
  readonly cats: OtherCat[] = [];
  readonly flocks: Flock[] = [];
  readonly dogs: Dog[] = [];
  readonly gulls: Gull[] = [];
  readonly wardens: Warden[] = [];
  /** Every other animal: rabbits, a fox, a lynx. */
  readonly critters: Critter[] = [];
  readonly raptors: Raptor[] = [];

  /** The cat the player's cat is squared up to, if it is squared up to one. */
  get standoff(): OtherCat | null {
    return this.cats.find((cat) => cat.standing) ?? null;
  }

  stranger(id: string): Stranger {
    const found = this.strangers.find((stranger) => stranger.id === id);
    if (!found) throw new Error(`Nobody called "${id}" is here.`);
    return found;
  }

  critter(id: string): Critter {
    const found = this.critters.find((critter) => critter.id === id);
    if (!found) throw new Error(`No animal called "${id}" is here.`);
    return found;
  }

  cat(id: string): OtherCat {
    const found = this.cats.find((cat) => cat.id === id);
    if (!found) throw new Error(`No cat called "${id}" is here.`);
    return found;
  }

  update(dt: number): void {
    for (const stranger of this.strangers) stranger.update(dt);
    for (const warden of this.wardens) warden.update(dt);
    for (const cat of this.cats) cat.update(dt);
    for (const flock of this.flocks) flock.update(dt);
    for (const dog of this.dogs) dog.update(dt);
    for (const gull of this.gulls) gull.update(dt);
    for (const critter of this.critters) critter.update(dt);
    for (const raptor of this.raptors) raptor.update(dt);
  }

  /** Something made a noise. */
  hear(where: THREE.Vector3, loudness: number): void {
    for (const flock of this.flocks) flock.hear(where, loudness);
    for (const warden of this.wardens) warden.hear(where, loudness);
  }
}
