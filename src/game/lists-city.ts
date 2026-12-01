import * as THREE from "three";
import { inZone, type Zone } from "../world/level";
import type { Prop } from "../world/props";
import type { Simulation } from "./simulation";
import type { ListSpec } from "./tasks";

/**
 * The lists of the second chapter: what there is to do in each place of the
 * big city, and what counts as having done it.
 *
 * These lines are longer than the first chapter's. Some take more than one
 * thing (`steps`), one in each place can go more than one way and is
 * written again when it has, and there are things on the back of the page
 * (`finds`) that are on no list. As ever, nothing here makes anything
 * happen: what the people of a place do is its scene's business, and the
 * list is told of it by `story`.
 */

/** How long a cat has to be sat somewhere for it to be clearly not an accident, seconds; and how long lying down is a nap. */
const SETTLED = 1.2;
const NAP = 2.5;

const point = new THREE.Vector3();

/** Where the middle of the cat is, if it has its feet on something; null while it is in the air. */
function standing(simulation: Simulation): THREE.Vector3 | null {
  return simulation.controller.jump.active ? null : simulation.cat.locomotion.centre(point);
}

// ---- the market ----------------------------------------------------------------------------------

export const market: ListSpec = {
  order: "day",
  spare: 2,
  tasks: [
    { id: "where", text: "Find out where you are" },
    { id: "pigeons", text: "Send the pigeons up" },
    {
      id: "bigFish",
      text: "The big fish",
      steps: [
        { id: "look", text: "The fishmonger is looking the other way" },
        { id: "away", text: "...and it is out by the back way" },
      ],
    },
    { id: "fedBy", text: "Get fed by somebody who thinks you are a stray" },
    { id: "crate", text: "Have a nap in the lettuce crate" },
    { id: "oranges", text: "Bring down the oranges", goal: 5 },
    { id: "photo", text: "Get in somebody's photograph" },
    {
      id: "awning",
      text: "Let the café awning down",
      steps: [
        { id: "under", text: "Somebody is sitting under it" },
        { id: "hook", text: "The rope is off its hook" },
      ],
    },
    { id: "up", text: "Get up high and look for home" },
  ],
  finds: [
    { id: "flowers", text: "Knocked the flowers over until she gave you one" },
    { id: "scales", text: "Sat on the scales. They are wrong." },
    { id: "busker", text: "Sang with the man with the squeezebox" },
    { id: "box", text: "It fitted" },
    { id: "backdoor", text: "An old cat showed you the back door of the cheese shop" },
    { id: "terrier", text: "Sat down just out of reach of the dog" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"square" | "crate" | "box" | "scales" | "escapeTop" | "fishStall" | "fruitStall" | "underAwning", Zone>;
    const down = new Set<Prop>();
    let napTime = 0;
    let boxTime = 0;
    let scalesTime = 0;
    const oranges = simulation.props.byTag("tower");
    simulation.listen({
      story: (beat) => {
        if (beat === "flock:up:pigeons") ticker.advance("pigeons");
        else if (beat === "fish:taken") ticker.step("bigFish", "look");
        else if (beat === "fish:away") {
          ticker.rewrite("bigFish", "stolen", "Stole the big fish");
          ticker.step("bigFish", "look");
          ticker.step("bigFish", "away");
        } else if (beat === "fish:given") {
          ticker.rewrite("bigFish", "given", "Was given the big fish. Naturally.");
          ticker.advance("bigFish");
        } else if (beat === "fed:regular") ticker.advance("fedBy");
        else if (beat === "photo") ticker.advance("photo");
        else if (beat === "awning:down:empty") ticker.step("awning", "hook");
        else if (beat === "awning:down:on") {
          ticker.step("awning", "under");
          ticker.step("awning", "hook");
        } else if (beat === "florist:gave") ticker.find("flowers");
        else if (beat === "busker:sang") ticker.find("busker");
        else if (beat === "tabby:backdoor") ticker.find("backdoor");
        else if (beat === "terrier:washed") ticker.find("terrier");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      if (at) {
        if (inZone(zones.square, at)) ticker.advance("where");
        // Near enough to see what it would take.
        if (inZone(zones.fishStall, at) || Math.hypot(at.x - (zones.fishStall.min.x + zones.fishStall.max.x) / 2, at.z - zones.fishStall.max.z) < 2.6) ticker.near("bigFish");
        if (inZone(zones.underAwning, at)) ticker.near("awning");
        if (!ticker.get("up").hidden && inZone(zones.escapeTop, at)) ticker.advance("up");
      }
      // An orange is down when it is off the stall, whether or not it has stopped rolling.
      for (const orange of oranges) {
        if (down.has(orange) || orange.held || orange.position.y > orange.home.y - 0.4) continue;
        down.add(orange);
        ticker.advance("oranges");
      }
      const sat = at !== null && controller.posture !== "stand";
      napTime = at && controller.posture === "lie" && inZone(zones.crate, at) ? napTime + dt : 0;
      if (napTime > NAP) ticker.advance("crate");
      boxTime = sat && inZone(zones.box, at) ? boxTime + dt : 0;
      if (boxTime > SETTLED) ticker.find("box");
      scalesTime = sat && inZone(zones.scales, at) ? scalesTime + dt : 0;
      if (scalesTime > SETTLED) ticker.find("scales");
    };
  },
};
