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

// ---- the rooftops --------------------------------------------------------------------------------

/** How long a place in the sun has to be kept for it to have been kept, seconds. */
const KEPT = 4;

export const rooftops: ListSpec = {
  order: "day",
  spare: 1,
  tasks: [
    { id: "cross", text: "Cross the street without going down to it" },
    {
      id: "line",
      text: "Walk the washing line",
      steps: [
        { id: "pegs", text: "The pegs are off, and the duvet with them" },
        { id: "over", text: "...and you are on the other side" },
      ],
    },
    {
      id: "loft",
      text: "Call on the pigeons at home",
      steps: [
        { id: "open", text: "The hatch has come untied" },
        { id: "in", text: "...and you are indoors" },
      ],
    },
    {
      id: "dinner",
      text: "Get asked to dinner through the skylight",
      steps: [
        { id: "seen", text: "They have seen you" },
        { id: "heard", text: "They have heard you" },
        { id: "in", text: "...and somebody has fetched the pole" },
      ],
    },
    { id: "tom", text: "Settle things with the ginger tom" },
    { id: "sun", text: "Have his place in the sun, and keep it" },
    { id: "high", text: "Find the highest place there is" },
    { id: "hills", text: "Go towards the hills" },
  ],
  finds: [
    { id: "trumpet", text: "Sang until the trumpet played to you" },
    { id: "towel", text: "Got to the towel first" },
    { id: "aerial", text: "Improved the football" },
    { id: "soot", text: "Looked down a chimney that was in use" },
    { id: "roost", text: "Sat on the pigeons' roof, where they had been meaning to" },
    { id: "drop", text: "Found out how far down it is" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"second" | "onLine" | "east" | "loft" | "loftTop" | "sun" | "tankTop" | "hills" | "stack", Zone>;
    let sunTime = 0;
    let sootTime = 0;
    let roostTime = 0;
    simulation.listen({
      story: (beat) => {
        if (beat === "line:clear") ticker.step("line", "pegs");
        else if (beat === "loft:open") ticker.step("loft", "open");
        else if (beat === "dinner:seen") ticker.step("dinner", "seen");
        else if (beat === "dinner:heard") ticker.step("dinner", "heard");
        else if (beat === "dinner:invited") ticker.step("dinner", "in");
        else if (beat === "tom:beaten") {
          ticker.rewrite("tom", "beaten", "Stared the ginger tom off his own roof");
          ticker.advance("tom");
        } else if (beat === "tom:fed") {
          ticker.rewrite("tom", "fed", "Paid the ginger tom in sandwich");
          ticker.advance("tom");
        } else if (beat === "trumpet:serenade") ticker.find("trumpet");
        else if (beat === "towel:taken") ticker.find("towel");
        else if (beat === "aerial:leant") ticker.find("aerial");
        // A cat always lands on its feet. It does not always say where.
        else if (beat === "fell") ticker.find("drop");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      if (at) {
        if (inZone(zones.second, at)) ticker.advance("cross");
        if (inZone(zones.onLine, at)) ticker.near("line");
        // There is no other way over.
        if (inZone(zones.east, at)) ticker.step("line", "over");
        if (inZone(zones.loft, at)) ticker.step("loft", "in");
        if (inZone(zones.tankTop, at)) ticker.advance("high");
        if (!ticker.get("hills").hidden && inZone(zones.hills, at)) ticker.advance("hills");
      }
      // His place can only be kept once he has stopped wanting it back.
      sunTime = at && controller.posture === "lie" && ticker.get("tom").done && inZone(zones.sun, at) ? sunTime + dt : 0;
      if (sunTime > KEPT) ticker.advance("sun");
      sootTime = at && inZone(zones.stack, at) ? sootTime + dt : 0;
      if (sootTime > SETTLED) ticker.find("soot");
      roostTime = at && controller.posture !== "stand" && inZone(zones.loftTop, at) ? roostTime + dt : 0;
      if (roostTime > SETTLED) ticker.find("roost");
    };
  },
};

// ---- the night shift -----------------------------------------------------------------------------

const TAKEN: Record<string, string> = {
  keys: "Took the warden's keys for a ride on the tram",
  torch: "Took the warden's torch for a ride on the tram",
  net: "Took the warden's net for a ride on the tram",
};

export const night: ListSpec = {
  order: "day",
  spare: 1,
  tasks: [
    { id: "dinners", text: "Dine at three restaurants, round the back", goal: 3 },
    { id: "tram", text: "Ride the tram to the end of the line" },
    { id: "beam", text: "Be in the torchlight, and then not be" },
    {
      id: "warden",
      text: "Take something of the warden's for a ride",
      steps: [
        { id: "taken", text: "Something out of the van is yours now" },
        { id: "ride", text: "...and it has been to the end of the line" },
      ],
    },
    { id: "poster", text: "Pass the lamp post on the corner" },
    { id: "box", text: "Have a sit in that box" },
  ],
  finds: [
    { id: "date", text: "Sat on the sill and watched two people not eat their dinner" },
    { id: "taxi", text: "Found the horn" },
    { id: "umbrella", text: "Waited for the tram with a man who wanted to wait alone" },
    { id: "lamp", text: "Sat under your own photograph, facing the other way" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"poster" | "box" | "van", Zone>;
    let boxTime = 0;
    let lampTime = 0;
    simulation.listen({
      story: (beat) => {
        const [what, which] = beat.split(":");
        if (what === "dinner") ticker.advance("dinners");
        else if (beat === "tram:rode") ticker.advance("tram");
        else if (beat === "beam:slipped") ticker.advance("beam");
        else if (beat === "warden:taken") ticker.step("warden", "taken");
        else if (what === "robbed" && which) {
          ticker.rewrite("warden", which, TAKEN[which] ?? "Took something of the warden's for a ride");
          ticker.step("warden", "taken");
          ticker.step("warden", "ride");
        } else if (beat === "date:watched") ticker.find("date");
        else if (beat === "taxi:horn") ticker.find("taxi");
        else if (beat === "umbrella:moved") ticker.find("umbrella");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      if (at) {
        if (inZone(zones.poster, at)) ticker.advance("poster");
        if (inZone(zones.van, at)) ticker.near("warden");
      }
      const sat = at !== null && controller.posture !== "stand";
      lampTime = sat && inZone(zones.poster, at) ? lampTime + dt : 0;
      if (lampTime > SETTLED) ticker.find("lamp");
      boxTime = sat && !ticker.get("box").hidden && inZone(zones.box, at) ? boxTime + dt : 0;
      if (boxTime > SETTLED) ticker.advance("box");
    };
  },
};
