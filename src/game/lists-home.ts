import * as THREE from "three";
import type { Simulation } from "./simulation";
import type { ListSpec } from "./tasks";

/**
 * The list of the finale. The line at the top cannot be ticked until the
 * very end, and the cat writes the rest of the page itself, as the plan:
 * one line for each thing it gets ready. The last line, hidden until the
 * chain has gone, is the same as the first page's last line.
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
    { id: "books", text: "Push the book on the window seat to the edge" },
    { id: "lamp", text: "Push the lamp to the edge of its table" },
    { id: "vase", text: "Push the vase to the edge of the bookcase" },
    { id: "ball", text: "Put the yarn at the top of the cat tree" },
    { id: "table", text: "Push the vase on the table to the edge" },
    { id: "fruit", text: "Push the fruit bowl to the edge of the counter" },
    { id: "desk", text: "Push the mug on the desk to the edge" },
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
    if (nothing) {
      ticker.rewrite("keepsake", "nothing", "Bring nothing home, and mean it");
      ticker.advance("keepsake");
    }
    simulation.listen({
      story: (beat) => {
        const [what, how, which] = beat.split(":");
        if (what === "poised" && how) ticker.advance(how as "books");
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
