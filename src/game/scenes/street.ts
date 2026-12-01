import * as THREE from "three";
import { Dog } from "../../cast/dog";
import { Paths } from "../../cast/paths";
import { Stranger } from "../../cast/stranger";
import type { HumanColours } from "../../human/human-model";
import type { Post, Zone } from "../../world/level";
import type { Mover } from "../../world/mover";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The street: the removal men next door, and somebody's dog.
 *
 *   - The van's floor is higher than a cat can jump. The way into it is the
 *     tail lift, which one of the men sends up and brings down again as they
 *     load: be on it when it goes up.
 *   - The other is sat on a packing case with his lunch, and minds it. A
 *     sandwich taken from under his nose is taken back. Something has to
 *     make him go and look (the bins going over will), and then it is not.
 *   - A dog is tied up at the gap into the playground, with rope enough to
 *     cover the whole of it, and the ball inside. It can be bought off with
 *     a sandwich, for good; or it can be let rush at the cat until it has
 *     had enough and lies down for a while.
 */

type Spots = Record<"lift" | "gapPavement" | "gapGarden" | "bins" | "dogAnchor" | "dogBed", THREE.Vector3>;
type Zones = Record<"van" | "lunch", Zone>;

const COLOURS: Record<"eater" | "loader", HumanColours> = {
  eater: { skin: 0xd9a47c, hair: 0x3b2a20, top: 0x2f4f6a, trousers: 0x2c2d31, slippers: 0x3a2a20 },
  loader: { skin: 0xb98563, hair: 0x1f1b18, top: 0xd9573f, trousers: 0x3a3f45, slippers: 0x2c2d31 },
};

/** The lift: how long it stays down, how long it takes to go up or down, and how long it stays up, seconds. */
const LIFT = { down: 7, travel: 2.4, up: 5 } as const;
const LIFT_DOWN = 0.06;
/** How near his lunch he has to be to be minding it, metres. */
const MINDING = 3;
/** How many times the dog goes for the cat before it has had enough, and for how long it then lies down, seconds. */
const TIRED_AFTER = 4;
const TIRED_FOR = 15;

export const street: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const posts = level.posts as Record<"eater" | "loader", readonly Post[]>;
  const player = sim.player;
  const props = sim.props;
  const cast = sim.cast;
  const timers = new Timers();
  const lift = level.movers?.lift as Mover;
  const va = new THREE.Vector3();

  const person = (id: "eater" | "loader", extra: { guard?: Zone; shoo?: readonly string[]; sight?: number } = {}): Stranger => {
    const round = posts[id];
    const stranger = new Stranger(sim, { id, colours: COLOURS[id], post: round.length === 1 ? (round[0] as Post) : round, ...extra });
    cast.strangers.push(stranger);
    return stranger;
  };
  const eater = person("eater", { guard: zones.lunch, sight: 6, shoo: ["Oi. That's my lunch.", "Go on. Hop it.", "Not a chance, puss."] });
  // He minds the inside of the van, which he can see into from the lift's buttons only when he is looking up into it.
  const loader = person("loader", { guard: zones.van, sight: 5, shoo: ["Out of there! Go on!", "Not in the van!"] });
  eater.paths = new Paths(
    sim.physics,
    { post: (posts.eater[0] as Post).position, gapPavement: spots.gapPavement, gapGarden: spots.gapGarden, bins: spots.bins },
    [
      ["post", "gapPavement"],
      ["gapPavement", "gapGarden"],
      ["gapGarden", "bins"],
    ],
  );

  const dog = new Dog(sim, { id: "dog", anchor: spots.dogAnchor, rope: 1.75, bed: spots.dogBed, tint: 0x8a6a4a, size: 1.2 });
  cast.dogs.push(dog);

  // ---- the tail lift --------------------------------------------------------------------------
  const floor = zones.van.min.y + 0.05;
  let liftStage: "down" | "rising" | "up" | "lowering" = "down";
  let liftTime = 0;
  let liftY = LIFT_DOWN;
  const updateLift = (dt: number): void => {
    liftTime += dt;
    const length = liftStage === "down" ? LIFT.down : liftStage === "up" ? LIFT.up : LIFT.travel;
    if (liftTime >= length) {
      liftTime = 0;
      liftStage = liftStage === "down" ? "rising" : liftStage === "rising" ? "up" : liftStage === "up" ? "lowering" : "down";
      if (liftStage === "rising") loader.gesture("point", 1, va.copy(spots.lift).setY(0.9));
    }
    const t = Math.min(1, liftTime / LIFT.travel);
    const eased = t * t * (3 - 2 * t);
    liftY = liftStage === "down" ? LIFT_DOWN : liftStage === "up" ? floor : liftStage === "rising" ? LIFT_DOWN + (floor - LIFT_DOWN) * eased : floor - (floor - LIFT_DOWN) * eased;
    lift.place(va.copy(spots.lift).setY(liftY));
    // He watches it go, and looks up into the van while it is up.
    if (liftStage !== "down") loader.lookAt(va.copy(spots.lift).setY(liftY + 0.6), 0.2, false);
  };

  // ---- the lunch ----------------------------------------------------------------------------------
  const sandwich = props.byTag("sandwich")[0] ?? null;
  const bins = props.byTag("bin");
  const isSandwich = (prop: Prop | null): boolean => prop !== null && prop === sandwich;
  let went: "nowhere" | "stolen" = "nowhere";
  let away = false;
  let told = 0;
  const tipped = (prop: Prop): boolean => !prop.held && !prop.broken && va.set(0, 1, 0).applyQuaternion(prop.object.quaternion).y < 0.5;
  const goSee = (bin: Prop): void => {
    if (away) return;
    away = true;
    eater.say("What was that?", "alarmed");
    sim.tell("sandwich:away", eater.position);
    eater.distracted = 12;
    eater.walkTo([spots.gapPavement, spots.gapGarden, spots.bins], () => {
      eater.lookAt(bin.position, 2);
      eater.gesture("place", 1.2, bin.home);
      timers.after(1.2, () => {
        props.place(bin, bin.home, bin.homeYaw);
        eater.say("Foxes.", "calm");
        eater.release();
        timers.after(6, () => (away = false));
      });
    });
  };
  const updateLunch = (dt: number): void => {
    told = Math.max(0, told - dt);
    if (!away) {
      const down = bins.find((bin) => tipped(bin));
      if (down) goSee(down);
    }
    if (!sandwich || went !== "nowhere") return;
    if (!isSandwich(sim.carried)) return;
    const far = sandwich.position.distanceTo(sandwich.home);
    if (!away && eater.sees(player.centre) && eater.position.distanceTo(sandwich.home) < MINDING && far < 4) {
      if (told <= 0) eater.say("Oi! Drop that!", "cross");
      told = 2;
      sim.snatch();
      sim.tell("sandwich:seen", eater.position);
      return;
    }
    if (far > 4) {
      went = "stolen";
      sim.tell("sandwich:stolen", player.centre);
      timers.after(2, () => eater.say("Has somebody had my— that CAT.", "cross"));
    }
  };

  // ---- the dog --------------------------------------------------------------------------------------
  let fed = false;
  let rested = 0;
  let rushesBefore = 0;
  const updateDog = (dt: number): void => {
    if (fed) return;
    // A sandwich put down where it can get at it: that is the dog seen to.
    if (sandwich && !sandwich.held && sim.carried !== sandwich && Math.hypot(sandwich.position.x - spots.dogAnchor.x, sandwich.position.z - spots.dogAnchor.z) < dog.spec.rope + 0.2 && sandwich.position.distanceTo(sandwich.home) > 2) {
      fed = true;
      dog.busy = true;
      sim.tell("dog:fed", dog.position);
      return;
    }
    // Rushed at the cat enough times for nothing, it lies down and will not be bothered for a while.
    if (rested > 0) {
      rested -= dt;
      if (rested <= 0) {
        dog.busy = false;
        rushesBefore = dog.rushes;
        sim.tell("dog:up", dog.position);
      }
      return;
    }
    if (dog.rushes - rushesBefore >= TIRED_AFTER && dog.state !== "rush") {
      rested = TIRED_FOR;
      dog.busy = true;
      sim.tell("dog:tired", dog.position);
    }
  };

  return {
    update(dt) {
      timers.update(dt);
      updateLift(dt);
      updateLunch(dt);
      updateDog(dt);
    },
  };
};
