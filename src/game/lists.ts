import * as THREE from "three";
import { inZone, type Zone } from "../world/level";
import type { LevelId } from "../world/levels";
import type { Prop } from "../world/props";
import type { Simulation } from "./simulation";
import { market, night, rooftops } from "./lists-city";
import { home } from "./lists-home";
import { campsite, high, pound } from "./lists-wild";
import type { ListSpec } from "./tasks";

/**
 * What there is to do in each place, and what counts as having done it.
 *
 * Every list is the same kind of thing: some lines of writing, and a watcher
 * that is told what happens in the simulation and looks at how things stand
 * once a step. None of them makes anything happen.
 */

/** Started at least this far off the floor, a thing counts as having been up somewhere. */
const HIGH = 0.35;
/** How long a cat has to be sat or lying somewhere for it to be clearly not an accident, seconds; and how long lying down is a nap. */
const SETTLED = 1.2;
const NAP = 2.5;

const point = new THREE.Vector3();
const up = new THREE.Vector3();

function resting(prop: Prop, zone: Zone): boolean {
  return !prop.held && !prop.broken && prop.velocity.lengthSq() < 0.04 && inZone(zone, prop.position);
}

/** True if something that should be standing up is lying on its side. */
function tipped(prop: Prop): boolean {
  return !prop.held && up.set(0, 1, 0).applyQuaternion(prop.object.quaternion).y < 0.5;
}

/** Whether claws put in at `where` are in `zone` or the sides of it. */
function clawed(zone: Zone, where: THREE.Vector3): boolean {
  return where.x > zone.min.x - 0.3 && where.x < zone.max.x + 0.45 && where.z > zone.min.z - 0.45 && where.z < zone.max.z + 0.45 && where.y < zone.max.y;
}

/** Where the middle of the cat is, if it has its feet on something; null while it is in the air. */
function standing(simulation: Simulation): THREE.Vector3 | null {
  return simulation.controller.jump.active ? null : simulation.cat.locomotion.centre(point);
}

// ---- finding its feet --------------------------------------------------------------------------

const tutorial: ListSpec = {
  order: "steps",
  tasks: [
    { id: "out", text: "Get out of bed", hints: [{ action: "move", text: "Walk" }, { action: "look", text: "Look round" }] },
    { id: "run", text: "Run the length of the mat", hints: [{ action: "run", text: "Hold to run" }] },
    { id: "steps", text: "Get to the top of the steps", hints: [{ action: "jump", text: "Walk up to a step and tap" }] },
    { id: "hop", text: "Cross the platforms to the red block", hints: [{ action: "jump", text: "Hold to aim, let go to leap" }] },
    { id: "leap", text: "Leap to the blue block in one go", hints: [{ action: "jump", text: "Hold longer to leap further" }] },
    { id: "shelf", text: "Climb to the top shelf", hints: [{ action: "jump", text: "Face a shelf, hold, let go" }] },
    { id: "beam", text: "Walk the beam from end to end", hints: [{ action: "jump", text: "Jump down, then up on one end" }] },
    { id: "claws", text: "Sharpen your claws on the post", goal: 4, hints: [{ action: "scratch", text: "Face the post and hold" }] },
    { id: "swat", text: "Clear the bench", goal: 3, hints: [{ action: "jump", text: "Get up on it" }, { action: "swipe", text: "Tap to swat. Hold to push" }] },
    { id: "pounce", text: "Pounce on the toy mouse", hints: [{ action: "jump", text: "Face it, hold, then let go" }] },
    { id: "carry", text: "Pick the mouse up", hints: [{ action: "grab", text: "Pick up" }] },
    { id: "bed", text: "Put it in your bed", hints: [{ action: "grab", text: "Put down" }] },
    { id: "meow", text: "Say something about all this", hints: [{ action: "meow", text: "Meow" }] },
    { id: "lie", text: "Sit down. Then lie down.", hints: [{ action: "sit", text: "Sit, and again to lie down" }] },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"catBed" | "stepsTop" | "launch" | "landing" | "topShelf" | "beam" | "beamWest" | "beamEast", Zone>;
    const start = simulation.level.catStart.position;
    const swatted = new Set<Prop>();
    let ran = 0;
    let lain = 0;
    /** True from standing on the block the long leap starts from until its paws next touch anything else. */
    let launched = false;
    /** Which end of the beam it set out from, if it is on its way along it. */
    let walking: "west" | "east" | null = null;
    const knocked = (prop: Prop): void => {
      if (prop.tag !== "skittle" || swatted.has(prop) || ticker.get("swat").hidden) return;
      swatted.add(prop);
      ticker.advance("swat");
    };
    simulation.listen({
      fall: knocked,
      shatter: knocked,
      scratch: () => ticker.advance("claws"),
      pounce: () => ticker.advance("pounce"),
      pickUp: () => ticker.advance("carry"),
      meow: () => ticker.advance("meow"),
    });
    return (dt) => {
      const controller = simulation.controller;
      const locomotion = simulation.cat.locomotion;
      const at = standing(simulation);
      if (at && Math.hypot(at.x - start.x, at.z - start.z) > 1.2) ticker.advance("out");
      // A real run: long enough at a gallop to have got somewhere.
      ran = locomotion.gait === "gallop" && !ticker.get("run").hidden ? ran + dt : 0;
      if (ran > 0.8) ticker.advance("run");
      if (at) {
        if (inZone(zones.stepsTop, at)) ticker.advance("steps");
        if (inZone(zones.launch, at)) {
          ticker.advance("hop");
          launched = true;
        } else {
          // Straight from the one to the other: by way of the floor is a walk, and not what was asked for.
          if (launched && inZone(zones.landing, at)) ticker.advance("leap");
          launched = false;
        }
        if (inZone(zones.topShelf, at)) ticker.advance("shelf");
        // All the way along the top of it, and no getting down half-way.
        if (!inZone(zones.beam, at)) walking = null;
        else if (inZone(zones.beamWest, at)) {
          if (walking === "east") ticker.advance("beam");
          walking = "west";
        } else if (inZone(zones.beamEast, at)) {
          if (walking === "west") ticker.advance("beam");
          walking = "east";
        }
      }
      // Whatever was knocked off before it was asked for is still off: it does not have to be put back and knocked off again.
      if (!ticker.get("swat").hidden) for (const prop of simulation.props.all) if (prop.tag === "skittle" && prop.fallen) knocked(prop);
      for (const prop of simulation.props.all) {
        if (prop.spec.carry !== undefined && prop.disturbed && resting(prop, zones.catBed)) ticker.advance("bed");
      }
      lain = at && controller.posture === "lie" ? lain + dt : 0;
      if (lain > SETTLED) ticker.advance("lie");
    };
  },
};

// ---- the flat ------------------------------------------------------------------------------------

const flat: ListSpec = {
  order: "day",
  spare: 2,
  tasks: [
    { id: "mug", text: "Knock the mug off the desk" },
    { id: "fridge", text: "Get on top of the fridge" },
    { id: "sofa", text: "Sharpen your claws on the sofa", goal: 6 },
    { id: "sock", text: "Put a sock in your bed" },
    { id: "fly", text: "Catch the fly" },
    { id: "fed", text: "Get fed" },
    { id: "five", text: "Push five things off high places", goal: 5 },
    { id: "laptop", text: "Sit on the laptop" },
    { id: "bin", text: "Tip over the kitchen bin" },
    { id: "alarm", text: "Make the human come running" },
    { id: "dare", text: "Be told not to. Do it anyway." },
    { id: "fish", text: "Steal the fish" },
    { id: "vase", text: "Break the vase on the bookcase" },
    { id: "trip", text: "Get under the human's feet" },
    { id: "dot", text: "Chase the red dot", goal: 3 },
    { id: "fuss", text: "Be stroked from ears to tail", goal: 3 },
    { id: "nip", text: "Bite the hand that strokes you" },
    { id: "escape", text: "Get picked up. Fight your way out." },
    { id: "mouse", text: "Leave the toy mouse on the human's pillow" },
    { id: "nap", text: "Have a nap in the sun" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"fridgeTop" | "laptop" | "catBed" | "pillow" | "sofa", Zone>;
    const pushed = new Set<Prop>();
    let laptopTime = 0;
    let napTime = 0;
    /** Something has ended up lower than it started, in one piece or otherwise. */
    const dropped = (prop: Prop): void => {
      if (prop.tag === "deskMug") ticker.advance("mug");
      if (prop.home.y < HIGH || pushed.has(prop)) return;
      pushed.add(prop);
      ticker.advance("five");
    };
    simulation.listen({
      fall: (prop) => dropped(prop),
      shatter: (prop) => {
        dropped(prop);
        if (prop.tag === "bookcaseVase") ticker.advance("vase");
      },
      scratch: (where) => {
        if (clawed(zones.sofa, where)) ticker.advance("sofa");
      },
      eat: () => ticker.advance("fed"),
      catch: () => ticker.advance("fly"),
      dot: () => ticker.advance("dot"),
      moment: (moment) => {
        if (moment === "alarm") ticker.advance("alarm");
        else if (moment === "trip") ticker.advance("trip");
        else if (moment === "defy") ticker.advance("dare");
        // A stroke counts once the hand has got all the way down to the tail.
        else if (moment === "stroke") ticker.advance("fuss");
        else if (moment === "nip") ticker.advance("nip");
        // Out of their hands by its own doing, whichever way it did it: put down where they meant to put it does not count.
        else if (moment === "slip" || moment === "bite") ticker.advance("escape");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const locomotion = simulation.cat.locomotion;
      const grounded = !controller.jump.active;
      const under = locomotion.centre(point);

      if (grounded && inZone(zones.fridgeTop, under)) ticker.advance("fridge");

      // Sitting on the keyboard counts once it is clearly not an accident.
      const onLaptop = grounded && controller.posture !== "stand" && inZone(zones.laptop, under);
      laptopTime = onLaptop ? laptopTime + dt : 0;
      if (laptopTime > SETTLED) ticker.advance("laptop");

      for (const prop of simulation.props.all) {
        switch (prop.kind) {
          case "sock":
            if (resting(prop, zones.catBed)) ticker.advance("sock");
            break;
          case "toyMouse":
            if (resting(prop, zones.pillow)) ticker.advance("mouse");
            break;
          case "bin":
            if (tipped(prop)) ticker.advance("bin");
            break;
          case "fish":
            // Out of the kitchen with it, in the mouth: that is a clean getaway.
            if (simulation.carried === prop && (prop.position.z < 0.9 || prop.position.x > 2.5)) ticker.advance("fish");
            break;
          default:
            break;
        }
      }

      const nap = ticker.get("nap");
      if (!nap.hidden && !nap.done) {
        const dozing = grounded && controller.posture === "lie" && simulation.sunlit(point.copy(locomotion.chest));
        napTime = dozing ? napTime + dt : 0;
        if (napTime > NAP) ticker.advance("nap");
      }
    };
  },
};

// ---- the garden ----------------------------------------------------------------------------------

const garden: ListSpec = {
  order: "day",
  spare: 2,
  tasks: [
    { id: "shed", text: "Get on the roof of the shed" },
    { id: "tree", text: "Sharpen your claws on the apple tree", goal: 5 },
    { id: "pots", text: "Push three flowerpots off the wall", goal: 3 },
    { id: "laptop", text: "Sit on the laptop. It followed you out." },
    {
      id: "sausage",
      text: "Get a sausage off the barbecue",
      steps: [
        { id: "away", text: "Something has made them go and look" },
        { id: "off", text: "...and it is off the patio" },
      ],
    },
    { id: "gnome", text: "Knock the gnome off his stump" },
    { id: "bird", text: "Stalk the bird on the lawn. Catch it." },
    { id: "sock", text: "Bury a sock in the flower bed" },
    { id: "can", text: "Tip over the watering can" },
    { id: "basket", text: "Sit in the clean washing" },
    { id: "scold", text: "Be told off three times", goal: 3 },
    {
      id: "gate",
      text: "Find out what is past the side gate",
      steps: [
        { id: "board", text: "There is a board along the top of the fence" },
        { id: "her", text: "...and next door's cat is not in the way" },
      ],
    },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"shedRoof" | "laptop" | "flowerBed" | "basket" | "gate" | "appleTree" | "rail", Zone>;
    const pots = new Set<Prop>();
    let laptopTime = 0;
    let basketTime = 0;
    const dropped = (prop: Prop): void => {
      if (prop.tag === "gnome") ticker.advance("gnome");
      if (prop.tag !== "wallPot" || pots.has(prop)) return;
      pots.add(prop);
      ticker.advance("pots");
    };
    simulation.listen({
      fall: dropped,
      shatter: dropped,
      scratch: (where) => {
        if (clawed(zones.appleTree, where)) ticker.advance("tree");
      },
      catch: () => ticker.advance("bird"),
      moment: (moment) => {
        if (moment === "scold") ticker.advance("scold");
      },
      story: (beat) => {
        if (beat === "sausage:away") ticker.step("sausage", "away");
        else if (beat === "sausage:stolen") {
          ticker.rewrite("sausage", "stolen", "Got a sausage while they were looking the other way");
          ticker.step("sausage", "away");
          ticker.step("sausage", "off");
        } else if (beat === "sausage:given") {
          ticker.rewrite("sausage", "given", "Was given a sausage. Eventually.");
          ticker.advance("sausage");
        } else if (beat === "neighbour:faced") {
          ticker.rewrite("gate", "faced", "Stared next door's cat off the fence, and found out what is past the side gate");
          ticker.step("gate", "her");
        } else if (beat === "neighbour:friends") {
          ticker.rewrite("gate", "friends", "Was shown what is past the side gate by next door's cat");
          ticker.step("gate", "her");
        }
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      if (at && inZone(zones.shedRoof, at)) ticker.advance("shed");
      if (at && inZone(zones.rail, at)) ticker.step("gate", "board");
      const sat = at !== null && controller.posture !== "stand";
      laptopTime = sat && inZone(zones.laptop, at) ? laptopTime + dt : 0;
      if (laptopTime > SETTLED) ticker.advance("laptop");
      basketTime = sat && inZone(zones.basket, at) ? basketTime + dt : 0;
      if (basketTime > SETTLED) ticker.advance("basket");
      for (const prop of simulation.props.all) {
        if (prop.kind === "sock" && resting(prop, zones.flowerBed)) ticker.advance("sock");
        else if (prop.kind === "wateringCan" && tipped(prop)) ticker.advance("can");
      }
      if (at && !ticker.get("gate").hidden && inZone(zones.gate, at)) ticker.advance("gate");
    };
  },
};

// ---- the street ----------------------------------------------------------------------------------

const street: ListSpec = {
  order: "day",
  spare: 2,
  tasks: [
    { id: "bins", text: "Tip over both bins", goal: 2 },
    { id: "wall", text: "Walk the front wall from end to end" },
    { id: "car", text: "Leave paw prints on the roof of the car" },
    { id: "shelves", text: "Clear five things off the garage shelves", goal: 5 },
    { id: "slipper", text: "Take a slipper from the doorstep. Leave it in the sandpit." },
    { id: "slide", text: "Get to the top of the slide" },
    {
      id: "ball",
      text: "Put the ball in the sandpit",
      steps: [
        { id: "dog", text: "The dog is not in the way" },
        { id: "sand", text: "...and the ball is in the sand" },
      ],
    },
    { id: "bench", text: "Sharpen your claws on the park bench", goal: 5 },
    {
      id: "sandwich",
      text: "Steal the removal men's sandwich",
      steps: [
        { id: "away", text: "Something has made him go and look" },
        { id: "off", text: "...and it is off the pavement" },
      ],
    },
    { id: "van", text: "Have a nap somewhere new" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"wallTop" | "wallWest" | "wallEast" | "carRoof" | "slideTop" | "sandpit" | "parkBench" | "van", Zone>;
    const binned = new Set<Prop>();
    const cleared = new Set<Prop>();
    /** Which end of the wall it set out from, if it is on its way along it. */
    let walking: "west" | "east" | null = null;
    let napTime = 0;
    /** How the dog was got past, if it has been: bought off for good, or only worn out for now. */
    let dog: "fed" | "tired" | null = null;
    const dropped = (prop: Prop): void => {
      if (prop.tag !== "shelf" || cleared.has(prop)) return;
      cleared.add(prop);
      ticker.advance("shelves");
    };
    simulation.listen({
      fall: dropped,
      shatter: dropped,
      scratch: (where) => {
        if (clawed(zones.parkBench, where)) ticker.advance("bench");
      },
      story: (beat) => {
        if (beat === "sandwich:away") ticker.step("sandwich", "away");
        else if (beat === "sandwich:stolen") {
          ticker.step("sandwich", "away");
          ticker.step("sandwich", "off");
        } else if (beat === "dog:fed") {
          dog = "fed";
          ticker.step("ball", "dog");
        } else if (beat === "dog:tired") {
          dog ??= "tired";
          ticker.step("ball", "dog");
        }
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      if (at) {
        if (inZone(zones.carRoof, at)) ticker.advance("car");
        if (inZone(zones.slideTop, at)) ticker.advance("slide");
        // All the way along the top of it, and no getting down half-way.
        if (!inZone(zones.wallTop, at)) walking = null;
        else if (inZone(zones.wallWest, at)) {
          if (walking === "east") ticker.advance("wall");
          walking = "west";
        } else if (inZone(zones.wallEast, at)) {
          if (walking === "west") ticker.advance("wall");
          walking = "east";
        }
      }
      for (const prop of simulation.props.all) {
        if (prop.kind === "bin" && !binned.has(prop) && tipped(prop)) {
          binned.add(prop);
          ticker.advance("bins");
        } else if (prop.kind === "ball" && resting(prop, zones.sandpit)) {
          // However the dog was got past, it was: say which, if it is known.
          if (dog === "fed") ticker.rewrite("ball", "fed", "Bought the dog off with a sandwich, and put the ball in the sandpit");
          else if (dog === "tired") ticker.rewrite("ball", "tired", "Ran rings round the dog until it lay down, and put the ball in the sandpit");
          ticker.step("ball", "dog");
          ticker.step("ball", "sand");
        }
        else if (prop.kind === "slipper" && resting(prop, zones.sandpit)) ticker.advance("slipper");
      }
      const van = ticker.get("van");
      if (!van.hidden && !van.done) {
        napTime = at && controller.posture === "lie" && inZone(zones.van, at) ? napTime + dt : 0;
        if (napTime > NAP) ticker.advance("van");
      }
    };
  },
};

export const LISTS: Readonly<Record<LevelId, ListSpec>> = { tutorial, flat, garden, street, market, rooftops, night, pound, campsite, high, home };
