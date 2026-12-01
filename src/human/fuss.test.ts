import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand, type CatCommand } from "../cat/controller";
import { Script } from "../game/script";
import { Simulation } from "../game/simulation";
import { Tasks } from "../game/tasks";
import type { Human, HumanMoment } from "./human";

/**
 * A lap, a hand, and a cat: played blind, from the cat jumping up to the
 * cat being asked to get down again, with everything that can go wrong in
 * between.
 */

const STEP = 1 / 60;
const HALF = Math.PI / 2;
const DEGREES = Math.PI / 180;

/** On the floor in front of the knees of whoever is on the sofa. */
const KNEES = new THREE.Vector3(-2.62, 0, -1.2);
const BECKON_LINES = ["Up you come.", "Come on up, then.", "Room for one.", "Coming up?"];
const FUSS_LINES = ["Hello, you.", "Oh, hello.", "There you are.", "Come here, then."];
const UP_LINES = ["Up we get.", "Sorry, puss.", "Come on. Down you go."];
const NIP_LINES = ["Ow!", "Ow! Teeth!", "Ouch!"];
const RUEFUL_LINES = ["What was that for?", "Fine. Be like that.", "And I was being so nice.", "Every time. Every single time."];

interface Evening {
  readonly sim: Simulation;
  readonly human: Human;
  readonly moments: HumanMoment[];
  readonly said: string[];
}

/** Runs the game until `done` says so or `seconds` have gone by. Returns how long it took, or -1. */
function until(sim: Simulation, seconds: number, done: () => boolean, command: CatCommand = createCommand()): number {
  const start = sim.time;
  while (sim.time - start < seconds) {
    sim.step(STEP, command);
    if (done()) return sim.time - start;
  }
  return -1;
}

function press(sim: Simulation, button: "meow" | "grab" | "jump"): void {
  const command = createCommand();
  command[button] = true;
  sim.step(STEP, command);
}

/** Has the cat do what a script says, as a player would with the stick. */
function walk(sim: Simulation, source: string): void {
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
  }
}

/** Lets the day go by, cat out of sight in the kitchen, until they are on the sofa with their book. */
async function evening(stage: "use" | "doze" = "use"): Promise<Evening> {
  const sim = await Simulation.create();
  const human = sim.human;
  if (!human) throw new Error("Nobody in.");
  const moments: HumanMoment[] = [];
  const said: string[] = [];
  sim.listen({ moment: (moment) => moments.push(moment), says: (text) => said.push(text) });
  sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
  const sat = until(sim, 200, () => human.activity.kind === "station" && human.activity.name === "sofa" && human.activity.stage === stage);
  if (sat < 0) throw new Error("They never sat down.");
  return { sim, human, moments, said };
}

/** Puts the cat at their knees and has it jump. Returns how long it took to be on their lap, or -1. */
function ontoLap({ sim, human }: Evening): number {
  sim.teleport(KNEES, -HALF);
  until(sim, 0.3, () => false);
  press(sim, "jump");
  return until(sim, 3, () => human.catOnLap);
}

/** The hand being made a fuss with: how far the middle of it is from the line down the cat's back, and how far above its skin. (The middle of a hand is a finger's thickness off whatever the palm is on.) */
function hand({ sim, human }: Evening): { off: number; above: number } {
  const palm = human.body.palm(human.body.handed, new THREE.Vector3());
  const normal = new THREE.Vector3();
  const back = sim.catBack(sim.controller.touch.along, new THREE.Vector3(), normal);
  return { off: palm.distanceTo(back), above: palm.sub(back).dot(normal) };
}

function fussing(human: Human): boolean {
  return human.activity.kind === "station" && human.activity.stage === "fuss";
}

/** Gives them that much longer where they are sitting, seconds: a long chapter. */
function stay(human: Human, seconds: number): void {
  if (human.activity.kind !== "station") throw new Error("They are not sat anywhere.");
  human.activity.timer = seconds;
}

describe("a lap", () => {
  it("is there while they sit on the sofa, and a cat at their knees is told it can jump up on it", async () => {
    const sim = await Simulation.create();
    const human = sim.human!;
    const top = new THREE.Vector3();
    // Standing at the desk, there is no such thing.
    expect(human.lapPoint(top)).toBe(false);
    sim.teleport(KNEES, -HALF);
    until(sim, 0.3, () => false);
    expect(sim.lapAhead).toBe(false);

    sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
    expect(until(sim, 200, () => human.activity.kind === "station" && human.activity.name === "sofa" && human.activity.stage === "use")).toBeGreaterThan(0);
    expect(human.lapPoint(top)).toBe(true);
    // Over their knees, in front of them, a hand's breadth higher than the cushion they are on.
    expect(top.y).toBeGreaterThan(0.5);
    expect(top.y).toBeLessThan(0.6);
    expect(top.x - human.body.eyes(new THREE.Vector3()).x).toBeGreaterThan(0.1);

    // Facing them from the floor: yes. With its back to them: no.
    sim.teleport(KNEES, HALF);
    until(sim, 0.3, () => false);
    expect(sim.lapAhead).toBe(false);
    sim.teleport(KNEES, -HALF);
    until(sim, 0.3, () => false);
    expect(sim.lapAhead).toBe(true);
    press(sim, "jump");
    const took = until(sim, 3, () => human.catOnLap);
    expect(took).toBeGreaterThan(0.2);
    expect(took).toBeLessThan(1.6);
    until(sim, 0.5, () => false);
    // All four feet on it, and nothing of the cat inside the person.
    expect(Math.abs(sim.catGround - top.y)).toBeLessThan(0.015);
    const centre = sim.cat.centre(new THREE.Vector3());
    expect(Math.hypot(centre.x - top.x, centre.z - top.z)).toBeLessThan(0.12);
    for (const foot of Object.values(sim.cat.locomotion.feet)) expect(Math.abs(foot.position.y - top.y)).toBeLessThan(0.03);
    // Up there it is not asked whether it would like to jump up there.
    expect(sim.lapAhead).toBe(false);
  });
});

describe("a jump at their knees", () => {
  it("is for their lap, from one side of them as well as from square on, and not from in front of the empty end of the sofa", async () => {
    const today = await evening();
    const { sim, human } = today;
    stay(human, 60);
    // Walked up from the room round the end of the coffee table, a cat ends up pointing a hand's breadth to one
    // side of their knees: at the cushion beside them, which is what it used to land on.
    sim.teleport(new THREE.Vector3(-2.2, 0, -0.7), -110 * DEGREES);
    walk(sim, "to-2.5_-0.82:1.5");
    expect(sim.controller.posture).toBe("stand");
    const lap = new THREE.Vector3();
    human.lapPoint(lap);
    const centre = sim.cat.centre(new THREE.Vector3());
    const off = Math.abs(Math.atan2(lap.x - centre.x, lap.z - centre.z) - sim.cat.locomotion.yaw);
    expect(off).toBeGreaterThan(0.15);
    expect(off).toBeLessThan(0.5);
    expect(sim.lapAhead).toBe(true);
    press(sim, "jump");
    expect(until(sim, 3, () => human.catOnLap)).toBeGreaterThan(0);
    // And it has landed on the middle of them, turned to face the way it came.
    sim.cat.centre(centre);
    expect(Math.hypot(centre.x - lap.x, centre.z - lap.z)).toBeLessThan(0.12);
    expect(until(sim, 3, () => fussing(human))).toBeGreaterThan(0);

    // In front of the far end of the sofa, facing it: that cushion is what is meant, and that is where it goes.
    const other = await evening();
    stay(other.human, 60);
    other.sim.teleport(new THREE.Vector3(-2.62, 0, -2.0), -HALF);
    walk(other.sim, "yaw-90+slow:0.15,idle:0.4");
    expect(other.sim.controller.posture).toBe("stand");
    expect(other.sim.lapAhead).toBe(false);
    press(other.sim, "jump");
    until(other.sim, 2.5, () => false);
    expect(other.human.catOnLap).toBe(false);
    expect(other.sim.catGround).toBeGreaterThan(0.4);
    expect(other.sim.catGround).toBeLessThan(0.5);
    expect(other.sim.cat.centre(centre).z).toBeLessThan(-1.7);

    // Off the coffee table in front of them it is a hop across a gap, and for their lap all the same.
    const third = await evening();
    stay(third.human, 60);
    third.sim.teleport(new THREE.Vector3(-2.2, 0.5, -1.35), -HALF);
    walk(third.sim, "yaw-90+slow:0.15,idle:0.4");
    expect(third.sim.controller.posture).toBe("stand");
    expect(third.sim.catGround).toBeGreaterThan(0.35);
    expect(third.sim.catGround).toBeLessThan(0.45);
    expect(third.sim.lapAhead).toBe(true);
    press(third.sim, "jump");
    expect(until(third.sim, 3, () => third.human.catOnLap)).toBeGreaterThan(0);
    // Three evenings take a while to come round, with everything else that is being tested going on at the same time.
  }, 20000);

  it("is still for their lap when the cat is held back to aim, unless it is aimed somewhere else", async () => {
    const today = await evening();
    const { sim, human } = today;
    stay(human, 60);
    sim.teleport(new THREE.Vector3(-2.2, 0, -0.7), -110 * DEGREES);
    walk(sim, "to-2.5_-0.82:1.5");
    // Held, and let go without steering: the lap.
    walk(sim, "jump:0.5");
    expect(until(sim, 3, () => human.catOnLap)).toBeGreaterThan(0);

    // Held and pointed at the end of the sofa beside them: the player has said where, and it is not their lap.
    const other = await evening();
    stay(other.human, 60);
    other.sim.teleport(new THREE.Vector3(-2.2, 0, -0.7), -110 * DEGREES);
    walk(other.sim, "to-2.5_-0.82:1.5");
    expect(other.sim.lapAhead).toBe(true);
    walk(other.sim, "jump+yaw-75:0.6");
    let onThem = false;
    until(other.sim, 2.5, () => {
      onThem ||= other.human.catOnLap;
      return false;
    });
    expect(onThem).toBe(false);
    // Up on the sofa all the same: the cushion or the arm of it.
    expect(other.sim.catGround).toBeGreaterThan(0.4);
    expect(other.sim.catGround).toBeLessThan(0.7);
  });
});

describe("a fuss", () => {
  it("is made of a cat that settles on their lap: a hand down its back from its ears to its tail, and round again", async () => {
    const today = await evening();
    const { sim, human, moments, said } = today;
    expect(ontoLap(today)).toBeGreaterThan(0);
    // Not the moment it lands: it has to look as if it means to stay.
    const began = until(sim, 4, () => moments.includes("fuss"));
    expect(began).toBeGreaterThan(0.5);
    expect(began).toBeLessThan(2);
    expect(FUSS_LINES).toContain(said.at(-1));
    expect(human.mood).toBe("fond");
    expect(sim.dot.on).toBe(false);

    // The hand comes over, and is held out by its head before it touches it.
    const touch = sim.controller.touch;
    let offered = false;
    const reached = until(sim, 3, () => {
      offered ||= touch.near > 0.3 && touch.weight < 0.1;
      return touch.weight > 0.9;
    });
    expect(reached).toBeGreaterThan(0.4);
    expect(offered).toBe(true);
    expect(touch.along).toBeLessThan(0.25);
    expect(human.body.gesture).toBe("stroke");

    // Down the back and round again, three times: on the cat all the way down, and never in it.
    let furthest = 0;
    let worst = 0;
    let deepest = 1;
    let stoodUp = false;
    let lookedAway = false;
    const strokes = (): number => moments.filter((moment) => moment === "stroke").length;
    const took = until(sim, 25, () => {
      if (touch.weight > 0.95) {
        const { off, above } = hand(today);
        worst = Math.max(worst, off);
        deepest = Math.min(deepest, above);
        furthest = Math.max(furthest, touch.along);
      }
      stoodUp ||= human.body.sitting < 0.9;
      lookedAway ||= !human.seesCat;
      return strokes() >= 3;
    });
    expect(took).toBeGreaterThan(6);
    expect(furthest).toBeGreaterThan(0.85);
    expect(worst).toBeLessThan(0.05);
    expect(deepest).toBeGreaterThan(0.012);
    expect(stoodUp).toBe(false);
    expect(lookedAway).toBe(false);
    expect(fussing(human)).toBe(true);
    for (const moment of ["scold", "shoo", "alarm"] as const) expect(moments).not.toContain(moment);
  });

  it("is answered by the cat: head up into the hand, eyes shut under it, back up to meet it, rump and tail up at the end of it", async () => {
    const today = await evening();
    const { sim, human } = today;
    const cat = sim.cat;
    const controller = sim.controller;
    const locomotion = cat.locomotion;
    // On its feet throughout, so that what it does can be measured against how it stood.
    controller.autoRest = false;
    expect(ontoLap(today)).toBeGreaterThan(0);
    until(sim, 0.7, () => false);
    const tip = (): number => (cat.tail.points.at(-1) as THREE.Vector3).y;
    const stood = { head: cat.rig.pose.headPosition.y, chest: locomotion.chest.y, pelvis: locomotion.pelvis.y, tip: tip() };
    expect(controller.bliss).toBe(0);

    const touch = controller.touch;
    const moved = new THREE.Vector3();
    const most = { met: 0, lids: 0, ears: 0, arch: -1, hollow: 1, chest: 0, rump: 0, tip: 0, scruff: 0, fat: 0 };
    let kneaded = false;
    let washed = false;
    const took = until(sim, 16, () => {
      const head = cat.rig.pose.headPosition.y - stood.head;
      // Held out over its head: it comes up to the hand before the hand comes down to it.
      if (touch.near > 0.2 && touch.weight < 0.5 && touch.along < 0.2) most.met = Math.max(most.met, head);
      if (touch.weight > 0.9) {
        if (touch.along < 0.15) {
          most.lids = Math.max(most.lids, cat.eyesClosed);
          most.ears = Math.max(most.ears, cat.earsFlat);
        }
        if (touch.along > 0.4 && touch.along < 0.6) {
          most.arch = Math.max(most.arch, locomotion.arch);
          most.chest = Math.max(most.chest, locomotion.chest.y - stood.chest);
        }
        if (touch.along > 0.88) {
          most.hollow = Math.min(most.hollow, locomotion.arch);
          most.rump = Math.max(most.rump, locomotion.pelvis.y - stood.pelvis);
          most.tip = Math.max(most.tip, tip() - stood.tip);
          most.fat = Math.max(most.fat, cat.flesh.displacement("rump.L", moved).length());
        }
        most.scruff = Math.max(most.scruff, cat.flesh.displacement("scruff", moved).length());
      }
      kneaded ||= controller.kneading;
      washed ||= controller.leisure.act !== "none";
      return controller.bliss >= 1 && kneaded && most.tip > 0;
    });
    expect(took).toBeGreaterThan(3);
    // A good centimetre up to meet it.
    expect(most.met).toBeGreaterThan(0.01);
    expect(most.lids).toBeGreaterThan(0.7);
    expect(most.ears).toBeGreaterThan(0.7);
    // Arched up under the hand in the middle of its back, on straighter legs.
    expect(most.arch).toBeGreaterThan(0.5);
    expect(most.chest).toBeGreaterThan(0.004);
    // And at the tail the other way about: back hollow, hips a good two centimetres up, tail straight up.
    expect(most.hollow).toBeLessThan(-0.4);
    expect(most.rump).toBeGreaterThan(0.02);
    expect(most.tip).toBeGreaterThan(0.1);
    // Its loose skin goes with the hand, and what is on its hips is set going by the scratching.
    expect(most.scruff).toBeGreaterThan(0.004);
    expect(most.fat).toBeGreaterThan(0.0015);
    // It does not start washing under a hand.
    expect(washed).toBe(false);
    expect(human.catOnLap).toBe(true);

    // Taken off it, the cat comes down off the boil slowly, and stands as it stood.
    sim.teleport(new THREE.Vector3(0.4, 0, 3.4), 0);
    until(sim, 1.5, () => false);
    expect(touch.weight).toBe(0);
    expect(controller.bliss).toBeGreaterThan(0.5);
    expect(locomotion.arch).toBeCloseTo(0, 1);
    until(sim, 12, () => false);
    expect(controller.bliss).toBe(0);
    expect(controller.kneading).toBe(false);
  });

  it("goes on for a cat that sits down, and one that lies down, and it lifts its rump for the hand sitting", async () => {
    const today = await evening();
    const { sim, human, moments } = today;
    const controller = sim.controller;
    const locomotion = sim.cat.locomotion;
    expect(ontoLap(today)).toBeGreaterThan(0);
    const touch = controller.touch;
    let seated = 0;
    let risen = 0;
    let strokedSitting = 0;
    let strokedLying = 0;
    let before = 0;
    const count = (): number => moments.filter((moment) => moment === "stroke").length;
    const took = until(sim, 45, () => {
      const strokes = count();
      if (strokes > before) {
        if (controller.posture === "sit") strokedSitting += 1;
        if (controller.posture === "lie") strokedLying += 1;
        before = strokes;
      }
      // How it sits with the hand up at its head, against how it sits with the hand at its tail.
      if (controller.posture === "sit" && touch.weight > 0.9 && touch.along < 0.2) seated = locomotion.pelvis.y;
      if (controller.posture === "sit" && seated > 0 && touch.weight > 0.9 && touch.along > 0.88) risen = Math.max(risen, locomotion.pelvis.y - seated);
      return strokedLying >= 2;
    });
    expect(took).toBeGreaterThan(20);
    expect(strokedSitting).toBeGreaterThanOrEqual(2);
    // Half-way up off its haunches after the hand.
    expect(risen).toBeGreaterThan(0.02);
    expect(human.catOnLap).toBe(true);
    expect(fussing(human)).toBe(true);
    // Flat out with its eyes shut, and still on the boil.
    expect(controller.posture).toBe("lie");
    expect(controller.bliss).toBe(1);
  });

  it("ends when the cat has had enough of it and bites: the hand is snatched away, and not offered again for a while", async () => {
    const today = await evening();
    const { sim, human, moments, said } = today;
    const tasks = new Tasks(sim);
    const controller = sim.controller;
    let nips = 0;
    sim.listen({ nip: () => (nips += 1) });
    expect(ontoLap(today)).toBeGreaterThan(0);
    // With no hand there, the button is for picking things up, as ever.
    expect(controller.handy).toBe(false);
    expect(until(sim, 6, () => controller.touch.weight > 0.9 && controller.touch.along > 0.4)).toBeGreaterThan(0);
    expect(controller.handy).toBe(true);

    press(sim, "grab");
    expect(controller.nipping).toBe(true);
    // Not at once: its head has to come round to the hand first.
    const bit = until(sim, 1, () => nips > 0);
    expect(bit).toBeGreaterThan(0.15);
    expect(bit).toBeLessThan(0.45);
    expect(moments.at(-1)).toBe("nip");
    expect(NIP_LINES).toContain(said.at(-1));
    expect(human.mood).toBe("alarmed");
    expect(fussing(human)).toBe(false);
    expect(human.body.gesture).toBe("sting");
    until(sim, STEP, () => false);
    expect(controller.touch.weight).toBe(0);
    expect(tasks.get("nip").done).toBe(true);
    // It wants to see how that went down.
    expect(controller.gloating).toBe(true);
    expect(sim.cat.mood.smug).toBeGreaterThan(0);

    // The hand goes up out of the way, and they have something to say about it; they do not get up, or chase it off.
    until(sim, 0.4, () => false);
    const palm = human.body.palm(human.body.handed, new THREE.Vector3());
    const spot = new THREE.Vector3();
    let nearest = Infinity;
    for (let along = 0; along <= 1; along += 0.1) nearest = Math.min(nearest, palm.distanceTo(sim.catBack(along, spot, new THREE.Vector3())));
    expect(nearest).toBeGreaterThan(0.12);
    expect(until(sim, 2, () => RUEFUL_LINES.includes(said.at(-1) ?? ""))).toBeGreaterThan(0);
    expect(human.mood).toBe("cross");
    expect(human.body.sitting).toBeGreaterThan(0.9);
    expect(human.catOnLap).toBe(true);
    expect(controller.spooked).toBe(0);

    // Biting at nothing bites nothing.
    until(sim, 1.5, () => false);
    expect(controller.handy).toBe(false);
    press(sim, "grab");
    until(sim, 1, () => false);
    expect(nips).toBe(1);

    // It sits there on them for a good while before the hand comes back. (They have a long chapter to get through.)
    stay(human, 60);
    let dotted = false;
    const sulked = until(sim, 60, () => {
      dotted ||= sim.dot.on;
      return fussing(human) || !human.catOnLap;
    });
    expect(human.catOnLap).toBe(true);
    expect(sulked).toBeGreaterThan(15);
    expect(sulked).toBeLessThan(26);
    // Nor do they get the red dot out for a cat that is sat on them.
    expect(dotted).toBe(false);
    for (const moment of ["scold", "shoo", "alarm"] as const) expect(moments).not.toContain(moment);
  });

  it("is not offered, nor the cat asked up, by somebody it has just bitten", async () => {
    const today = await evening();
    const { sim, human, moments } = today;
    expect(ontoLap(today)).toBeGreaterThan(0);
    expect(until(sim, 6, () => sim.controller.touch.weight > 0.9)).toBeGreaterThan(0);
    press(sim, "grab");
    expect(until(sim, 1, () => moments.at(-1) === "nip")).toBeGreaterThan(0);
    stay(human, 60);
    // Down at their knees looking up at them, as if nothing had happened.
    sim.teleport(KNEES, -HALF);
    const forgiven = until(sim, 40, () => moments.includes("beckon"));
    expect(forgiven).toBeGreaterThan(18);
    expect(forgiven).toBeLessThan(26);
    expect(sim.dot.on).toBe(false);
  });

  it("counts on the list: three times down its back is a fuss", async () => {
    const today = await evening();
    const { sim, human } = today;
    const tasks = new Tasks(sim);
    expect(ontoLap(today)).toBeGreaterThan(0);
    const fuss = tasks.get("fuss");
    expect(until(sim, 12, () => fuss.count === 1)).toBeGreaterThan(0);
    expect(fuss.done).toBe(false);
    // Getting down half-way through loses nothing: what it has had, it has had.
    sim.teleport(KNEES, -HALF);
    expect(until(sim, 3, () => !fussing(human))).toBeGreaterThan(0);
    expect(fuss.count).toBe(1);
    until(sim, 6, () => false);
    expect(ontoLap(today)).toBeGreaterThan(0);
    expect(until(sim, 25, () => fuss.done)).toBeGreaterThan(0);
    expect(fuss.count).toBe(3);
  });

  it("is over when they have to get up: the cat is asked to get down, and does, and then they go", async () => {
    const today = await evening();
    const { sim, human, said } = today;
    expect(ontoLap(today)).toBeGreaterThan(0);
    expect(until(sim, 4, () => fussing(human))).toBeGreaterThan(0);
    // What the cat is standing on is them, not the sofa.
    const over = new THREE.Vector3();
    const sample = { y: 0, normal: new THREE.Vector3() };
    expect(human.lapPoint(over)).toBe(true);
    expect(sim.cat.environment.sampleGround(over.x, over.z, over.y + 0.2, 0.2, sample)).toBe(true);
    expect(sample.y).toBeCloseTo(over.y, 2);
    // Nobody with a cat on them gets up when they meant to.
    let stoodUp = false;
    const asked = until(sim, 80, () => {
      stoodUp ||= human.body.sitting < 0.9;
      return UP_LINES.includes(said.at(-1) ?? "");
    });
    expect(asked).toBeGreaterThan(40);
    expect(asked).toBeLessThan(56);
    expect(stoodUp).toBe(false);
    expect(human.catOnLap).toBe(true);
    // It gets itself off them, down to the floor or over onto the arm of the sofa, and they do not move until it has.
    const left = new THREE.Vector3();
    const top = new THREE.Vector3();
    expect(human.lapPoint(top)).toBe(false);
    let early = false;
    const off = until(sim, 4, () => {
      early ||= human.body.sitting < 0.9;
      return !human.catOnLap && !sim.catAirborne;
    });
    expect(off).toBeGreaterThan(0.3);
    expect(off).toBeLessThan(2.5);
    expect(early).toBe(false);
    expect(sim.controller.spooked).toBe(0);
    // Then up they get, and the lap goes with them.
    expect(until(sim, 4, () => human.body.sitting < 0.05)).toBeGreaterThan(0);
    expect(human.lapPoint(left)).toBe(false);
    // The cat is standing on something that is still there.
    until(sim, 1, () => false);
    const ground = sim.catGround;
    expect(sim.cat.locomotion.chest.y - ground).toBeGreaterThan(0.12);
    until(sim, 1, () => false);
    expect(sim.catGround).toBeCloseTo(ground, 2);
    // And where it was, there is only the cushion.
    expect(sim.cat.environment.sampleGround(over.x, over.z, over.y + 0.2, 0.2, sample)).toBe(true);
    expect(sample.y).toBeLessThan(over.y - 0.08);
  });

  it("is over at once when something smashes: they are up, and the cat is off whether it likes it or not", async () => {
    const today = await evening();
    const { sim, human, moments } = today;
    expect(ontoLap(today)).toBeGreaterThan(0);
    expect(until(sim, 6, () => sim.controller.touch.weight > 0.9)).toBeGreaterThan(0);
    let startled = 0;
    sim.listen({ startle: () => (startled += 1) });
    sim.noise(new THREE.Vector3(1.2, 0, 2.4), 1, "crash");
    expect(moments.at(-1)).toBe("alarm");
    expect(fussing(human)).toBe(false);
    until(sim, STEP, () => false);
    expect(sim.controller.touch.weight).toBe(0);
    // Off, in a hurry, and not by choice.
    const off = until(sim, 2, () => !human.catOnLap);
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(0.8);
    expect(startled).toBe(1);
    expect(sim.controller.bliss).toBeLessThan(0.05);
    expect(until(sim, 2, () => human.body.sitting < 0.5)).toBeGreaterThan(0);
    expect(human.activity.kind).toBe("investigate");
    // It comes down on its feet, on the floor, somewhere it can stand.
    expect(until(sim, 3, () => !sim.catAirborne && sim.controller.spooked <= 0)).toBeGreaterThan(0);
    expect(sim.catGround).toBeLessThan(0.7);
    expect(sim.cat.locomotion.chest.y - sim.catGround).toBeGreaterThan(0.12);
  });
});

describe("a game with the red dot", () => {
  it("is over without a word when the cat climbs onto them in the middle of it, and the hand comes instead", async () => {
    const today = await evening();
    const { sim, human, said, moments } = today;
    stay(human, 60);
    sim.teleport(new THREE.Vector3(-1.2, 0, -0.4), -HALF);
    expect(until(sim, 4, () => sim.dot.on)).toBeGreaterThan(0);
    until(sim, 1.5, () => false);
    expect(sim.dot.on).toBe(true);
    const words = said.length;
    expect(ontoLap(today)).toBeGreaterThan(0);
    // The light is gone almost as soon as the cat has landed.
    const away = until(sim, 2, () => !sim.dot.on);
    expect(away).toBeGreaterThanOrEqual(0);
    expect(away).toBeLessThan(0.3);
    // Nothing is said about the game. The next thing they say is hello.
    const began = until(sim, 3, () => fussing(human));
    expect(began).toBeGreaterThan(0.3);
    expect(said.length).toBe(words + 1);
    expect(FUSS_LINES).toContain(said.at(-1));
    expect(moments.at(-1)).toBe("fuss");
    // And the light stays away while the cat is being made a fuss of.
    expect(until(sim, 6, () => sim.dot.on || !fussing(human))).toBe(-1);
  });
});

describe("asking the cat up", () => {
  it("is what they do for one that stops at their knees: a pat of the lap and a word", async () => {
    const today = await evening();
    const { sim, human, moments, said } = today;
    stay(human, 60);
    sim.teleport(KNEES, -HALF);
    // It has to have stopped there, and been seen.
    const asked = until(sim, 4, () => moments.includes("beckon"));
    expect(asked).toBeGreaterThan(0.5);
    expect(asked).toBeLessThan(1.6);
    expect(BECKON_LINES).toContain(said.at(-1));
    expect(human.mood).toBe("fond");
    until(sim, 0.3, () => false);
    expect(human.body.gesture).toBe("pat");
    expect(human.seesCat).toBe(true);
    // The hand goes up and down on their knee.
    const palm = new THREE.Vector3();
    let low = Infinity;
    let high = -Infinity;
    until(sim, 1, () => {
      const y = human.body.palm("R", palm).y;
      low = Math.min(low, y);
      high = Math.max(high, y);
      return false;
    });
    expect(high - low).toBeGreaterThan(0.025);
    // Then back to the book. Not over and over; and that close, it is not the red dot it is after.
    const again = until(sim, 30, () => moments.filter((moment) => moment === "beckon").length > 1 || sim.dot.on);
    expect(sim.dot.on).toBe(false);
    expect(again).toBeGreaterThan(12);
    // And it is taken up on it.
    expect(ontoLap(today)).toBeGreaterThan(0);
    expect(until(sim, 3, () => fussing(human))).toBeGreaterThan(0);
  });

  it("is not what they do for one further off: that one gets the red dot", async () => {
    const today = await evening();
    const { sim, human, moments } = today;
    stay(human, 60);
    sim.teleport(new THREE.Vector3(-1.2, 0, -0.4), -HALF);
    expect(until(sim, 4, () => sim.dot.on)).toBeGreaterThan(0);
    expect(moments).not.toContain("beckon");
    // Coming over to their knees in the middle of the game does not stop the game.
    sim.teleport(KNEES, -HALF);
    expect(until(sim, 8, () => moments.includes("beckon") || !sim.dot.on)).toBe(-1);
    // When it is over, and the cat is still sat there, there is the other thing it might want; but one thing said at a time.
    expect(until(sim, 30, () => !sim.dot.on)).toBeGreaterThan(0);
    const asked = until(sim, 8, () => moments.includes("beckon"));
    expect(asked).toBeGreaterThan(2);
    expect(asked).toBeLessThan(4);
  });

  it("can be asked for: a meow from their knees wakes them, and a moment later they know what it wants", async () => {
    const today = await evening("doze");
    const { sim, human, moments, said } = today;
    expect(human.dozing).toBe(true);
    // Sitting looking at somebody who is asleep gets a cat nowhere.
    sim.teleport(KNEES, -HALF);
    expect(until(sim, 3, () => moments.includes("beckon") || sim.dot.on)).toBe(-1);
    press(sim, "meow");
    expect(human.dozing).toBe(false);
    expect(moments.at(-1)).toBe("wake");
    const woke = said.at(-1);
    const asked = until(sim, 4, () => moments.at(-1) === "beckon");
    expect(asked).toBeGreaterThan(1);
    expect(asked).toBeLessThan(2.5);
    expect(said.at(-2)).toBe(woke);
    expect(BECKON_LINES).toContain(said.at(-1));
    expect(sim.dot.on).toBe(false);
    // And they stay awake, and where they are, for long enough for it to come.
    expect(until(sim, 6, () => human.dozing || human.body.sitting < 0.9)).toBe(-1);
  });
});

describe("somebody asleep", () => {
  it("is woken by a cat arriving on them, and not by one that has been lying there all along", async () => {
    const today = await evening("doze");
    const { sim, human, moments } = today;
    expect(human.dozing).toBe(true);
    expect(ontoLap(today)).toBeGreaterThan(0);
    // Woken, without a word of complaint, and the hand comes out.
    expect(until(sim, 3, () => fussing(human))).toBeGreaterThan(0);
    expect(human.dozing).toBe(false);
    expect(moments.slice(-2)).toEqual(["wake", "fuss"]);
    for (const moment of ["scold", "shoo"] as const) expect(moments).not.toContain(moment);

    // Bitten for it, they sulk; and with the cat still on them and not much of the chapter left, they have
    // nodded off again before they are over it.
    expect(until(sim, 6, () => sim.controller.touch.weight > 0.9)).toBeGreaterThan(0);
    press(sim, "grab");
    expect(until(sim, 1, () => moments.at(-1) === "nip")).toBeGreaterThan(0);
    stay(human, 19);
    const dozed = until(sim, 20, () => human.dozing);
    expect(dozed).toBeGreaterThan(5);
    expect(dozed).toBeLessThan(12);
    expect(human.catOnLap).toBe(true);
    // A long sleep, this one: long enough to be over it. But the cat has not moved, and they do not wake up to stroke it.
    stay(human, 26);
    const slept = until(sim, 40, () => fussing(human) || !human.dozing || !human.catOnLap);
    expect(slept).toBeGreaterThan(24);
    expect(fussing(human)).toBe(false);
    // Only because it was time to get up.
    expect(UP_LINES).toContain(today.said.at(-1));
  });
});
