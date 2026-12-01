import * as THREE from "three";
import type { Simulation } from "./simulation";
import { WAYS, type WayId } from "./scenes/home";
import type { ListSpec } from "./tasks";

/**
 * The list of the finale. The line at the top cannot be ticked until the
 * very end, and the cat writes the rest of the page itself, as the plan:
 * one line for each way from the mug to the food, with a step under it for
 * each thing on that way to get ready. Any one way will do; the more of
 * them, the longer the chain. A step stays ticked once done, even if the
 * person puts the thing back: the dotted lines say what is ready now. The
 * last line, hidden until the chain has gone, is the same as the first
 * page's last line.
 *
 * Nothing here makes anything happen. The scene (`scenes/home.ts`) does,
 * and tells.
 */

const NAP = 2.5;
const point = new THREE.Vector3();

export const home: ListSpec = {
  order: "day",
  // Never brought on by the others being done: the scene brings it on when the chain has gone.
  spare: -1,
  tasks: [
    { id: "everything", text: "Everything" },
    {
      id: "shelves",
      text: "A way to the food along the shelves",
      steps: [
        { id: "books", text: "The book on the window seat, at the edge" },
        { id: "lamp", text: "The lamp, at the edge of its table" },
        { id: "table", text: "The vase on the table, at the edge" },
        { id: "fruit", text: "The fruit bowl, at the edge of the counter" },
      ],
    },
    {
      id: "ball",
      text: "A way to the food down the cat tree",
      steps: [
        { id: "vase", text: "The vase on the bookcase, at the edge" },
        { id: "yarn", text: "The yarn, at the top of the cat tree" },
      ],
    },
    {
      id: "study",
      text: "A way to the food through the study",
      steps: [
        { id: "deskLamp", text: "The desk lamp, at the edge" },
        { id: "desk", text: "The mug on the desk, at the edge" },
      ],
    },
    { id: "keepsake", text: "Put what you brought home in your bed" },
    { id: "nap", text: "Have a nap in the sun" },
  ],
  finds: [
    { id: "turned", text: "Sent the robot vacuum the other way" },
    { id: "vacuum", text: "Rolled the robot vacuum up in the yarn, still going" },
    { id: "woke", text: "Woke them up too soon" },
    { id: "gathered", text: "Got five things into the ball" },
  ],
  watch(simulation: Simulation, ticker) {
    let gathered = 0;
    let napping = 0;
    // Nothing came down the mountain: then nothing goes in the bed, and that is done already.
    const nothing = (simulation.record.choices.keepsake ?? "nothing") === "nothing";
    // The steps of each way are the plan, written out from the start.
    for (const way of Object.keys(WAYS) as WayId[]) ticker.near(way);
    if (nothing) {
      ticker.rewrite("keepsake", "nothing", "Bring nothing home, and mean it");
      ticker.advance("keepsake");
    }
    simulation.listen({
      story: (beat) => {
        const [what, how, which] = beat.split(":");
        if (what === "poised" && how === "keepsake") ticker.advance("keepsake");
        else if (what === "poised" && how) {
          const way = (Object.keys(WAYS) as WayId[]).find((id) => (WAYS[id] as readonly string[]).includes(how));
          if (way) ticker.step(way, how);
        }
        else if (what === "chain" && how === "done") {
          const links = Number(which);
          ticker.rewrite("everything", "done", `Everything: ${links} things, one after another`);
          ticker.advance("everything");
          ticker.show("nap");
        } else if (beat === "vacuum:turned") ticker.find("turned");
        else if (beat === "chain:link:vacuum") ticker.find("vacuum");
        else if (beat === "person:woke") ticker.find("woke");
        else if (what === "ball" && how === "gathered" && ++gathered === 5) ticker.find("gathered");
      },
    });
    const blanket = simulation.props.byTag("blanket")[0];
    return (dt) => {
      if (ticker.get("nap").hidden || !blanket) return;
      const controller = simulation.controller;
      const locomotion = simulation.cat.locomotion;
      const lying = !simulation.controller.jump.active && controller.posture === "lie";
      const on = locomotion.centre(point).distanceTo(blanket.position) < 0.45;
      napping = lying && on && simulation.sunlit(point.copy(locomotion.chest)) ? napping + dt : 0;
      if (napping > NAP) ticker.advance("nap");
    };
  },
};
