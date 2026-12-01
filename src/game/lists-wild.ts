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
