import * as THREE from "three";
import type { Fly } from "./fly";

/**
 * The fly as it is seen: a bluebottle, drawn nearly twice as big as life so
 * that it can be picked out across a room. Sitting, it has its wings folded
 * back and its legs under it; flying, the wings are a blur either side;
 * caught, it is on its back.
 */

/** Bigger than life. A real one is about twelve millimetres long. */
const SCALE = 1.8;
/** How long it takes to dwindle away once there is nothing left to see, seconds. */
const DWINDLE = 0.22;

const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const side = new THREE.Vector3();
const basis = new THREE.Matrix4();
const reference = new THREE.Vector3();

export class FlyView {
  readonly group = new THREE.Group();
  private readonly restWings: THREE.Object3D;
  private readonly blurWings: THREE.Object3D;
  private readonly blur: THREE.MeshBasicMaterial;
  /** Drawn in the world, not in the fly's own frame: add it to the scene beside `group`. */
  readonly haze: THREE.Mesh;
  private readonly legs: THREE.Object3D;
  private size = 0;
  private time = 0;

  constructor() {
    const body = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.42, metalness: 0.35 });
    // The blue-green sheen that gives a bluebottle its name.
    const sheen = new THREE.MeshStandardMaterial({ color: 0x1b5a78, roughness: 0.22, metalness: 0.85 });
    const eye = new THREE.MeshStandardMaterial({ color: 0x6a2216, roughness: 0.3, metalness: 0.1 });
    const wing = new THREE.MeshBasicMaterial({ color: 0xd9e4ea, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
    this.blur = new THREE.MeshBasicMaterial({ color: 0xe6eef2, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    const ball = new THREE.SphereGeometry(1, 14, 10);
    const part = (material: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(ball, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    // Millimetres here; the group is scaled down to metres below. +Z is the way it faces.
    part(body, 0, 3.1, 1.2, 2.5, 2.3, 3.0);
    part(sheen, 0, 2.9, -3.9, 2.7, 2.4, 3.7);
    part(body, 0, 3.0, 4.6, 1.9, 1.8, 1.6);
    part(eye, 1.25, 3.3, 4.9, 1.15, 1.35, 1.25);
    part(eye, -1.25, 3.3, 4.9, 1.15, 1.35, 1.25);

    // Folded: back over the abdomen, a little apart at the tips.
    const leaf = new THREE.CircleGeometry(1, 16);
    this.restWings = new THREE.Group();
    for (const sign of [1, -1]) {
      const mesh = new THREE.Mesh(leaf, wing);
      mesh.scale.set(1.95, 5.4, 1);
      mesh.rotation.set(-Math.PI / 2 + 0.1, 0, 0);
      const hinge = new THREE.Group();
      hinge.position.set(sign * 1.3, 5.2, 1.6);
      hinge.rotation.y = sign * -0.3;
      mesh.position.set(0, 0.2, -5.2);
      hinge.add(mesh);
      this.restWings.add(hinge);
    }
    // Beating: too fast to see, so a fan of blur each side.
    const fan = new THREE.CircleGeometry(1, 14, -0.7, 2.0);
    this.blurWings = new THREE.Group();
    for (const sign of [1, -1]) {
      const mesh = new THREE.Mesh(fan, this.blur);
      mesh.scale.set(sign * 8.5, 8.5, 1);
      mesh.position.set(sign * 1.6, 4.6, 1.4);
      mesh.rotation.y = sign * -0.35;
      this.blurWings.add(mesh);
    }
    this.group.add(this.restWings, this.blurWings);
    // And from wherever the fans are edge on, a haze round the whole fly that always faces the eye.
    this.haze = new THREE.Mesh(new THREE.CircleGeometry(1, 20), this.blur);
    this.haze.matrixAutoUpdate = false;
    this.haze.userData.noAO = true;
    this.haze.visible = false;

    // Six legs: out from under the thorax, a knee, and down to whatever it is standing on.
    const points: number[] = [];
    for (const sign of [1, -1]) {
      for (const [z, reach, splay] of [[3.0, 4.6, 2.4], [1.2, 5.2, 0], [-0.6, 4.8, -3.2]] as const) {
        const hip: [number, number, number] = [sign * 1.4, 1.8, z];
        const knee: [number, number, number] = [sign * (reach * 0.62), 3.0, z + splay * 0.5];
        const foot: [number, number, number] = [sign * reach, 0, z + splay];
        points.push(...hip, ...knee, ...knee, ...foot);
      }
    }
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    this.legs = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x0c0d10 }));
    this.group.add(this.legs);

    this.group.traverse((object) => {
      // Too small for the ambient occlusion to make anything of but noise.
      object.userData.noAO = true;
    });
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
  }

  /**
   * Brings the picture up to date. `eaten` is true once the cat has its
   * mouth on what it caught: there is nothing left to draw after that.
   * `eye` is which way the camera is turned.
   */
  update(fly: Fly, eaten: boolean, dt: number, eye: THREE.Quaternion): void {
    this.time += dt;
    const shown = fly.about || (fly.state === "caught" && !eaten);
    this.size = shown ? Math.min(1, this.size + dt / 0.12) : Math.max(0, this.size - dt / DWINDLE);
    this.group.visible = this.size > 0.01;
    this.haze.visible = this.group.visible && fly.state === "flying";
    if (!this.group.visible) return;

    const flying = fly.state === "flying";
    const caught = fly.state === "caught";
    this.restWings.visible = !flying;
    this.blurWings.visible = flying;
    if (flying) {
      // Never the same two frames running.
      this.blur.opacity = 0.14 + 0.1 * Math.abs(Math.sin(this.time * 173));
      this.blurWings.rotation.z = Math.sin(this.time * 311) * 0.25;
    }

    // Which way is up for it, and which way it faces across that.
    up.copy(fly.normal);
    if (flying) {
      const speed = Math.hypot(fly.velocity.x, fly.velocity.z);
      // Nose up a little as a fly carries itself, and into the climb or the dive.
      const pitch = 0.22 + Math.atan2(fly.velocity.y, Math.max(speed, 0.2)) * 0.5;
      forward.set(Math.sin(fly.heading) * Math.cos(pitch), Math.sin(pitch), Math.cos(fly.heading) * Math.cos(pitch));
      up.set(0, 1, 0);
    } else {
      reference.set(0, Math.abs(up.y) > 0.7 ? 0 : 1, Math.abs(up.y) > 0.7 ? 1 : 0);
      reference.addScaledVector(up, -reference.dot(up)).normalize();
      side.crossVectors(up, reference);
      forward.copy(reference).multiplyScalar(Math.cos(fly.heading)).addScaledVector(side, Math.sin(fly.heading));
    }
    side.crossVectors(up, forward).normalize();
    up.crossVectors(forward, side).normalize();
    // On its back, legs in the air.
    if (caught) {
      up.negate();
      side.negate();
    }
    basis.makeBasis(side, up, forward);
    const scale = 0.001 * SCALE * this.size;
    this.group.matrix.copy(basis).scale(reference.set(scale, scale, scale));
    this.group.matrix.setPosition(fly.position);
    if (caught) {
      // Lying on its wings rather than standing on its feet.
      this.group.matrix.elements[13] = fly.position.y + 0.0055 * SCALE * this.size;
    }
    this.legs.scale.y = flying ? 0.55 : 1;
    this.group.matrixWorldNeedsUpdate = true;
    if (flying) {
      const radius = 0.0078 * SCALE * this.size;
      this.haze.matrix.compose(reference.copy(fly.position).addScaledVector(up, 0.0042 * SCALE), eye, side.set(radius, radius * 0.8, radius));
      this.haze.matrixWorldNeedsUpdate = true;
    }
  }
}
