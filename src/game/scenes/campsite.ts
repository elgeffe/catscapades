import * as THREE from "three";
import { Critter } from "../../cast/critter";
import { Stranger } from "../../cast/stranger";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import type { Mover } from "../../world/mover";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The campsite at dawn: who is up, and what they are up to.
 *
 * Breakfast is on the cook's table, and the cook is at it. Now and then
 * they go to the cool box for something, and whoever came out of the pound
 * with the cat gives another way to get them looking somewhere else: the
 * dog has been adopted by these very people and begs on request, the
 * parrot is up the tree saying the warden's things at the campers, and the
 * rabbits are into everything, including the tent.
 *
 * The fox wants what the cat wants, and is quicker on the flat. Anything
 * to eat that the cat carries along the ground near it, it takes, and it
 * takes it home to the rubbish hut and sits on it. A cat that puffs itself
 * up at it gets it back. And then the fox can be dealt with one of two ways:
 * shut in the hut, by knocking away the stick that holds the door open
 * while it is inside; or left a share, put down in front of it on purpose,
 * after which it steals nothing, and goes and sits by the stepping stones.
 *
 * The river is cold. A cat that goes in is put out on the shingle by it,
 * soaked, and slow, and cannot jump to speak of until it has lain in the sun
 * for a while. The list (`lists-wild.ts`) is told by `tell`.
 */

type Spots = Record<
  | "table" | "plate" | "cook" | "coolBox" | "tentDoor" | "tentIn" | "tree" | "branch" | "underTree" | "hut" | "hutDoor" | "shingle"
  | "stonesNear" | "stonesFar" | "logFoot" | "fisher" | "bucket" | "watcher" | "picnic" | "dome" | "dogHome" | "ducks" | "hedgehog" | "trail" | "rock",
  THREE.Vector3
>;
type Zones = Record<"river" | "southBank" | "farBank" | "table" | "pitch" | "tent" | "bag" | "dome" | "map" | "hut" | "sightline" | "trail", Zone>;

const COOK: HumanColours = { skin: 0xe8b996, hair: 0x7a4a2a, top: 0xc9453a, trousers: 0x3a4a5a, slippers: 0x2c2d31 };
const FISHER: HumanColours = { skin: 0xc98f6a, hair: 0x9a9a9a, top: 0x4f5a3a, trousers: 0x3a3a32, slippers: 0x2c2620 };
const WATCHER: HumanColours = { skin: 0xf0c8a8, hair: 0xd9c9a8, top: 0x8a7a4a, trousers: 0x5a5040, slippers: 0x3a3028 };
const DAD: HumanColours = { skin: 0x8a5a3c, hair: 0x1d1a18, top: 0x3f78a8, trousers: 0x2c2d31, slippers: 0xe9e2d2 };
/** How long the cook is at the table between trips to the cool box, and how long a trip is, seconds. */
const COOKING = 24;
const LOOKING = 7;
/** How near the fox has to be to a cat with food to come for it, and to take it, metres. */
const FOX_SEES = 6;
const FOX_TAKES = 0.6;
/** How far the cat has to lead the ducklings, metres. */
const LED = 5;
/** How long lying in the sun takes to dry a soaked cat, seconds; sitting, standing, and out of the sun. */
const DRYING = { lie: 5, sit: 9, stand: 18, shade: 90 } as const;

const va = new THREE.Vector3();

export const campsite: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const posts = level.posts as Record<string, readonly Post[]>;
  const movers = level.movers as Record<string, Mover>;
  const cast = sim.cast;
  const player = sim.player;
  const props = sim.props;
  const timers = new Timers();
  const companion = sim.record.choices.pound ?? "dog";
  /** Where on the ground the cat is, for the zones that are about where its feet are. */
  const feet = (): THREE.Vector3 => va.copy(player.centre).setY(player.ground + 0.1);
  const food = (prop: Prop | null): boolean => prop !== null && (prop.kind === "sausage" || prop.kind === "fish");

  // ---- people ------------------------------------------------------------------------------------
  const cook = new Stranger(sim, {
    id: "cook",
    colours: COOK,
    post: posts.cook as readonly Post[],
    guard: zones.pitch,
    sight: 5,
    shoo: ["Hey! Off!", "Not the sausages!", "Go on, shoo!"],
  });
  const fisher = new Stranger(sim, { id: "fisher", colours: FISHER, post: posts.fisher as readonly Post[], sight: 3 });
  const watcher = new Stranger(sim, { id: "watcher", colours: WATCHER, post: posts.watcher as readonly Post[], sight: 8, field: 0.6 });
  const dad = new Stranger(sim, { id: "dad", colours: DAD, post: posts.dad as readonly Post[], sight: 4 });
  cast.strangers.push(cook, fisher, watcher, dad);

  // ---- animals -----------------------------------------------------------------------------------
  const southRun: Zone = { min: new THREE.Vector3(-12.4, -0.1, -7.5), max: new THREE.Vector3(12.4, 1, 1.6) };
  const fox = new Critter(sim, { id: "fox", kind: "fox", home: spots.hutDoor, yaw: 0, range: southRun, shy: 0.5 });
  const hedgehog = new Critter(sim, {
    id: "hedgehog",
    kind: "hedgehog",
    home: spots.hedgehog,
    range: { min: new THREE.Vector3(spots.hedgehog.x - 1.6, -0.1, spots.hedgehog.z - 0.8), max: new THREE.Vector3(spots.hedgehog.x + 1.6, 1, spots.hedgehog.z + 1.2) },
  });
  const bankside: Zone = { min: new THREE.Vector3(spots.ducks.x - 2.2, -0.1, 0.6), max: new THREE.Vector3(spots.ducks.x + 2.2, 1, 1.85) };
  const duck = new Critter(sim, { id: "duck", kind: "duck", home: spots.ducks, yaw: -Math.PI / 2, range: bankside });
  const ducklings = [0, 1, 2].map(
    (index) => new Critter(sim, { id: `duckling${index}`, kind: "duckling", home: va.copy(spots.ducks).add(new THREE.Vector3(0.35 + index * 0.25, 0, -0.1 * index)).clone(), range: bankside }),
  );
  cast.critters.push(fox, hedgehog, duck, ...ducklings);
  // Whoever came out of the pound with the cat.
  const dog = companion === "dog" ? new Critter(sim, { id: "dog", kind: "dog", home: spots.dogHome, yaw: 0 }) : null;
  const parrot = companion === "parrot" ? new Critter(sim, { id: "parrot", kind: "parrot", home: spots.branch, yaw: 0, flies: true }) : null;
  const tentRun: Zone = { min: new THREE.Vector3(spots.tentDoor.x - 1.8, -0.1, spots.tentDoor.z - 0.2), max: new THREE.Vector3(spots.tentDoor.x + 1.8, 1, spots.tentDoor.z + 1.4) };
  const rabbits =
    companion === "rabbits"
      ? [0, 1, 2, 3].map(
          (index) =>
            new Critter(sim, {
              id: `rabbit${index}`,
              kind: "rabbit",
              home: va.copy(spots.tentDoor).add(new THREE.Vector3(index * 0.5 - 0.75, 0, 0.6)).clone(),
              range: tentRun,
              shy: 0.6,
              tint: [0x8a7a68, 0xe9e2d2, 0x5a4a3a, 0xb8a37a][index],
            }),
        )
      : [];
  for (const critter of [dog, parrot, ...rabbits]) if (critter) cast.critters.push(critter);

  // ---- the cook, and getting them to look somewhere else -------------------------------------------
  let cooking = 0;
  /** Seconds left of the cook having their back to breakfast. */
  let away = 0;
  let toldAway = false;
  const lookAway = (where: THREE.Vector3, lookAt: THREE.Vector3, line: string | null, seconds = LOOKING): void => {
    if (away > 0 || cook.busy) return;
    cooking = 0;
    if (line) cook.say(line, "calm");
    cook.walkTo(where, () => {
      cook.lookAt(lookAt, seconds);
      away = seconds;
      timers.after(seconds, () => cook.release());
    });
  };
  const updateCook = (dt: number): void => {
    away = Math.max(0, away - dt);
    cooking += dt;
    // Eggs, or milk, or whatever it is in there this time.
    if (cooking > COOKING && !cook.busy && away <= 0) lookAway(spots.coolBox, va.copy(spots.coolBox).setX(spots.coolBox.x - 0.6).clone(), null);
    if (away <= 0) toldAway = false;
    else if (!toldAway && inZone(zones.pitch, feet())) {
      toldAway = true;
      sim.tell("cook:away", spots.table);
    }
  };
  const plate = props.byTag("sausage");

  // ---- the dog begs, the parrot calls, the rabbits get into the tent -----------------------------
  let favour = 0;
  const updateCompanion = (dt: number): void => {
    favour = Math.max(0, favour - dt);
    if (favour > 0) return;
    if (dog) {
      // Sat beside it, the dog takes the hint, and the cook cannot say no to the dog.
      if (player.posture !== "stand" && dog.apart < 1.3) {
        favour = 14;
        sim.say("Wuff.", "fond", va.copy(dog.position).setY(0.6));
        dog.goTo(va.copy(spots.cook).add(new THREE.Vector3(-0.9, 0, -0.3)).clone(), false, () => dog.stay());
        lookAway(va.copy(spots.cook).add(new THREE.Vector3(-0.4, 0, -0.5)).clone(), va.copy(spots.cook).add(new THREE.Vector3(-0.9, 0, -0.3)).clone(), "Oh, go on then. Where did you come from, anyway?", 8);
        timers.after(9, () => dog.release());
        sim.tell("dog:begged", dog.position);
      }
    } else if (parrot) {
      if (player.meowed && Math.hypot(player.centre.x - spots.tree.x, player.centre.z - spots.tree.z) < 3.5) {
        favour = 14;
        sim.say("COME HERE, PUSS!", "cross", spots.branch);
        lookAway(spots.underTree, spots.branch, "...who said that?", 8);
        sim.tell("parrot:said", spots.branch);
      }
    } else if (rabbits.length > 0) {
      const near = rabbits.some((rabbit) => rabbit.apart < 1.4);
      if (near) {
        favour = 18;
        rabbits.forEach((rabbit, index) => rabbit.goTo(va.copy(spots.tentIn).add(new THREE.Vector3(index * 0.3 - 0.45, 0, 0)).clone(), true, () => rabbit.stay()));
        lookAway(spots.tentDoor, spots.tentIn, "Not in the TENT--", 8);
        timers.after(10, () => rabbits.forEach((rabbit) => rabbit.release()));
        sim.tell("rabbits:tent", spots.tentIn);
      }
    }
  };

  // ---- the fox -----------------------------------------------------------------------------------
  let foxIs: "free" | "fed" | "shut" = "free";
  /** What the fox has taken home and is sitting on. */
  let stash: Prop | null = null;
  const stolen = new Set<Prop>();
  let chasing = 0;
  /** Seconds left of the fox keeping its distance, after being puffed at. */
  let cowed = 0;
  /** True while the fox is in the hut, where the only way anywhere is out of the door first. */
  const indoors = (): boolean => inZone(zones.hut, va.copy(fox.position).setY(0.2));
  const outThen = (then: () => void): void => {
    if (indoors()) fox.goTo(spots.hutDoor, true, then);
    else then();
  };
  const home = (then: () => void): void => {
    fox.goTo(spots.hutDoor, true, () => fox.goTo(spots.hut, true, then));
  };
  const updateFox = (dt: number): void => {
    chasing = Math.max(0, chasing - dt);
    cowed = Math.max(0, cowed - dt);
    if (foxIs !== "free") return;
    const carried = player.carrying;
    // The dog sees it off from anywhere near the family's pitch.
    if (dog && dog.mode !== "go" && Math.hypot(fox.position.x - dog.position.x, fox.position.z - dog.position.z) < 3) {
      if (fox.mode !== "go" || !fox.busy) {
        sim.say("RRUFF!", "alarmed", va.copy(dog.position).setY(0.6));
        fox.goTo(va.set(fox.position.x + Math.sign(fox.position.x - dog.position.x || 1) * 3.5, 0, Math.min(fox.position.z - 1.5, 1.2)).clone(), true, () => fox.release());
        sim.tell("dog:fox", fox.position);
      }
      return;
    }
    if (stash || fox.carrying || cowed > 0) return;
    if (!food(carried) || player.airborne || player.ground > 0.45 || inZone(zones.farBank, feet())) return;
    const apart = fox.apart;
    if (apart > FOX_SEES) return;
    if (apart < FOX_TAKES) {
      const prop = sim.snatch();
      if (!prop) return;
      fox.take(prop);
      stolen.add(prop);
      sim.say("!", "alarmed", va.copy(player.centre).setY(player.centre.y + 0.4));
      sim.tell("fox:took", fox.position);
      home(() => {
        stash = fox.drop();
        fox.stay();
      });
      return;
    }
    if (chasing <= 0) {
      chasing = 0.3;
      if (indoors()) fox.goTo(spots.hutDoor, true, null);
      else fox.goTo(player.centre.clone(), true, null);
    }
  };
  const puffAt = (): void => {
    if (foxIs !== "free" || fox.apart > 2.2) return;
    const had = fox.drop() ?? stash;
    stash = null;
    cowed = 10;
    sim.say("Yip!", "alarmed", va.copy(fox.position).setY(0.5));
    // Off out of the hut and round the back of it, to think again.
    const round = va.set(spots.hut.x - 2.4, 0, spots.hut.z + 2.6).clone();
    outThen(() => fox.goTo(round, true, () => fox.goTo(new THREE.Vector3(spots.hut.x + 2.6, 0, spots.hut.z + 1.6), false, () => fox.release())));
    if (had) sim.tell("fox:dropped", had.position);
  };
  const feed = (prop: Prop): void => {
    // Put down where it can see it, and left there: that is a present.
    if (foxIs !== "free" || fox.carrying || fox.apart > 3) return;
    timers.after(1.2, () => {
      if (foxIs !== "free" || prop.held || prop.position.distanceTo(fox.position) > 3.5) return;
      foxIs = "fed";
      fox.goTo(prop.position.clone(), false, () => {
        props.hold(prop);
        props.carry(prop, va.set(prop.position.x, -4, prop.position.z), new THREE.Quaternion());
        sim.choose("fox", "fed");
        sim.tell("fox:fed", fox.position);
        // And then it shows the way over: the stones, from this side.
        timers.after(2, () => fox.goTo(spots.stonesNear, false, () => fox.stay()));
      });
    });
  };

  // ---- the hut door, and the stick that holds it -------------------------------------------------
  const door = movers.hutDoor as Mover;
  const stick = props.byTag("stick")[0] as Prop;
  const OPEN = -1.4;
  let doorAngle = OPEN;
  let doorWant = OPEN;
  let creak = 0;
  /** True once a paw has connected with the stick: wedged as badly as it is, that is enough. */
  let knocked = false;
  door.place(door.position, doorAngle);
  const updateDoor = (dt: number): void => {
    if (doorWant === OPEN && foxIs !== "shut" && (knocked || stick.position.distanceTo(stick.home) > 0.15) && creak <= 0) {
      doorWant = 0;
      knocked = false;
      sim.noise(spots.hutDoor, 0.5, "crash");
      if (inZone(zones.hut, va.copy(fox.position).setY(0.2))) {
        foxIs = "shut";
        fox.drop();
        stash = null;
        fox.stay();
        sim.choose("fox", "shut");
        sim.tell("fox:shut", spots.hut);
      } else {
        // Nobody in: it bangs to, and swings open again on its own, because the catch never worked.
        creak = 5;
        sim.tell("hut:banged", spots.hutDoor);
      }
    }
    if (creak > 0) {
      creak -= dt;
      if (creak <= 0) {
        doorWant = OPEN;
        props.place(stick, stick.home, stick.homeYaw);
      }
    }
    const off = doorWant - doorAngle;
    if (Math.abs(off) > 1e-4) {
      doorAngle += Math.sign(off) * Math.min(Math.abs(off), 3 * dt);
      door.place(door.position, doorAngle);
    }
  };

  // ---- the river ---------------------------------------------------------------------------------
  let swimming = false;
  let wet = false;
  let crossed = false;
  let across = false;
  const updateRiver = (dt: number): void => {
    const controller = sim.controller;
    if (!swimming && inZone(zones.river, player.centre)) {
      swimming = true;
      wet = true;
      controller.sodden = 1;
      sim.noise(player.centre, 0.6, "crash");
      sim.say("SPLOSH", "alarmed", va.copy(player.centre).setY(0.4));
      sim.tell("river:wet", player.centre);
      timers.after(0.9, () => {
        // The river carries it down to the shingle and puts it out there.
        sim.rescue("swept", { position: spots.shingle, yaw: Math.PI });
        controller.sodden = 1;
        swimming = false;
      });
      return;
    }
    if (swimming) return;
    if (controller.sodden > 0) {
      const sunny = sim.sunlit(va.copy(player.chest));
      const posture = player.posture === "lie" ? "lie" : player.posture === "sit" ? "sit" : "stand";
      const takes = sunny ? DRYING[posture] : DRYING.shade;
      controller.sodden = Math.max(0, controller.sodden - dt / takes);
      if (controller.sodden === 0 && wet) {
        wet = false;
        sim.tell("river:dried", player.centre);
      }
    }
    if (!player.airborne && inZone(zones.farBank, feet())) {
      if (!crossed && controller.sodden === 0) {
        crossed = true;
        sim.tell("river:crossed", player.centre);
      }
      if (!across && player.carrying?.kind === "sausage") {
        across = true;
        sim.tell("breakfast:across", player.centre);
      }
    }
  };

  // ---- off the page ------------------------------------------------------------------------------
  let dented = false;
  let wrote = 0;
  let mapped = 0;
  let mappedSaid = false;
  let led = 0;
  let leading = false;
  const lastAt = new THREE.Vector3();
  const updateOdds = (dt: number): void => {
    if (!dented && !player.airborne && inZone(zones.dome, feet())) {
      dented = true;
      sim.say("Mmf. There's something... on the tent.", "calm", va.copy(spots.dome).setY(1.2));
      sim.tell("dome:dents", spots.dome);
    }
    wrote = !player.airborne && inZone(zones.sightline, feet()) && player.speed < 0.4 ? wrote + dt : 0;
    if (wrote > 1.5 && wrote - dt <= 1.5) {
      watcher.say("...cat.", "calm");
      sim.tell("watcher:wrote", spots.watcher);
    }
    mapped = player.posture !== "stand" && inZone(zones.map, feet()) ? mapped + dt : 0;
    if (mapped > 1.3 && !mappedSaid) {
      mappedSaid = true;
      dad.say("Well. I suppose that's where we're going, then.", "fond");
    }
    // Walk slowly past the ducklings and they fall in behind; anything quicker and it is over.
    const nearest = Math.min(...ducklings.map((duckling) => duckling.apart));
    if (!leading && nearest < 1.4 && player.speed > 0.1 && player.speed < 0.9 && !player.airborne) {
      leading = true;
      led = 0;
      lastAt.copy(player.centre);
      ducklings.forEach((duckling, index) => duckling.follow(index === 0 ? () => player.centre : () => (ducklings[index - 1] as Critter).position, index === 0 ? 0.55 : 0.28));
    }
    if (leading) {
      // A step at a time: a cat put down somewhere else has not led anybody there.
      const moved = Math.hypot(player.centre.x - lastAt.x, player.centre.z - lastAt.z);
      if (moved < 0.3) led += moved;
      lastAt.copy(player.centre);
      const lost = player.speed > 2.2 || nearest > 3 || player.airborne;
      if (led > LED) {
        sim.tell("ducklings:led", player.centre);
        led = -Infinity;
      }
      if (lost) {
        leading = false;
        ducklings.forEach((duckling) => duckling.goTo(spots.ducks, false, () => duckling.release()));
      }
    }
    if (inZone(zones.trail, feet())) sim.tell("trail:up", player.centre);
  };

  sim.listen({
    pickUp: (prop) => {
      if (prop.kind === "sausage" && plate.includes(prop) && !stolen.has(prop)) {
        // Seen doing it, and it goes straight back on the plate.
        if (cook.sees(player.centre) && away <= 0) {
          timers.after(0.05, () => {
            const taken = sim.snatch();
            if (taken) props.place(taken, taken.home, taken.homeYaw);
          });
          cook.say("Oi. No.", "cross");
          sim.tell("cook:caught", spots.table);
          return;
        }
        sim.tell("breakfast:taken", spots.table);
      }
      if (prop.tag === "bucketFish") {
        fisher.say("Hey-- oh, fine. Fine.", "calm");
        sim.tell("bucket:fish", spots.bucket);
      }
      if (stolen.has(prop) && stash === null && !fox.carrying) sim.tell("fox:robbed", prop.position);
    },
    putDown: (prop) => {
      if (food(prop)) feed(prop);
    },
    bat: (prop) => {
      if (prop === stick) knocked = true;
    },
    swipe: () => {
      if (hedgehog.apart < 0.55) {
        sim.say("Ow.", "alarmed", va.copy(player.centre).setY(player.centre.y + 0.4));
        sim.tell("hedgehog:swatted", hedgehog.position);
      }
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      if (player.puffed > 0.6) puffAt();
      updateCook(dt);
      updateCompanion(dt);
      updateFox(dt);
      updateDoor(dt);
      updateRiver(dt);
      updateOdds(dt);
    },
    prompt() {
      const controller = sim.controller;
      if (foxIs === "free" && (stash || fox.carrying) && fox.apart < 2.2) return { action: "puff", text: "Puff up at the fox" };
      if (foxIs === "free" && food(player.carrying) && fox.apart < 3 && cowed > 0) return { action: "grab", text: "Put it down for the fox" };
      if (foxIs !== "shut" && doorWant === OPEN && Math.hypot(stick.position.x - player.chest.x, stick.position.z - player.chest.z) < 0.5) return { action: "swipe", text: "Knock the stick away" };
      if (controller.sodden > 0.05 && !swimming) return { action: "sit", text: "Soaked. Lie down somewhere sunny" };
      if (inZone(zones.map, va.copy(player.centre).setY(player.ground + 0.1)) && player.posture === "stand") return { action: "sit", text: "Sit on the map" };
      return null;
    },
  };
};
