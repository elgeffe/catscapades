import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { LegId } from "../cat/anatomy";
import { createCommand, type CatCommand } from "../cat/controller";
import { Simulation } from "../game/simulation";
import { Tasks } from "../game/tasks";
import { inZone } from "../world/level";
import type { Human, HumanMoment } from "./human";

/**
 * Being picked up: played blind in the flat, from being told not to on
 * something it should not be on, to being put down on the floor somewhere
 * else, and the two ways out of it on the way. What the cat does in a pair
 * of hands that belong to nobody is in `src/cat/hang.test.ts`.
 */

const STEP = 1 / 60;
const HALF = Math.PI / 2;
const LEGS: readonly LegId[] = ["FL", "FR", "HL", "HR"];
/** Standing on the desk beside the keyboard, looking down the length of it: side on to whoever is sat there. */
const ON_DESK = new THREE.Vector3(4.75, 0.7425, 3.95);
/** On the kitchen worktop, to be sat facing out into the room. */
// Beside the sink, on the dry part of the worktop (the sink itself, from -1.37 to -0.83, is a basin a cat drops into).
const ON_WORKTOP = new THREE.Vector3(-0.55, 0.9, 3.95);
/** What a back will do, as shares of its length: see `hang.ts`. */
const BACK = [0.72, 1.07] as const;

const LIFT_LINES = ["Right. Up you come.", "Come here, you.", "That's it. Up.", "Oh no you don't."];
const STILL_LINES = ["Hold still!", "Stop wriggling!", "Oh, stop it."];
const PUT_LINES = ["Down you go.", "There. And stay off.", "Floor. That's where cats go."];
const SLIPPED_LINES = ["Fine! Go!", "All right, all right!", "Ow! Claws!"];
const NIP_LINES = ["Ow!", "Ow! Teeth!", "Ouch!"];
const RUEFUL_LINES = ["What was that for?", "Fine. Be like that.", "And I was being so nice.", "Every time. Every single time."];

interface Day {
  readonly sim: Simulation;
  readonly human: Human;
  readonly tasks: Tasks;
  readonly moments: HumanMoment[];
  readonly said: string[];
  readonly landings: number[];
  startled: number;
  nips: number;
}

async function day(): Promise<Day> {
  const sim = await Simulation.create();
  const human = sim.human;
  if (!human) throw new Error("Nobody in.");
  const today: Day = { sim, human, tasks: new Tasks(sim), moments: [], said: [], landings: [], startled: 0, nips: 0 };
  sim.listen({
    moment: (moment) => today.moments.push(moment),
    says: (text) => today.said.push(text),
    landing: (impact) => today.landings.push(impact),
    startle: () => (today.startled += 1),
    nip: () => (today.nips += 1),
  });
  return today;
}

/** Runs the game until `done` says so or `seconds` have gone by. Returns how long it took, or -1. */
function until({ sim, tasks }: Day, seconds: number, done: () => boolean, command: CatCommand = createCommand()): number {
  const start = sim.time;
  while (sim.time - start < seconds) {
    sim.step(STEP, command);
    tasks.update(STEP);
    if (done()) return sim.time - start;
  }
  return -1;
}

/** Which part of picking it up they have got to, or nothing if that is not what they are about. */
function stage(human: Human): string {
  return human.activity.kind === "lift" ? human.activity.stage : "";
}

const count = (moments: readonly HumanMoment[], which: HumanMoment): number => moments.filter((moment) => moment === which).length;
const anyOf = (said: readonly string[], lines: readonly string[]): boolean => said.some((text) => lines.includes(text));

const ribs = new THREE.Vector3();
const chest = new THREE.Quaternion();
const between = new THREE.Vector3();
const hands = new THREE.Quaternion();
const across = new THREE.Vector3();
const palm = new THREE.Vector3();
const eyes = new THREE.Vector3();
const nose = new THREE.Vector3();

interface Carried {
  /** Seconds they had it. */
  time: number;
  /** The parts of picking it up that they got to with it in their hands, in order. */
  stages: string[];
  /** How high its ribs were taken, and how low, metres. */
  highest: number;
  lowest: number;
  /** How far they walked with it, metres. */
  walked: number;
  /** How its chest was pointing at its worst: how far up its nose was at the lowest, and its back likewise. 1 is straight up. */
  noseDown: number;
  onItsBack: number;
  /** Seconds of it that its nose was below its tail. */
  headFirst: number;
  /** The same at its worst while it was being carried off: turned round with, and walked away with. */
  swung: number;
  /** How far round they turned with it before they set off, radians: more than half a turn is the long way round. */
  round: number;
  /** How far they had got from where they stood to take it before they were facing the way they were going, metres. */
  crabbed: number;
  /** True if it had a hind paw on something when the hands opened. */
  stoodAtTheEnd: boolean;
}

/**
 * Plays on for as long as they have the cat, with `command` saying what the
 * cat is told to do about it at each step, and holds every step of it to
 * what being held means: its ribs between their palms, a palm on each side
 * of it, no part of it longer than it is, and none of it inside them.
 */
function carried(today: Day, seconds: number, command: () => CatCommand = createCommand): Carried {
  const { sim, human, tasks } = today;
  const hang = sim.controller.hang;
  const pose = sim.cat.rig.pose;
  const was = human.position.clone();
  const out: Carried = { time: 0, stages: [], highest: -Infinity, lowest: Infinity, walked: 0, noseDown: Infinity, onItsBack: Infinity, headFirst: 0, swung: Infinity, round: 0, crabbed: 0, stoodAtTheEnd: false };
  const stretched: Record<LegId, number> = { FL: 0, FR: 0, HL: 0, HR: 0 };
  let facing = human.body.yaw;
  let off = 0;
  let underWay = false;
  expect(sim.catHeld).toBe(true);
  while (sim.catHeld && out.time < seconds) {
    out.stoodAtTheEnd = sim.catStanding;
    sim.step(STEP, command());
    tasks.update(STEP);
    out.time += STEP;
    if (!sim.catHeld) break;
    const now = stage(human);
    if (out.stages[out.stages.length - 1] !== now) out.stages.push(now);
    const stride = human.position.distanceTo(was);
    out.walked += stride;
    if (now === "carry" && !underWay) {
      // Turning round with it: until they are going at something like a walk, the way they face.
      out.round += Math.atan2(Math.sin(human.body.yaw - facing), Math.cos(human.body.yaw - facing));
      off += stride;
      if (human.body.speed > 0.6) {
        underWay = true;
        out.crabbed = off;
      }
    }
    facing = human.body.yaw;
    was.copy(human.position);
    // They have hold of it, and it knows it.
    expect(human.body.grasp).not.toBeNull();
    expect(sim.controller.held).toBe(true);
    const half = sim.cat.ribs(ribs, chest);
    human.body.held(between, hands);
    out.highest = Math.max(out.highest, ribs.y);
    out.lowest = Math.min(out.lowest, ribs.y);
    // However it stood when the hands closed, a moment later it lies in them as hands hold a cat.
    if (hang.time > 0.45) {
      expect(ribs.distanceTo(between)).toBeLessThan(0.002);
      across.set(1, 0, 0).applyQuaternion(chest);
      const left = human.body.palm("L", palm).sub(ribs).dot(across);
      const leftOff = Math.sqrt(Math.max(0, palm.lengthSq() - left * left));
      const right = human.body.palm("R", palm).sub(ribs).dot(across);
      const rightOff = Math.sqrt(Math.max(0, palm.lengthSq() - right * right));
      // One palm flat on each side of its ribs, and not above, below, before or behind. While it is being brought round square to
      // them a cat gives a little under their hands; after that they are a finger's thickness out from its skin.
      expect(left * right).toBeLessThan(0);
      for (const side of [left, right]) {
        expect(Math.abs(side)).toBeGreaterThan(hang.time > 0.9 ? half : half - 0.01);
        expect(Math.abs(side)).toBeLessThan(half + 0.05);
      }
      expect(leftOff).toBeLessThan(0.02);
      expect(rightOff).toBeLessThan(0.02);
    }
    const back = pose.chestPosition.distanceTo(pose.pelvisPosition) / sim.cat.locomotion.restLength;
    expect(back).toBeGreaterThan(BACK[0] - 0.001);
    expect(back).toBeLessThan(BACK[1] + 0.001);
    // A paw that is on something stays on it until its leg runs out, and lets go the step after: no leg is left pulled out longer than it is.
    for (const id of LEGS) {
      const beyond = sim.cat.rig.reachError[id];
      expect(beyond, id).toBeLessThan(0.05);
      stretched[id] = beyond > 0.008 ? stretched[id] + 1 : 0;
      expect(stretched[id], id).toBeLessThan(2);
    }
    // Its hindquarters hang in front of them or beside them, not through them.
    expect(Math.hypot(pose.pelvisPosition.x - human.position.x, pose.pelvisPosition.z - human.position.z)).toBeGreaterThan(0.2);
    out.noseDown = Math.min(out.noseDown, nose.set(0, 0, 1).applyQuaternion(pose.chestRotation).y);
    if (now === "carry") out.swung = Math.min(out.swung, nose.y);
    if (nose.y < -0.15) out.headFirst += STEP;
    out.onItsBack = Math.min(out.onItsBack, nose.set(0, 1, 0).applyQuaternion(pose.chestRotation).y);
  }
  return out;
}

/** True once the cat is a cat standing on something again: all four paws down, the right way up, and nothing else going on. */
function onItsFeet(sim: Simulation): boolean {
  if (sim.controller.busy) return false;
  for (const id of LEGS) if (!sim.cat.locomotion.feet[id].planted) return false;
  return nose.set(0, 1, 0).applyQuaternion(sim.cat.rig.pose.chestRotation).y > 0.9;
}

/** A cat standing on the desk that has stayed there until two hands closed on it. Returns how long that took. */
function takenOffDesk(today: Day): number {
  today.sim.teleport(ON_DESK, -HALF);
  return until(today, 8, () => today.sim.catHeld);
}

describe("a cat that stays where it has been told not to be", () => {
  it("is picked up off the desk, told what they think of it, carried away and put down on the floor", async () => {
    const today = await day();
    const { sim, human, tasks, moments, said } = today;
    const took = takenOffDesk(today);
    // They had to get up and come round the chair for it: it was not snatched.
    expect(took).toBeGreaterThan(2);
    // Told not to, given a moment to think about it, and then lifted: never flapped at, and it never ran.
    expect(moments).toEqual(["scold", "lift"]);
    expect(today.startled).toBe(0);
    expect(anyOf(said, LIFT_LINES)).toBe(true);
    expect(stage(human)).toBe("scold");
    expect(human.body.gesture).toBe("hold");
    expect(human.body.sitting).toBeLessThan(0.15);

    // Held up in front of their face first, to be told.
    const trip = carried(today, 1.2);
    expect(trip.time).toBeGreaterThan(1.19);
    expect(stage(human)).toBe("scold");
    human.body.eyes(eyes);
    const head = sim.cat.rig.pose.headPosition;
    expect(eyes.y - head.y).toBeGreaterThan(0.05);
    expect(eyes.y - head.y).toBeLessThan(0.3);
    expect(Math.hypot(head.x - eyes.x, head.z - eyes.z)).toBeGreaterThan(0.2);
    expect(Math.hypot(head.x - eyes.x, head.z - eyes.z)).toBeLessThan(0.45);
    // Nothing under it up there: it hangs from their hands by its ribs, hips under them.
    expect(sim.catStanding).toBe(false);
    expect((sim.cat.rig.pose.chestPosition.y - sim.cat.rig.pose.pelvisPosition.y) / sim.cat.locomotion.restLength).toBeGreaterThan(0.9);

    // Then off with it, and down.
    const rest = carried(today, 15);
    expect(rest.stages).toEqual(["scold", "carry", "put"]);
    expect(rest.walked).toBeGreaterThan(1);
    expect(Math.max(trip.highest, rest.highest)).toBeGreaterThan(1.15);
    expect(rest.lowest).toBeLessThan(0.36);
    // The right way up all the way: never stood on its head, never laid on its back.
    expect(Math.min(trip.noseDown, rest.noseDown)).toBeGreaterThan(-0.1);
    expect(Math.min(trip.onItsBack, rest.onItsBack)).toBeGreaterThan(-0.42);
    expect(trip.headFirst + rest.headFirst).toBe(0);
    // They turned round with it where they stood, the short way, and only then set off: it hung from their hands by its ribs
    // the whole way, and its hindquarters went nowhere near the back of the desk chair.
    expect(Math.abs(rest.round)).toBeGreaterThan(1.5);
    expect(Math.abs(rest.round)).toBeLessThan(Math.PI);
    expect(rest.crabbed).toBeLessThan(0.12);
    expect(rest.swung).toBeGreaterThan(0.6);
    // Its hind paws were on the floor before the hands opened.
    expect(rest.stoodAtTheEnd).toBe(true);
    expect(moments).toEqual(["scold", "lift", "putdown"]);
    expect(anyOf(said, PUT_LINES)).toBe(true);
    expect(human.body.grasp).toBeNull();

    // On the floor, on its feet, a good way from where it was, and somewhere there is room for it.
    const down = until(today, 1.5, () => onItsFeet(sim));
    expect(down).toBeGreaterThan(0);
    expect(down).toBeLessThan(0.6);
    expect(today.landings).toHaveLength(1);
    expect(today.landings[0]).toBeLessThan(2.2);
    const cat = sim.catCentre(new THREE.Vector3());
    expect(sim.catGround).toBeLessThan(0.03);
    expect(inZone(sim.level.zones.desk, cat)).toBe(false);
    expect(Math.hypot(cat.x - ON_DESK.x, cat.z - ON_DESK.z)).toBeGreaterThan(1.8);
    expect(Math.min(...sim.home.setDowns.map((spot) => Math.hypot(spot.x - cat.x, spot.z - cat.z)))).toBeLessThan(0.5);
    expect(Math.hypot(cat.x - human.position.x, cat.z - human.position.z)).toBeGreaterThan(0.3);

    // That was not getting out of it.
    expect(tasks.get("escape").done).toBe(false);
    // And they go back to what they were doing, with nothing more to say about it and nobody tripped over.
    expect(until(today, 12, () => human.activity.kind === "station" && human.activity.stage === "use")).toBeGreaterThan(0);
    expect(moments).toEqual(["scold", "lift", "putdown"]);
    expect(human.body.gesture).not.toBe("hold");
  });

  it("is turned round with the long way if the back of the chair is in the way of the short one", async () => {
    const today = await day();
    const { sim, moments } = today;
    // At the other end of the desk: they come round the other side of their chair for it, and the chair is then between them and the way out.
    sim.teleport(new THREE.Vector3(3.9, 0.7425, 3.95), -HALF);
    expect(until(today, 8, () => sim.catHeld)).toBeGreaterThan(0);
    const trip = carried(today, 15);
    expect(trip.stages).toEqual(["scold", "carry", "put"]);
    expect(moments).toEqual(["scold", "lift", "putdown"]);
    // More than half a turn, on the spot, and the cat hanging straight down from their hands all the way round.
    expect(Math.abs(trip.round)).toBeGreaterThan(Math.PI);
    expect(Math.abs(trip.round)).toBeLessThan(4.1);
    expect(trip.crabbed).toBeLessThan(0.12);
    expect(trip.swung).toBeGreaterThan(0.6);
    expect(trip.headFirst).toBe(0);
  });

  it("is taken face to face off the kitchen worktop, if that is how it is sat, and put down by its bowls", async () => {
    const today = await day();
    const { sim, human, moments } = today;
    sim.teleport(ON_WORKTOP, Math.PI);
    until(today, 0.05, () => false);
    const sit = createCommand();
    sit.sit = true;
    sim.step(STEP, sit);
    // Nobody is in the kitchen. It sits there until they come through for a coffee.
    const took = until(today, 45, () => sim.catHeld);
    expect(took).toBeGreaterThan(10);
    expect(moments).toEqual(["scold", "lift"]);
    expect(today.startled).toBe(0);

    const trip = carried(today, 1.3);
    // Belly to them, and looking them in the eye while it is told.
    expect(Math.cos(sim.cat.heading - human.body.yaw)).toBeLessThan(-0.7);
    human.body.eyes(eyes);
    const pose = sim.cat.rig.pose;
    const look = nose.set(0, 0, 1).applyQuaternion(pose.headRotation);
    expect(look.angleTo(eyes.clone().sub(pose.headPosition))).toBeLessThan(0.2);
    // Off a worktop it is not lifted clear at once: it is stood up on it on its hind legs, at arm's length, while they have their say.
    expect(sim.catStanding).toBe(true);
    expect(nose.set(0, 0, 1).applyQuaternion(pose.chestRotation).y).toBeGreaterThan(0.7);

    const rest = carried(today, 15);
    expect(rest.stages).toEqual(["scold", "carry", "put"]);
    expect(rest.walked).toBeGreaterThan(1.5);
    // Stood on end is as far over as it ever went, and carried off it hung from their hands.
    expect(Math.min(trip.onItsBack, rest.onItsBack)).toBeGreaterThan(-0.42);
    expect(rest.swung).toBeGreaterThan(0.6);
    expect(rest.crabbed).toBeLessThan(0.12);
    expect(rest.stoodAtTheEnd).toBe(true);
    expect(moments).toEqual(["scold", "lift", "putdown"]);

    expect(until(today, 1.5, () => onItsFeet(sim))).toBeGreaterThan(0);
    const cat = sim.catCentre(new THREE.Vector3());
    expect(sim.catGround).toBeLessThan(0.03);
    // By its bowls: the nearest open floor to the kitchen.
    const bowls = sim.home.setDowns[1] as THREE.Vector3;
    expect(Math.hypot(cat.x - bowls.x, cat.z - bowls.z)).toBeLessThan(0.5);
    // It came down beside them and not onto their feet: it was facing them, so it turned.
    expect(Math.hypot(cat.x - human.position.x, cat.z - human.position.z)).toBeGreaterThan(0.3);
    expect(inZone(sim.level.zones.kitchenTops, cat)).toBe(false);
  });

  it("is flapped at as it always was, if it has walked off by the time they get to it", async () => {
    const today = await day();
    const { sim, human, moments } = today;
    sim.teleport(ON_DESK, -HALF);
    // It waits until they are on their way round to it, and then strolls off along the desk.
    expect(until(today, 4, () => stage(human) === "go" && human.activity.kind === "lift" && human.activity.timer > 0.5)).toBeGreaterThan(0);
    const off = createCommand();
    off.moveX = -1;
    expect(until(today, 2, () => human.activity.kind === "shoo", off)).toBeGreaterThan(0);
    const flapped = until(today, 4, () => today.startled > 0, off);
    expect(flapped).toBeGreaterThan(0);
    expect(moments).toEqual(["scold", "shoo"]);
    expect(sim.catHeld).toBe(false);
    // And it goes, like any cat that is flapped at.
    until(today, 2.5, () => false);
    expect(inZone(sim.level.zones.desk, sim.catCentre(new THREE.Vector3()))).toBe(false);
  });

  it("can walk out from between their hands, once: they have another go, and get it if it stays for that", async () => {
    const today = await day();
    const { sim, human, moments } = today;
    sim.teleport(ON_DESK, -HALF);
    // Their hands are on the way out to it when it walks on.
    expect(until(today, 6, () => stage(human) === "take" && human.activity.kind === "lift" && human.activity.timer > 0.45)).toBeGreaterThan(0);
    const off = createCommand();
    off.moveX = -1;
    expect(until(today, 2, () => stage(human) === "go", off)).toBeGreaterThan(0);
    expect(sim.catHeld).toBe(false);
    expect(moments).toEqual(["scold"]);
    expect(human.body.grasp).toBeNull();
    const ahead = sim.catCentre(new THREE.Vector3());
    expect(ON_DESK.x - ahead.x).toBeGreaterThan(0.3);
    // It stops there. They come after it, and this time their hands close on a cat.
    expect(until(today, 8, () => sim.catHeld)).toBeGreaterThan(0);
    expect(moments).toEqual(["scold", "lift"]);
    const trip = carried(today, 15);
    expect(trip.stages).toEqual(["scold", "carry", "put"]);
    expect(moments).toEqual(["scold", "lift", "putdown"]);
    expect(today.startled).toBe(0);
  });
});

describe("a cat in their hands", () => {
  it("gets out by fighting: a second or so of it flat out and it is on the floor, with one more thing done", async () => {
    const today = await day();
    const { sim, human, tasks, moments, said } = today;
    takenOffDesk(today);
    carried(today, 0.8);
    // The stick, round and round.
    let turn = 0;
    const fight = (): CatCommand => {
      const command = createCommand();
      turn += 0.4;
      command.moveX = Math.sin(turn);
      command.moveZ = Math.cos(turn);
      return command;
    };
    const trip = carried(today, 4, fight);
    // Told to hold still first; and then they cannot.
    expect(anyOf(said, STILL_LINES)).toBe(true);
    expect(trip.time).toBeGreaterThan(1.2);
    expect(trip.time).toBeLessThan(1.6);
    expect(moments).toEqual(["scold", "lift", "slip"]);
    expect(anyOf(said, SLIPPED_LINES)).toBe(true);
    expect(human.body.gesture).toBe("up");
    expect(human.body.grasp).toBeNull();
    expect(tasks.get("escape").done).toBe(true);
    // Dropped from where they had it, which was not on the floor: it falls, and lands on its feet on whatever is under it.
    expect(trip.stoodAtTheEnd).toBe(false);
    sim.step(STEP, createCommand());
    expect(sim.controller.jump.active).toBe(true);
    expect(until(today, 2, () => onItsFeet(sim))).toBeGreaterThan(0);
    expect(today.landings).toHaveLength(1);
    expect(inZone(sim.level.bounds, sim.catCentre(new THREE.Vector3()))).toBe(true);
    // They stand there with their hands up for a moment, and then get on with their day.
    expect(until(today, 8, () => human.activity.kind === "station")).toBeGreaterThan(0);
    expect(count(moments, "lift")).toBe(1);
  });

  it("takes twice as long to get out if it only half means it", async () => {
    const today = await day();
    const { sim, tasks, moments } = today;
    takenOffDesk(today);
    carried(today, 0.8);
    const half = (): CatCommand => {
      const command = createCommand();
      command.moveZ = 0.5;
      return command;
    };
    const trip = carried(today, 5, half);
    expect(trip.time).toBeGreaterThan(2.4);
    expect(trip.time).toBeLessThan(3);
    expect(moments).toEqual(["scold", "lift", "slip"]);
    expect(tasks.get("escape").done).toBe(true);
    // By then they were walking off with it. It comes down in front of their feet, and they have stopped by the time it does: nobody goes over it.
    expect(trip.stages).toContain("carry");
    expect(until(today, 2, () => onItsFeet(sim))).toBeGreaterThan(0);
    until(today, 1, () => false);
    expect(moments).toEqual(["scold", "lift", "slip"]);
  });

  it("gets out by biting: one snap at a hand and both of them open", async () => {
    const today = await day();
    const { sim, human, tasks, moments, said } = today;
    takenOffDesk(today);
    carried(today, 1);
    const bite = createCommand();
    bite.grab = true;
    sim.step(STEP, bite);
    expect(sim.controller.hang.nipping).toBe(true);
    // Round to the hand, and the teeth meet in it.
    const trip = carried(today, 1);
    expect(trip.time).toBeGreaterThan(0.1);
    expect(trip.time).toBeLessThan(0.4);
    expect(today.nips).toBe(1);
    expect(moments).toEqual(["scold", "lift", "bite"]);
    expect(anyOf(said, NIP_LINES)).toBe(true);
    expect(human.body.gesture).toBe("sting");
    expect(human.body.grasp).toBeNull();
    // Out of their hands by its own doing: that is the one. The one for biting the hand that strokes it is another matter.
    expect(tasks.get("escape").done).toBe(true);
    expect(tasks.get("nip").done).toBe(false);
    // It drops back onto the desk it was taken off, and lands on its feet.
    expect(until(today, 2, () => onItsFeet(sim))).toBeGreaterThan(0);
    const cat = sim.catCentre(new THREE.Vector3());
    expect(inZone(sim.level.zones.desk, cat)).toBe(true);
    // They have something to say about that, once they have looked at their hand.
    expect(until(today, 3, () => anyOf(said, RUEFUL_LINES))).toBeGreaterThan(0);
    // And they are not going to put their hands round it again in a hurry: it is still on the desk, and now it is flapped at.
    expect(until(today, 9, () => today.startled > 0)).toBeGreaterThan(0);
    expect(count(moments, "lift")).toBe(1);
    expect(moments).toContain("shoo");
    expect(sim.catHeld).toBe(false);
  });
});
