import * as THREE from "three";
import { inZone, type Zone } from "../world/level";
import type { Simulation } from "./simulation";
import type { ListSpec } from "./tasks";

/**
 * The lists of the third chapter, the long way home. The lines get fewer
 * and plainer as it goes: the pound's are chains made of other creatures,
 * the campsite's have somebody working against them, and the high
 * country's are each a whole journey, with nothing written under them,
 * because by then the cat has stopped writing things down.
 *
 * As ever, nothing here makes anything happen. The scenes do, and tell.
 */

/** How long a cat has to be sat somewhere for it to be clearly not an accident, seconds; and how long lying down is a nap. */
const SETTLED = 1.2;
const NAP = 2.5;

const point = new THREE.Vector3();

/** Where the middle of the cat is, if it has its feet on something; null while it is in the air. */
function standing(simulation: Simulation): THREE.Vector3 | null {
  return simulation.controller.jump.active ? null : simulation.cat.locomotion.centre(point);
}

// ---- the pound ------------------------------------------------------------------------------------

const HELD: Record<string, string> = {
  dog: "Held the gate for the dog, and left",
  parrot: "Held the gate for the parrot, and left",
  rabbits: "Held the gate for the rabbits, all of them, and left",
};

export const pound: ListSpec = {
  order: "day",
  spare: 1,
  tasks: [
    { id: "unpen", text: "Get out of the pen" },
    { id: "letOut", text: "Let somebody else out" },
    { id: "lure", text: "Make the warden go and look at something" },
    { id: "office", text: "Get into the office" },
    { id: "card", text: "Sit on your own photograph" },
    {
      id: "release",
      text: "Let everybody out",
      steps: [
        { id: "away", text: "The warden is somewhere else" },
        { id: "button", text: "...and the big red button is pressed" },
      ],
    },
    { id: "leave", text: "Leave" },
  ],
  finds: [
    { id: "watched", text: "Watched the old cat next door lift his bolt, and put it back" },
    { id: "chair", text: "Sat in the warden's chair. It goes round." },
    { id: "signed", text: "Signed your own release" },
    { id: "copier", text: "Sat on the photocopier" },
    { id: "towels", text: "Slept on the warm towels" },
    { id: "mouse", text: "Found the toy mouse in lost property" },
    { id: "tortoise", text: "Left every door open for the tortoise, who made it" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"corridor" | "office" | "card" | "panel" | "ink" | "forms" | "chair" | "copier" | "towels" | "out", Zone>;
    let cardTime = 0;
    let chairTime = 0;
    let copierTime = 0;
    let towelTime = 0;
    let inked = -100;
    simulation.listen({
      story: (beat) => {
        const [what, how, which] = beat.split(":");
        if (what === "pen" && how === "bolt" && which === "0") ticker.advance("unpen");
        else if (beat.startsWith("companion:")) ticker.advance("letOut");
        else if (beat === "warden:lured") ticker.advance("lure");
        else if (beat === "panel:away") {
          ticker.near("release");
          ticker.step("release", "away");
        } else if (beat === "panel:pressed") ticker.step("release", "button");
        else if (what === "held" && how) ticker.rewrite("leave", how, HELD[how] ?? "Held the gate, and left");
        else if (beat === "pound:left" && !ticker.get("leave").hidden) ticker.advance("leave");
        else if (beat === "oldhand:watched") ticker.find("watched");
        else if (beat === "lost:mouse") ticker.find("mouse");
        else if (beat === "tortoise:yard") ticker.find("tortoise");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      // A cat let out by the button has got out of its pen as well, whoever pulled the bolt.
      if (at && inZone(zones.corridor, at) && simulation.time > 1) ticker.advance("unpen");
      if (at && inZone(zones.office, at)) ticker.advance("office");
      if (at && inZone(zones.panel, at)) ticker.near("release");
      const sat = at !== null && controller.posture !== "stand";
      cardTime = sat && inZone(zones.card, at) ? cardTime + dt : 0;
      if (cardTime > SETTLED) ticker.advance("card");
      chairTime = at && inZone(zones.chair, at) ? chairTime + dt : 0;
      if (chairTime > SETTLED) ticker.find("chair");
      if (at && inZone(zones.ink, at)) inked = simulation.time;
      if (at && inZone(zones.forms, at) && simulation.time - inked < 20) ticker.find("signed");
      copierTime = sat && inZone(zones.copier, at) ? copierTime + dt : 0;
      if (copierTime > SETTLED) ticker.find("copier");
      towelTime = at && controller.posture === "lie" && inZone(zones.towels, at) ? towelTime + dt : 0;
      if (towelTime > NAP) ticker.find("towels");
    };
  },
};

// ---- the campsite ---------------------------------------------------------------------------------

export const campsite: ListSpec = {
  order: "day",
  spare: 2,
  tasks: [
    {
      id: "breakfast",
      text: "Steal breakfast",
      steps: [
        { id: "away", text: "The cook is looking somewhere else" },
        { id: "taken", text: "...a sausage is taken" },
        { id: "across", text: "...and it gets to the far bank" },
      ],
    },
    {
      id: "tent",
      text: "Get into a tent",
      steps: [
        { id: "in", text: "In through the flap" },
        { id: "bag", text: "...and into a sleeping bag, for a bit" },
      ],
    },
    { id: "lose", text: "Lose something to the fox" },
    { id: "takeBack", text: "Take it back" },
    { id: "dry", text: "Dry off in the sun" },
    { id: "river", text: "Cross the river without getting wet" },
    { id: "upward", text: "Keep going up" },
  ],
  finds: [
    { id: "dents", text: "Walked over somebody's tent while they were in it" },
    { id: "bucket", text: "Took the fish out of the bucket" },
    { id: "birdwatcher", text: "Got written down as \"cat\"" },
    { id: "map", text: "Sat on the map, and so that is where they are going" },
    { id: "hedgehog", text: "Swatted the hedgehog. Never again." },
    { id: "ducklings", text: "Led the ducklings across the campsite" },
    { id: "share", text: "Left the fox a share" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"tent" | "bag" | "dome" | "map", Zone>;
    let bagTime = 0;
    let mapTime = 0;
    simulation.listen({
      story: (beat) => {
        const [what, how] = beat.split(":");
        if (beat === "cook:away") {
          ticker.near("breakfast");
          ticker.step("breakfast", "away");
        } else if (beat === "breakfast:taken") ticker.step("breakfast", "taken");
        else if (beat === "breakfast:across") ticker.step("breakfast", "across");
        else if (beat === "fox:took") ticker.advance("lose");
        else if (beat === "fox:dropped" || beat === "fox:robbed") ticker.advance("takeBack");
        else if (beat === "river:wet") ticker.near("dry");
        else if (beat === "river:dried") ticker.advance("dry");
        else if (beat === "river:crossed") ticker.advance("river");
        else if (beat === "trail:up" && !ticker.get("upward").hidden) ticker.advance("upward");
        else if (beat === "dome:dents") ticker.find("dents");
        else if (beat === "bucket:fish") ticker.find("bucket");
        else if (beat === "watcher:wrote") ticker.find("birdwatcher");
        else if (beat === "hedgehog:swatted") ticker.find("hedgehog");
        else if (beat === "ducklings:led") ticker.find("ducklings");
        else if (what === "fox" && how === "fed") ticker.find("share");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      if (at && inZone(zones.tent, at)) ticker.step("tent", "in");
      bagTime = at && controller.posture === "lie" && inZone(zones.bag, at) ? bagTime + dt : 0;
      if (bagTime > NAP) ticker.step("tent", "bag");
      mapTime = at && controller.posture !== "stand" && inZone(zones.map, at) ? mapTime + dt : 0;
      if (mapTime > SETTLED) ticker.find("map");
    };
  },
};

// ---- the high country -----------------------------------------------------------------------------

const KEPT: Record<string, string> = {
  pineCone: "Be found, with a pine cone",
  feather: "Be found, with the big bird's feather",
  glove: "Be found, with somebody's glove",
  ribbon: "Be found, with the red ribbon",
};

export const high: ListSpec = {
  order: "day",
  spare: 1,
  // Nothing under any of these: by now the cat has stopped writing things down.
  tasks: [
    { id: "trees", text: "Get above the trees" },
    { id: "drink", text: "Drink from the stream" },
    { id: "snow", text: "Sit in the snow, briefly" },
    { id: "far", text: "See how far you have come" },
    { id: "found", text: "Be found" },
  ],
  finds: [
    { id: "echo", text: "Meowed at the mountain, and it meowed back" },
    { id: "deer", text: "Had the deer follow you, in a line" },
    { id: "cairn", text: "Sat on top of the cairn" },
    { id: "book", text: "Signed the book at the top" },
    { id: "lynx", text: "Walked a way with the lynx" },
  ],
  watch(simulation, ticker) {
    const zones = simulation.level.zones as Record<"drink" | "snow" | "view" | "cairn" | "above", Zone>;
    let drinkTime = 0;
    let snowTime = 0;
    let viewTime = 0;
    let cairnTime = 0;
    simulation.listen({
      story: (beat) => {
        const [what, how] = beat.split(":");
        if (what === "found" && !ticker.get("found").hidden) {
          if (how && KEPT[how]) ticker.rewrite("found", how, KEPT[how] as string);
          ticker.advance("found");
        } else if (beat === "echo:meow") ticker.find("echo");
        else if (beat === "deer:line") ticker.find("deer");
        else if (beat === "book:signed") ticker.find("book");
        else if (beat === "lynx:walked") ticker.find("lynx");
      },
    });
    return (dt) => {
      const controller = simulation.controller;
      const at = standing(simulation);
      const settled = at !== null && controller.posture !== "stand";
      if (at && inZone(zones.above, at)) ticker.advance("trees");
      drinkTime = settled && inZone(zones.drink, at) ? drinkTime + dt : 0;
      if (drinkTime > SETTLED) ticker.advance("drink");
      snowTime = settled && inZone(zones.snow, at) ? snowTime + dt : 0;
      if (snowTime > SETTLED) ticker.advance("snow");
      // Sat at the edge with the whole way up in front of it.
      viewTime = settled && inZone(zones.view, at) ? viewTime + dt : 0;
      if (viewTime > NAP) ticker.advance("far");
      cairnTime = at && inZone(zones.cairn, at) ? cairnTime + dt : 0;
      if (cairnTime > SETTLED) ticker.find("cairn");
    };
  },
};
