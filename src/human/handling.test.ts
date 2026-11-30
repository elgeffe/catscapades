import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand } from "../cat/controller";
import { Simulation } from "../game/simulation";
import type { Prop } from "../world/props";
import { handhold } from "./human";

/**
 * What the person does with their hands about the house: which way each
 * kind of thing is taken hold of, where they stand to get a hand to it,
 * that it is in the hand from the floor to where it lives, and that there
 * is a book in them when they read.
 */

const STEP = 1 / 60;
const idle = createCommand();
const UP = new THREE.Vector3(0, 1, 0);

function until(sim: Simulation, seconds: number, done: () => boolean): number {
  const start = sim.time;
  while (sim.time - start < seconds) {
    sim.step(STEP, idle);
    if (done()) return sim.time - start;
  }
  return -1;
}

/** A house with the cat shut out of the way at the far end of the bedroom. */
async function house(): Promise<Simulation> {
  const sim = await Simulation.create();
  sim.teleport(new THREE.Vector3(5.6, 0, -3.2), 0);
  return sim;
}

/** How high the top of whatever is under a point is: the shelf a thing stands on, from where the middle of the thing is. */
function topUnder(sim: Simulation, point: THREE.Vector3): number {
  const down = new THREE.Vector3(0, -1, 0);
  return point.y - sim.physics.raycast(point, down, 1, "solid");
}

/** Where the front of something is that faces +z, at a height: found by coming at it from that side, level with `point`. */
function frontOf(sim: Simulation, point: THREE.Vector3, y: number): number {
  const from = new THREE.Vector3(point.x, y, point.z + 0.6);
  const back = new THREE.Vector3(0, 0, -1);
  return from.z - sim.physics.raycast(from, back, 0.6, "solid");
}

const theOne = (sim: Simulation, kind: string, x: number, z: number): Prop => {
  const found = sim.props.all.find((prop) => prop.kind === kind && Math.hypot(prop.home.x - x, prop.home.z - z) < 0.02);
  if (!found) throw new Error(`No ${kind} lives at ${x}, ${z}.`);
  return found;
};

describe("taking hold of things", () => {
  it("is done the way the thing asks for: round it, down onto it, or between two hands", async () => {
    const sim = await house();
    const hold = (kind: string): string => handhold(sim.props.all.find((prop) => prop.kind === kind)!).hold.grasp;
    // What a hand goes round, standing up.
    for (const kind of ["mug", "glass", "vase", "bottle", "tin", "shaker", "apple", "orange", "yarn", "pencilCup", "trophy", "paperBall", "succulent"]) expect(hold(kind), kind).toBe("around");
    // What lies flat and is taken from above.
    for (const kind of ["remote", "phone", "spoon", "toyMouse"]) expect(hold(kind), kind).toBe("over");
    // What is too big for one.
    for (const kind of ["plate", "bowl", "cushion", "book", "magazine", "frame", "box", "bin", "cerealBox", "plant"]) expect(hold(kind), kind).toBe("both");
  });

  it("is by the part of it a hand can get round, when there is one: a lamp by its stem", async () => {
    const sim = await house();
    const lamp = handhold(sim.props.byTag("deskLamp")[0]!);
    expect(lamp.hold.grasp).toBe("around");
    expect(lamp.hold.girth).toBeLessThan(0.04);
    // Up the stem from the foot of it, not at the foot or the shade.
    expect(lamp.at[1]).toBeGreaterThan(0.1);
    expect(lamp.at[1]).toBeLessThan(0.3);
  });

  it("turns something long the way the hand wants it: a remote lies along the knuckles, a book across from hand to hand", async () => {
    const sim = await house();
    const remote = handhold(sim.props.all.find((prop) => prop.kind === "remote")!);
    const book = handhold(sim.props.all.find((prop) => prop.kind === "book")!);
    expect(remote.turn).toBe(0);
    expect(book.turn).toBe(Math.PI / 2);
    expect(book.hold.girth).toBeGreaterThan(book.hold.bulk);
    expect(handhold(sim.props.all.find((prop) => prop.kind === "mug")!).turn).toBeNull();
  });
});

describe("where they stand to get a hand to something", () => {
  const path: THREE.Vector3[] = [];
  const end = (from: readonly [number, number]): THREE.Vector3 => path[path.length - 1] ?? new THREE.Vector3(from[0], 0, from[1]);

  it("is right up to it on open floor, and nowhere new if they are there already", async () => {
    const sim = await house();
    const nav = sim.human!.nav;
    const target = new THREE.Vector3(0.6, 0.02, -0.9);
    expect(nav.approach(0.6, 0.2, target, 0.42, 0.86, path)).toBeCloseTo(0.42, 5);
    expect(path).toHaveLength(1);
    expect(Math.hypot(path[0]!.x - target.x, path[0]!.z - target.z)).toBeCloseTo(0.42, 3);
    expect(nav.approach(0.6, -0.5, target, 0.42, 0.86, path)).toBeCloseTo(0.4, 5);
    expect(path).toHaveLength(0);
  });

  it("is a step away and a longer reach, sooner than right up against it by a walk round the furniture", async () => {
    const sim = await house();
    const nav = sim.human!.nav;
    // The mug's place on the coffee table, from between the table and the sofa.
    const mug = theOne(sim, "mug", -2.05, -2.0);
    const from = sim.level.nav.nodes.sofaSide as readonly [number, number];
    const off = nav.approach(from[0], from[1], mug.home, 0.42, 1.08, path);
    expect(off).toBeGreaterThan(0.42);
    expect(off).toBeLessThan(0.8);
    expect(path).toHaveLength(1);
    expect(Math.hypot(end(from).x - from[0], end(from).z - from[1])).toBeLessThan(1.2);
  });

  it("is in front of a desk, never under it, however far back on it the thing is", async () => {
    const sim = await house();
    const nav = sim.human!.nav;
    const lamp = sim.props.byTag("deskLamp")[0]!;
    const from = sim.level.nav.nodes.study as readonly [number, number];
    const off = nav.approach(from[0], from[1], lamp.home, 0.42, 1.08, path);
    expect(off).toBeLessThan(0.9);
    const desk = sim.level.zones.desk;
    expect(end(from).z).toBeLessThan(desk.min.z - 0.15);
    expect(end(from).x).toBeGreaterThan(desk.min.x);
    expect(end(from).x).toBeLessThan(desk.max.x);
  });

  it("is round the far side of the bed for the table there, by the way past the foot of it", async () => {
    const sim = await house();
    const nav = sim.human!.nav;
    const lamp = sim.props.byTag("bedLamp")[0]!;
    const from = sim.level.nav.nodes.bedroom as readonly [number, number];
    const south = sim.level.nav.nodes.bedroomSouth as readonly [number, number];
    expect(nav.approach(from[0], from[1], lamp.home, 0.42, 1.08, path)).toBeLessThan(0.6);
    expect(path.some((point) => Math.hypot(point.x - south[0], point.z - south[1]) < 0.01)).toBe(true);
    expect(end(from).z).toBeLessThan(-2.7);
    expect(Math.hypot(end(from).x - lamp.home.x, end(from).z - lamp.home.z)).toBeLessThan(0.6);
  });

  it("is on the same side of a wall as the thing", async () => {
    const sim = await house();
    const nav = sim.human!.nav;
    // A frame on the cabinet against the wall between the living room and the bedroom, asked for from the bedroom.
    const frame = theOne(sim, "frame", 2.1, 0.25);
    const from = sim.level.nav.nodes.bedroom as readonly [number, number];
    expect(nav.approach(from[0], from[1], frame.home, 0.42, 1.08, path)).toBeLessThan(0.8);
    expect(end(from).x).toBeLessThan(2.1);
    expect(path.length).toBeGreaterThan(1);
  });

  it("is nowhere, for something in the middle of the bed", async () => {
    const sim = await house();
    const nav = sim.human!.nav;
    const from = sim.level.nav.nodes.bedroom as readonly [number, number];
    expect(nav.approach(from[0], from[1], new THREE.Vector3(5.0, 0.62, -1.7), 0.42, 0.86, path)).toBe(Infinity);
    expect(path).toHaveLength(0);
  });
});

interface Fetched {
  /** How it was taken hold of. */
  grasp: string;
  /** How far the hand was from where it was sent when it took hold, metres. */
  handAtTake: number;
  /** How low their hips were then, metres. */
  hipsAtTake: number;
  /** The furthest the part of it they have hold of got from the palm that has it while it was carried, metres. */
  adrift: number;
  /** How low their hips got while it was being put down, and how far the hand was from where it goes when it let go. */
  hipsAtPut: number;
  shortAtPut: number;
  /** How far from its place it ended up, and how far from upright and the right way round, radians. */
  out: number;
  askew: number;
}

/**
 * Lets the day go by until everything in `props` has been put back, or
 * `seconds` are up, and says how each was handled.
 */
function fetched(sim: Simulation, props: readonly Prop[], seconds: number): Map<Prop, Fetched> {
  const human = sim.human!;
  const body = human.body;
  const log = new Map<Prop, Fetched>();
  const palm = new THREE.Vector3();
  const at = new THREE.Vector3();
  const part = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  let holding: Prop | null = null;
  let back = 0;
  sim.listen({ moment: (moment) => (back += moment === "tidy" ? 1 : 0) });
  const start = sim.time;
  while (sim.time - start < seconds && back < props.length) {
    sim.step(STEP, idle);
    const held = human.held;
    const activity = human.activity;
    if (held && held !== holding) {
      body.held(at, turn);
      log.set(held, { grasp: body.grasp?.grasp ?? "none", handAtTake: at.distanceTo(body.reach), hipsAtTake: body.rig.pose.pelvis.y, adrift: 0, hipsAtPut: Infinity, shortAtPut: Infinity, out: Infinity, askew: Infinity });
    }
    const entry = held ? log.get(held) : undefined;
    if (held && entry) {
      const by = handhold(held);
      part.set(by.at[0], by.at[1], by.at[2]).applyQuaternion(held.object.quaternion).add(held.position);
      const placing = activity.kind === "tidy" && activity.stage === "place";
      if (placing) {
        entry.hipsAtPut = Math.min(entry.hipsAtPut, body.rig.pose.pelvis.y);
        // Until the hand starts to let go of it, the thing is where the hand is: so how far that is from its place is how far short the hand is.
        if (activity.timer < 0.5) entry.shortAtPut = held.position.distanceTo(held.home);
      } else {
        // Carried, from the moment it is taken: the part they have it by stays in the hand that has it. Round or under one palm, or between two.
        let far = part.distanceTo(body.palm("R", palm));
        if (by.hold.grasp === "both") far = Math.max(far, part.distanceTo(body.palm("L", palm)));
        entry.adrift = Math.max(entry.adrift, far - by.hold.girth);
      }
    }
    holding = held;
  }
  for (let t = 0; t < 0.5; t += STEP) sim.step(STEP, idle);
  for (const prop of props) {
    const entry = log.get(prop);
    if (!entry) continue;
    entry.out = prop.position.distanceTo(prop.home);
    entry.askew = prop.object.quaternion.angleTo(turn.setFromAxisAngle(UP, prop.homeYaw));
  }
  return log;
}

describe("putting things back", () => {
  it("is done with the thing in their hands all the way: off the floor, across the room, and down where it lives", async () => {
    const sim = await house();
    const human = sim.human!;
    const remote = sim.props.all.find((prop) => prop.kind === "remote")!;
    const mug = sim.props.byTag("deskMug")[0]!;
    const plate = theOne(sim, "plate", -1.3, 1.55);
    // On the floor of the study, where they will see them as they get up from the desk.
    sim.props.place(remote, new THREE.Vector3(3.6, 0.02, 2.2), 0.4);
    sim.props.place(mug, new THREE.Vector3(4.5, 0.05, 2.3), 1);
    sim.props.place(plate, new THREE.Vector3(3.1, 0.012, 2.7), 0);
    const log = fetched(sim, [remote, mug, plate], 150);
    expect(log.size).toBe(3);
    expect(human.held).toBeNull();
    expect(log.get(remote)!.grasp).toBe("over");
    expect(log.get(mug)!.grasp).toBe("around");
    expect(log.get(plate)!.grasp).toBe("both");
    for (const [prop, entry] of log) {
      // The hand got to it, with them down on their heels for it.
      expect(entry.handAtTake, prop.kind).toBeLessThan(0.06);
      expect(entry.hipsAtTake, prop.kind).toBeLessThan(0.5);
      // It did not leave the hand on the way.
      expect(entry.adrift, prop.kind).toBeLessThan(0.05);
      // The hand took it to its place, and it was left there straight.
      expect(entry.shortAtPut, prop.kind).toBeLessThan(0.08);
      expect(entry.out, prop.kind).toBeLessThan(0.01);
      expect(entry.askew, prop.kind).toBeLessThan(0.02);
    }
    // Nobody squats to put a mug on a desk or a plate on a table: that is a bow.
    expect(log.get(mug)!.hipsAtPut).toBeGreaterThan(0.8);
    expect(log.get(plate)!.hipsAtPut).toBeGreaterThan(0.8);
    // A coffee table is lower: the knees bend for that, but they do not sit on their heels.
    expect(log.get(remote)!.hipsAtPut).toBeGreaterThan(0.5);
    expect(log.get(remote)!.hipsAtPut).toBeLessThan(0.9);
  }, 20000);

  it("takes a lamp back by its stem to the far side of the bed", async () => {
    const sim = await house();
    const lamp = sim.props.byTag("bedLamp")[0]!;
    // The cat is not in the bedroom for this one, and the lamp is on the floor at the foot of the bed.
    sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
    sim.props.place(lamp, new THREE.Vector3(3.3, 0.014, -2.2), 0);
    lamp.disturbed = true;
    const log = fetched(sim, [lamp], 400);
    const entry = log.get(lamp)!;
    expect(entry).toBeDefined();
    expect(entry.grasp).toBe("around");
    expect(entry.handAtTake).toBeLessThan(0.06);
    expect(entry.adrift).toBeLessThan(0.05);
    expect(entry.shortAtPut).toBeLessThan(0.08);
    expect(entry.out).toBeLessThan(0.01);
    expect(entry.askew).toBeLessThan(0.02);
  }, 30000);

  it("puts a thing on a shelf by taking it up in front of the shelf and in over the edge of it", async () => {
    const sim = await house();
    const human = sim.human!;
    const body = human.body;
    // A cup that lives on a shelf of the bookcase, with the next shelf not far over it. The bookcase is against the far wall, and its front faces +z.
    const trophy = theOne(sim, "trophy", 1.42, -3.36);
    const shelf = topUnder(sim, trophy.home);
    const front = frontOf(sim, trophy.home, shelf - 0.01);
    const stands = trophy.home.y - shelf;
    sim.props.place(trophy, new THREE.Vector3(-1.4, 0.11, -1.2), 0);
    expect(until(sim, 200, () => human.held === trophy)).toBeGreaterThan(0);
    const by = handhold(trophy);
    const part = new THREE.Vector3();
    const palm = new THREE.Vector3();
    let through = Infinity;
    let under = Infinity;
    let nearest = Infinity;
    let handOff = Infinity;
    const back = until(sim, 60, () => {
      if (human.activity.kind === "tidy" && human.activity.stage === "place" && human.held === trophy) {
        // Until the foot of it is as high as the shelf, it is in front of the shelf; and from then on, the foot of it is no lower.
        if (trophy.position.y - stands < shelf - 0.003) under = Math.min(under, trophy.position.z - front);
        else if (trophy.position.z < front + 0.03) through = Math.min(through, trophy.position.y - stands - shelf);
        nearest = Math.min(nearest, body.rig.pose.pelvis.z - front, body.rig.headPosition.z - front);
        // And the hand goes all the way in with it: how far it is from the hand when it gets to its place.
        if (handOff === Infinity && trophy.position.distanceTo(trophy.home) < 0.04) {
          part.set(by.at[0], by.at[1], by.at[2]).applyQuaternion(trophy.object.quaternion).add(trophy.position);
          handOff = part.distanceTo(body.palm("R", palm)) - by.hold.girth;
        }
      }
      return human.held === null;
    });
    expect(back).toBeGreaterThan(0);
    expect(under).toBeGreaterThan(0.06);
    expect(through).toBeGreaterThan(-0.003);
    expect(handOff).toBeLessThan(0.06);
    // Their arm is in the bookcase. The rest of them is not.
    expect(nearest).toBeGreaterThan(0.1);
    until(sim, 0.5, () => false);
    expect(trophy.position.distanceTo(trophy.home)).toBeLessThan(0.01);
  }, 30000);

  it("keeps out of the bookcase to put a vase on top of it: up on their toes in front of it, and the vase goes up past the edge and over", async () => {
    const sim = await house();
    const human = sim.human!;
    const body = human.body;
    const vase = sim.props.byTag("bookcaseVase")[0]!;
    const top = topUnder(sim, vase.home);
    const front = frontOf(sim, vase.home, top - 0.01);
    const stands = vase.home.y - top;
    // On the rug in front of the sofa, where it is seen from there.
    sim.props.place(vase, new THREE.Vector3(-1.4, 0.16, -1.2), 0);
    let onToes = 0;
    let highest = 0;
    let nearest = Infinity;
    let under = Infinity;
    let through = Infinity;
    expect(until(sim, 200, () => human.held === vase)).toBeGreaterThan(0);
    const back = until(sim, 60, () => {
      if (human.activity.kind === "tidy" && human.activity.stage === "place") {
        onToes = Math.max(onToes, body.rig.pose.feet.L.pitch);
        highest = Math.max(highest, vase.position.y);
        // Their hips and their head are in front of the bookcase, with room for the front of each.
        nearest = Math.min(nearest, body.rig.pose.pelvis.z - front, body.rig.headPosition.z - front);
        // So is the vase, by more than half its width, for as long as the foot of it is lower than the top.
        if (vase.position.y - stands < top - 0.003) under = Math.min(under, vase.position.z - front);
        else if (vase.position.z < front + 0.03) through = Math.min(through, vase.position.y - stands - top);
      }
      return human.held === null;
    });
    expect(back).toBeGreaterThan(0);
    expect(onToes).toBeGreaterThan(0.4);
    expect(nearest).toBeGreaterThan(0.1);
    expect(under).toBeGreaterThan(0.062);
    expect(through).toBeGreaterThan(-0.003);
    // Up past the edge of the top, over, and down onto it.
    expect(highest).toBeGreaterThan(vase.home.y + 0.02);
    until(sim, 0.5, () => false);
    expect(vase.position.distanceTo(vase.home)).toBeLessThan(0.01);
    expect(vase.broken).toBe(false);
  }, 30000);
});

describe("what has been knocked over", () => {
  /** One of those, on its side on the bare floor of the living room and rolling along it at a third of a metre a second. */
  async function rolling(kind: string, radius: number): Promise<{ sim: Simulation; prop: Prop; from: THREE.Vector3 }> {
    const sim = await Simulation.create({ human: false, fly: false });
    sim.teleport(new THREE.Vector3(5.6, 0, -3.2), 0);
    const prop = sim.props.all.find((candidate) => candidate.kind === kind)!;
    prop.body.setTranslation({ x: 1.0, y: radius + 0.04, z: 1.0 }, true);
    prop.body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), true);
    prop.body.setLinvel({ x: -0.3, y: 0, z: 0 }, true);
    prop.body.setAngvel({ x: 0, y: 0, z: 0.3 / radius }, true);
    until(sim, 0.3, () => false);
    return { sim, prop, from: prop.position.clone() };
  }
  const speed = (prop: Prop): number => {
    const v = prop.body.linvel();
    return Math.hypot(v.x, v.y, v.z);
  };

  it("stops on its handle, if it has one: a mug does not roll once round", async () => {
    const { sim, prop: mug, from } = await rolling("mug", 0.041);
    until(sim, 3, () => false);
    expect(speed(mug)).toBeLessThan(0.005);
    expect(mug.position.distanceTo(from)).toBeLessThan(2 * Math.PI * 0.041);
    // It is the handle that is holding it: that is on the floor, out to one side and below the middle of the mug.
    const handle = new THREE.Vector3(1, 0, 0).applyQuaternion(mug.object.quaternion);
    expect(handle.y).toBeLessThan(-0.3);
    expect(mug.position.y).toBeLessThan(0.06);
  });

  it("stops in the end without one, too: a glass rolls a good way, and then no further", async () => {
    const { sim, prop: glass, from } = await rolling("glass", 0.034);
    expect(until(sim, 20, () => glass.body.isSleeping())).toBeGreaterThan(0);
    expect(glass.position.distanceTo(from)).toBeGreaterThan(0.5);
    const rested = glass.position.clone();
    until(sim, 3, () => false);
    expect(glass.position.distanceTo(rested)).toBeLessThan(0.001);
  });
});

describe("a book", () => {
  it("is in their hands while they read on the sofa and at the bookcase, and not while they doze or walk", async () => {
    const sim = await house();
    const human = sim.human!;
    const body = human.body;
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const palm = new THREE.Vector3();
    const reading = (): boolean => human.activity.kind === "station" && human.activity.stage === "use" && body.gesture === "read";
    // The sofa, once the red dot has been given up on.
    expect(until(sim, 200, () => reading() && human.activity.kind === "station" && human.activity.name === "sofa")).toBeGreaterThan(0);
    until(sim, 1.5, () => false);
    expect(body.sitting).toBeGreaterThan(0.9);
    expect(body.book(at, turn)).toBeGreaterThan(0.95);
    expect(at.distanceTo(body.palm("L", palm))).toBeLessThan(0.14);
    expect(at.distanceTo(body.palm("R", palm))).toBeLessThan(0.14);
    // They are looking at it, not at the room.
    expect(body.lookAt).toBeNull();
    expect(body.rig.pose.headPitch).toBeGreaterThan(0.3);
    // Asleep, it has been put away and their hands are in their lap.
    expect(until(sim, 60, () => human.dozing)).toBeGreaterThan(0);
    until(sim, 1, () => false);
    expect(body.book(at, turn)).toBeLessThan(0.02);
    // And on their feet at the bookcase it is out again, and what they look at.
    expect(until(sim, 120, () => reading() && human.activity.kind === "station" && human.activity.name === "bookcase")).toBeGreaterThan(0);
    until(sim, 1.5, () => false);
    expect(body.sitting).toBeLessThan(0.05);
    expect(body.book(at, turn)).toBeGreaterThan(0.95);
    expect(body.lookAt).toBeNull();
    // Walking off, they have put it away.
    expect(until(sim, 60, () => human.activity.kind === "station" && human.activity.stage === "go")).toBeGreaterThan(0);
    until(sim, 1, () => false);
    expect(body.book(at, turn)).toBeLessThan(0.02);
  }, 20000);
});
