import * as THREE from "three";
import { Critter } from "../../cast/critter";
import { Raptor } from "../../cast/raptor";
import { Stranger } from "../../cast/stranger";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import { BUSHES } from "../../world/high";
import type { Choices } from "../record";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";
import { water } from "./water";

/**
 * The high country: who is up here, and what they do.
 *
 * The big bird goes round over the open ground, and now and then comes
 * over low (`Raptor`). A cat it finds out in the open is put back down at
 * the last place it was under something: a bush, the trees, anywhere above
 * the snow line. The marmots whistle when it is up, unless one of them has
 * just been stalked, in which case they keep it to themselves for a while.
 *
 * The lynx is seen first a long way off, on a rock. It comes down to the
 * meadow once the cat is out on it, and if the cat holds still and blinks
 * at it, it blinks back and walks alongside, and under it the bird does
 * not come. It does not go up the rocks: it lives here.
 *
 * A fox that was left a share at the campsite is here as well, and goes
 * first across the open ground, and while it does the bird is watching it.
 *
 * At the top is the ranger station, and on its notice board, faded, the
 * poster. A cat that sits on the ranger's paperwork has been found, with
 * whatever it was carrying. The list (`lists-wild.ts`) is told by `tell`.
 */

type Spots = Record<
  | "start" | "bank" | "burrow0" | "burrow1" | "burrow2" | "lynxRock" | "lynxOff" | "lynxMeet" | "goat0" | "goat1" | "deer" | "foxStart" | "foxGoes"
  | "station" | "deskTop" | "book" | "cairn" | "echo",
  THREE.Vector3
>;
type Zones = Record<"stream" | "drink" | "trees" | "meadow" | "open" | "snow" | "above" | "view" | "cairn" | "echo" | "desk" | "book" | "station", Zone>;

const RANGER: HumanColours = { skin: 0xc98f6a, hair: 0x4a3a2c, top: 0x5a6a4a, trousers: 0x4a4a3a, slippers: 0x2c2620 };
const HIKER: HumanColours = { skin: 0xf0c8a8, hair: 0xc9a46a, top: 0xc9453a, trousers: 0x3a4a5a, slippers: 0x4a3a2c };
/** Which of the things on the mountain goes home as which keepsake. */
const KEEPSAKE: Record<string, NonNullable<Choices["keepsake"]>> = { pineCone: "cone", feather: "feather", glove: "glove", ribbon: "ribbon" };
/** How near a bush's middle a cat has to be to be under it, metres. */
const UNDER = 0.65;
/** How long the lynx walks with the cat at most, seconds; and how long the marmots keep quiet after one has been stalked. */
const ALONGSIDE = 45;
const QUIET = 30;

const va = new THREE.Vector3();

export const high: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const posts = level.posts as Record<string, readonly Post[]>;
  const cast = sim.cast;
  const player = sim.player;
  const timers = new Timers();
  const feet = (): THREE.Vector3 => va.copy(player.centre).setY(player.ground + 0.1);

  // ---- people ------------------------------------------------------------------------------------
  const ranger = new Stranger(sim, { id: "ranger", colours: RANGER, post: posts.ranger as readonly Post[], sight: 5 });
  const hiker = new Stranger(sim, { id: "hiker", colours: HIKER, post: posts.hiker as readonly Post[], sight: 4 });
  cast.strangers.push(ranger, hiker);

  // ---- the stream --------------------------------------------------------------------------------
  const stream = water(sim, timers, zones.stream, { position: spots.bank, yaw: Math.PI });

  // ---- the bird, and what is cover from it -------------------------------------------------------
  const covered = (point: THREE.Vector3): boolean => {
    if (inZone(zones.trees, point) || inZone(zones.above, point) || inZone(zones.station, point)) return true;
    return BUSHES.some(([x, z, y]) => Math.hypot(point.x - x, point.z - z) < UNDER && Math.abs(point.y - 0.2 - y) < 0.4);
  };
  const bird = new Raptor(sim, { id: "bird", hunt: zones.open, between: 11, warning: 3.2 });
  bird.cover = covered;
  cast.raptors.push(bird);
  const lastCover = { position: spots.bank.clone(), yaw: 0 };
  const updateCover = (): void => {
    if (player.airborne || stream.swimming || !covered(player.centre)) return;
    lastCover.position.set(player.centre.x, player.ground + 0.02, player.centre.z);
    lastCover.yaw = player.yaw;
  };

  // ---- the animals -------------------------------------------------------------------------------
  const burrows = [spots.burrow0, spots.burrow1, spots.burrow2];
  const marmots = burrows.map(
    (burrow, index) =>
      new Critter(sim, {
        id: `marmot${index}`,
        kind: "marmot",
        home: burrow,
        range: { min: new THREE.Vector3(burrow.x - 1.4, -0.1, burrow.z - 1.4), max: new THREE.Vector3(burrow.x + 1.4, 1, burrow.z + 1.4) },
        shy: 1.1,
      }),
  );
  const goats = [spots.goat0, spots.goat1].map((ledge, index) => new Critter(sim, { id: `goat${index}`, kind: "goat", home: ledge, yaw: -Math.PI / 2 }));
  const deer = [0, 1, 2].map(
    (index) =>
      new Critter(sim, {
        id: `deer${index}`,
        kind: "deer",
        home: va.copy(spots.deer).add(new THREE.Vector3(index * 0.9, 0, -index * 0.5)).clone(),
        yaw: -Math.PI / 2,
        range: { min: new THREE.Vector3(1.5, -0.1, -10.4), max: new THREE.Vector3(7.4, 1, -5.4) },
        size: index === 2 ? 0.7 : 1,
      }),
  );
  const lynx = new Critter(sim, { id: "lynx", kind: "lynx", home: spots.lynxRock, yaw: -Math.PI / 2 });
  const fox = sim.record.choices.fox === "fed" ? new Critter(sim, { id: "fox", kind: "fox", home: spots.foxStart, yaw: Math.PI / 2 }) : null;
  cast.critters.push(...marmots, ...goats, ...deer, lynx);
  if (fox) cast.critters.push(fox);

  // The marmots see the bird before anybody does, and say so. Unless one of them has just been stalked.
  let quiet = 0;
  const updateMarmots = (dt: number): void => {
    quiet = Math.max(0, quiet - dt);
    if (quiet <= 0 && player.sneaking && marmots.some((marmot) => marmot.apart < 2)) {
      quiet = QUIET;
      sim.tell("marmots:quiet", player.centre);
    }
  };
  const whistle = (): void => {
    if (quiet > 0) return;
    for (const marmot of marmots) {
      sim.say("WHEEP!", "alarmed", va.copy(marmot.position).setY(0.5));
      marmot.goTo(marmot.spec.home, true, () => marmot.release());
    }
    sim.noise(spots.burrow1, 0.7, "crash");
    sim.tell("marmots:whistle", spots.burrow1);
  };

  // The deer have never seen a cat, and fall in behind one that goes slowly enough.
  let herded = 0;
  let herding = false;
  const lastAt = new THREE.Vector3();
  const updateDeer = (): void => {
    const nearest = Math.min(...deer.map((one) => one.apart));
    if (!herding && herded >= 0 && nearest < 2 && player.speed > 0.1 && player.speed < 0.9 && !player.airborne) {
      herding = true;
      herded = 0;
      lastAt.copy(player.centre);
      deer.forEach((one, index) => one.follow(index === 0 ? () => player.centre : () => (deer[index - 1] as Critter).position, index === 0 ? 0.9 : 0.8));
    }
    if (!herding) return;
    const moved = Math.hypot(player.centre.x - lastAt.x, player.centre.z - lastAt.z);
    lastAt.copy(player.centre);
    if (moved < 0.3) herded += moved;
    if (herded > 4) {
      herded = -Infinity;
      sim.tell("deer:line", player.centre);
    }
    if (player.speed > 2.2 || nearest > 4 || player.airborne || !inZone(zones.trees, feet())) {
      herding = false;
      deer.forEach((one) => one.release());
    }
  };

  // ---- the lynx ----------------------------------------------------------------------------------
  let lynxIs: "far" | "near" | "with" | "gone" = "far";
  let alongside = 0;
  const updateLynx = (dt: number): void => {
    if (lynxIs === "far" && inZone(zones.meadow, feet())) {
      // Gone from its rock while nobody was looking at it, and out of the trees at the side of the meadow.
      lynxIs = "near";
      timers.after(3, () => {
        lynx.place(new THREE.Vector3(-7.4, 0, -2.8), Math.PI / 2);
        lynx.goTo(spots.lynxMeet, false, () => lynx.stay());
        sim.tell("lynx:near", spots.lynxMeet);
      });
    } else if (lynxIs === "near" && lynx.apart < 3.5 && player.blinking && player.speed < 0.2) {
      lynxIs = "with";
      alongside = 0;
      lynx.blinking = true;
      timers.after(1.2, () => (lynx.blinking = false));
      sim.tell("lynx:blinked", lynx.position);
      timers.after(1.4, () => lynx.follow(() => player.centre, 1.0));
    } else if (lynxIs === "with") {
      alongside += dt;
      bird.kept = true;
      // Up the rocks is not its way. It turns off into the trees, because it lives here, and the cat goes on.
      if (player.ground > 0.8 || alongside > ALONGSIDE) {
        lynxIs = "gone";
        bird.kept = false;
        if (alongside > 4) sim.tell("lynx:walked", lynx.position);
        lynx.goTo(new THREE.Vector3(-7.6, 0, -4.0), false, () => (lynx.gone = true));
      }
    }
  };

  // ---- the fox, if it was fed ---------------------------------------------------------------------
  let foxIs: "waiting" | "going" | "done" = "waiting";
  const updateFox = (): void => {
    if (!fox) return;
    if (foxIs === "waiting" && fox.apart < 4 && inZone(zones.meadow, feet())) {
      foxIs = "going";
      sim.tell("fox:leads", fox.position);
      fox.goTo(spots.foxGoes, false, () => {
        foxIs = "done";
        fox.stay();
      });
    }
    if (foxIs === "going") bird.kept = true;
    else if (lynxIs !== "with") bird.kept = false;
  };

  // ---- the top -------------------------------------------------------------------------------------
  let signed = false;
  let deskTime = 0;
  let foundRest = 0;
  const updateTop = (dt: number): void => {
    if (!signed && !player.airborne && inZone(zones.book, feet())) {
      signed = true;
      hiker.say("Did that cat just sign the book?", "fond");
      sim.tell("book:signed", spots.book);
    }
    foundRest = Math.max(0, foundRest - dt);
    deskTime = !player.airborne && inZone(zones.desk, feet()) ? deskTime + dt : 0;
    if (deskTime > 1.2 && foundRest <= 0) {
      foundRest = 6;
      const carried = player.carrying;
      const keepsake = carried ? KEEPSAKE[carried.kind] : undefined;
      // The ranger looks from the cat to the board, and back.
      ranger.lookAt(player.centre, 1.5);
      ranger.say("...hang on.", "calm");
      timers.after(1.5, () => ranger.lookAt(va.set(spots.station.x - 1.3, spots.station.y + 1.4, spots.station.z + 1.4).clone(), 1.5));
      timers.after(3.2, () => {
        ranger.lookAt(player.centre, 4);
        ranger.say("It's you. It's actually you.", "fond");
        sim.choose("keepsake", keepsake ?? "nothing");
        sim.tell(`found:${carried && keepsake ? carried.kind : "nothing"}`, spots.deskTop);
      });
    }
  };

  sim.listen({
    meow: () => {
      if (!inZone(zones.echo, feet())) return;
      timers.after(0.8, () => {
        sim.say("...eow", "calm", spots.echo);
        sim.tell("echo:meow", spots.echo);
      });
    },
    story: (beat) => {
      if (beat === "raptor:up:bird") whistle();
      else if (beat === "raptor:took:bird") {
        // Picked up, carried, and put down where it last had something over it: the worst that happens up here.
        sim.say("!", "alarmed", va.copy(player.centre).setY(player.centre.y + 0.5));
        sim.rescue("taken", lastCover);
      }
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      stream.update(dt);
      updateCover();
      updateMarmots(dt);
      updateDeer();
      updateLynx(dt);
      updateFox();
      updateTop(dt);
    },
    prompt() {
      if (sim.controller.sodden > 0.05 && !stream.swimming) return { action: "sit", text: "Soaked. Lie down somewhere sunny" };
      if (bird.up && !covered(player.centre)) return { action: "jump", text: "The bird! Get under something" };
      if (lynxIs === "near" && lynx.apart < 3.5) return { action: "blink", text: "Hold still, and blink" };
      if (inZone(zones.desk, feet()) && player.posture === "stand") return { action: "sit", text: "Sit on the paperwork" };
      return null;
    },
  };
};
