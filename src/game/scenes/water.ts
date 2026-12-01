import * as THREE from "three";
import { inZone, type Zone } from "../../world/level";
import type { Simulation } from "../simulation";
import type { Timers } from "./scene";

/**
 * Cold water, wherever there is some: the river at the campsite, the
 * stream in the high country. A cat that goes in is carried a little way
 * and put out on the bank, soaked (`CatController.sodden`): slow, short of
 * reach, and very unhappy until it has lain in the sun for a while.
 *
 * It says so with `river:wet` when the cat goes in and `river:dried` when
 * it is dry again.
 */

/** How long lying in the sun takes to dry a soaked cat, seconds; sitting, standing, and out of the sun altogether. */
const DRYING = { lie: 5, sit: 9, stand: 18, shade: 90 } as const;

const va = new THREE.Vector3();

export interface Water {
  update(dt: number): void;
  /** True from going in until it has been put out on the bank. */
  readonly swimming: boolean;
}

export function water(sim: Simulation, timers: Timers, wet: Zone, bank: { readonly position: THREE.Vector3; readonly yaw: number }): Water {
  const player = sim.player;
  let swimming = false;
  let soaked = false;
  return {
    get swimming() {
      return swimming;
    },
    update(dt) {
      const controller = sim.controller;
      if (!swimming && inZone(wet, player.centre)) {
        swimming = true;
        soaked = true;
        controller.sodden = 1;
        sim.noise(player.centre, 0.6, "crash");
        sim.say("SPLOSH", "alarmed", va.copy(player.centre).setY(player.centre.y + 0.5));
        sim.tell("river:wet", player.centre);
        timers.after(0.9, () => {
          // Carried down to the bank and put out there.
          sim.rescue("swept", bank);
          controller.sodden = 1;
          swimming = false;
        });
        return;
      }
      if (swimming || controller.sodden <= 0) return;
      const sunny = sim.sunlit(va.copy(player.chest));
      const posture = player.posture === "lie" ? "lie" : player.posture === "sit" ? "sit" : "stand";
      controller.sodden = Math.max(0, controller.sodden - dt / (sunny ? DRYING[posture] : DRYING.shade));
      if (controller.sodden === 0 && soaked) {
        soaked = false;
        sim.tell("river:dried", player.centre);
      }
    },
  };
}
