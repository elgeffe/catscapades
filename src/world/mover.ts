import type RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { Physics } from "../physics/physics";
import { Builder } from "./builder";

/**
 * A part of a place that moves: a tram, an awning, the hatch of a pigeon
 * loft. It is built like anything else, by a `Builder`, about an origin of
 * its own, and from then on it and everything solid about it go where it is
 * put.
 *
 * It is put somewhere at once and not driven there: nothing here carries a
 * cat along. Whoever moves one with a cat on it moves the cat as well.
 */
export class Mover {
  readonly group: THREE.Group;
  readonly position = new THREE.Vector3();
  yaw = 0;
  /** False once it has been taken away: it is not drawn and nothing bumps into it. */
  present = true;
  private readonly body: RAPIER.RigidBody;
  private readonly groups: number[] = [];

  /** `build` describes it about its own origin; it starts at `position`, turned by `yaw`. */
  constructor(private readonly physics: Physics, visual: boolean, position: THREE.Vector3, yaw: number, build: (b: Builder) => void) {
    this.body = physics.addCarrier();
    const b = new Builder(physics, visual, this.body);
    build(b);
    this.group = b.finish();
    for (let index = 0; index < this.body.numColliders(); index += 1) this.groups.push(this.body.collider(index).collisionGroups());
    this.place(position, yaw);
  }

  /** Puts it somewhere else, there and then. */
  place(position: THREE.Vector3, yaw = this.yaw): void {
    this.position.copy(position);
    this.yaw = yaw;
    this.group.position.copy(position);
    this.group.rotation.y = yaw;
    this.physics.moveKinematic(this.body, position, yaw, true);
  }

  /** Takes it away, or brings it back. */
  show(present: boolean): void {
    if (present === this.present) return;
    this.present = present;
    this.group.visible = present;
    for (let index = 0; index < this.body.numColliders(); index += 1) this.body.collider(index).setCollisionGroups(present ? (this.groups[index] as number) : 0);
  }
}
