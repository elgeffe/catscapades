import * as THREE from "three";
import { inZone, type Zone } from "../world/level";
import type { Prop } from "../world/props";
import type { Simulation } from "./simulation";

/**
 * The to-do list: a day's worth of things a cat might feel need doing.
 *
 * Nothing here makes anything happen. The list only watches the simulation
 * — what falls, what breaks, where the cat is, what the human makes of it —
 * and ticks things off, so it runs the same in a test as in the game.
 */

export type TaskId =
  | "fridge" | "mug" | "five" | "sofa" | "sock" | "fed" | "laptop" | "bin" | "vase" | "alarm" | "fish" | "trip" | "mouse" | "fly" | "dot" | "fuss" | "nip" | "escape" | "dare"
  | "nap";

export interface Task {
  readonly id: TaskId;
  readonly text: string;
  /** How many times it has to happen. */
  readonly goal: number;
  count: number;
  done: boolean;
  /** Not on the list yet. */
  hidden: boolean;
}

const LIST: readonly (readonly [TaskId, string, number])[] = [
  ["mug", "Knock the mug off the desk", 1],
  ["fridge", "Get on top of the fridge", 1],
  ["sofa", "Sharpen your claws on the sofa", 6],
  ["sock", "Put a sock in your bed", 1],
  ["fly", "Catch the fly", 1],
  ["fed", "Get fed", 1],
  ["five", "Push five things off high places", 5],
  ["laptop", "Sit on the laptop", 1],
  ["bin", "Tip over the kitchen bin", 1],
  ["alarm", "Make the human come running", 1],
  ["dare", "Be told not to. Do it anyway.", 1],
  ["fish", "Steal the fish", 1],
  ["vase", "Break the vase on the bookcase", 1],
  ["trip", "Get under the human's feet", 1],
  ["dot", "Chase the red dot", 3],
  ["fuss", "Be stroked from ears to tail", 3],
  ["nip", "Bite the hand that strokes you", 1],
  ["escape", "Get picked up. Fight your way out.", 1],
  ["mouse", "Leave the toy mouse on the human's pillow", 1],
  ["nap", "Have a nap in the sun", 1],
];

/** How many of the others may be left undone when the last task turns up. */
const SPARE = 2;
/** Started at least this far off the floor, a thing counts as having been up somewhere. */
const HIGH = 0.35;

const point = new THREE.Vector3();
const up = new THREE.Vector3();

function resting(prop: Prop, zone: Zone): boolean {
  return !prop.held && !prop.broken && prop.velocity.lengthSq() < 0.04 && inZone(zone, prop.position);
}

export class Tasks {
  readonly list: Task[];
  /** True once the last task is done. */
  finished = false;
  /** Called whenever a task moves on: a step of a counted one, a tick, or the last task appearing. */
  onProgress: ((task: Task) => void) | null = null;
  onFinished: (() => void) | null = null;

  private readonly byId = new Map<TaskId, Task>();
  private readonly pushed = new Set<Prop>();
  private laptopTime = 0;
  private napTime = 0;

  constructor(private readonly simulation: Simulation) {
    this.list = LIST.map(([id, text, goal]) => ({ id, text, goal, count: 0, done: false, hidden: id === "nap" }));
    for (const task of this.list) this.byId.set(task.id, task);
    simulation.listen({
      fall: (prop) => this.dropped(prop),
      shatter: (prop) => {
        this.dropped(prop);
        if (prop.tag === "bookcaseVase") this.advance("vase");
      },
      scratch: (where) => {
        const sofa = simulation.level.zones.sofa;
        const near = where.x > sofa.min.x - 0.3 && where.x < sofa.max.x + 0.45 && where.z > sofa.min.z - 0.45 && where.z < sofa.max.z + 0.45;
        if (near && where.y < sofa.max.y) this.advance("sofa");
      },
      eat: () => this.advance("fed"),
      catch: () => this.advance("fly"),
      dot: () => this.advance("dot"),
      moment: (moment) => {
        if (moment === "alarm") this.advance("alarm");
        else if (moment === "trip") this.advance("trip");
        else if (moment === "defy") this.advance("dare");
        // A stroke counts once the hand has got all the way down to the tail.
        else if (moment === "stroke") this.advance("fuss");
        else if (moment === "nip") this.advance("nip");
        // Out of their hands by its own doing, whichever way it did it: put down where they meant to put it does not count.
        else if (moment === "slip" || moment === "bite") this.advance("escape");
      },
    });
  }

  get(id: TaskId): Task {
    const task = this.byId.get(id);
    if (!task) throw new Error(`No task "${id}".`);
    return task;
  }

  /** How many are done, and out of how many on the list so far. */
  get tally(): { done: number; total: number } {
    let done = 0;
    let total = 0;
    for (const task of this.list) {
      if (task.hidden) continue;
      total += 1;
      if (task.done) done += 1;
    }
    return { done, total };
  }

  /** Looks at how things stand. Call once a step. */
  update(dt: number): void {
    if (this.finished) return;
    const simulation = this.simulation;
    const zones = simulation.level.zones;
    const controller = simulation.controller;
    const locomotion = simulation.cat.locomotion;
    const grounded = !controller.jump.active;
    const under = locomotion.centre(point);

    if (grounded && inZone(zones.fridgeTop, under)) this.advance("fridge");

    // Sitting on the keyboard counts once it is clearly not an accident.
    const onLaptop = grounded && controller.posture !== "stand" && inZone(zones.laptop, under);
    this.laptopTime = onLaptop ? this.laptopTime + dt : 0;
    if (this.laptopTime > 1.2) this.advance("laptop");

    for (const prop of simulation.props.all) {
      switch (prop.kind) {
        case "sock":
          if (resting(prop, zones.catBed)) this.advance("sock");
          break;
        case "toyMouse":
          if (resting(prop, zones.pillow)) this.advance("mouse");
          break;
        case "bin":
          if (!prop.held && up.set(0, 1, 0).applyQuaternion(prop.object.quaternion).y < 0.5) this.advance("bin");
          break;
        case "fish":
          // Out of the kitchen with it, in the mouth: that is a clean getaway.
          if (simulation.carried === prop && (prop.position.z < 0.9 || prop.position.x > 2.5)) this.advance("fish");
          break;
        default:
          break;
      }
    }

    const nap = this.get("nap");
    if (!nap.hidden && !nap.done) {
      const dozing = grounded && controller.posture === "lie" && simulation.sunlit(point.copy(locomotion.chest));
      this.napTime = dozing ? this.napTime + dt : 0;
      if (this.napTime > 2.5) this.advance("nap");
    }
  }

  /** Something has ended up lower than it started, in one piece or otherwise. */
  private dropped(prop: Prop): void {
    if (prop.tag === "deskMug") this.advance("mug");
    if (prop.home.y < HIGH || this.pushed.has(prop)) return;
    this.pushed.add(prop);
    this.advance("five");
  }

  private advance(id: TaskId): void {
    const task = this.get(id);
    if (task.done || task.hidden || this.finished) return;
    task.count = Math.min(task.goal, task.count + 1);
    if (task.count >= task.goal) task.done = true;
    this.onProgress?.(task);
    if (!task.done) return;
    if (id === "nap") {
      this.finished = true;
      this.onFinished?.();
      return;
    }
    const nap = this.get("nap");
    if (!nap.hidden) return;
    let left = 0;
    for (const other of this.list) if (other !== nap && !other.done) left += 1;
    if (left <= SPARE) {
      nap.hidden = false;
      this.onProgress?.(nap);
    }
  }
}
