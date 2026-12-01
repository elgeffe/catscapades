import * as THREE from "three";
import { Dog } from "../../cast/dog";
import { OtherCat } from "../../cast/other-cat";
import { Paths } from "../../cast/paths";
import { Stranger, type StrangerSpec } from "../../cast/stranger";
import { Warden } from "../../cast/warden";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import { STOPS, TRACK, TRAM_FLOOR } from "../../world/night";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The night shift: who is about after dark, and what goes on.
 *
 * The warden walks the street with a torch, and comes to look at any loud
 * noise: so a bin going over in the alley, or the horn of the taxi, is how
 * to get them away from their van. Three kitchens each part with a dinner
 * in their own way: one when its bins go over, one to a cat that sits and
 * asks, and one not at all, so that the window has to do. The tram goes
 * from one end of the street to the other and back, and whatever is on it
 * goes too. The list (`lists-city.ts`) is told what happened by `tell`.
 */

type Spots = Record<
  | "van" | "corner" | "bins" | "thrown" | "firstDoor" | "thirdWindow" | "date" | "dateInside" | "taxi" | "dogAnchor" | "dogBed" | "tom" | "umbrellaAside"
  | "streetWest" | "streetMid" | "streetEast" | "passageWest" | "alleyWest" | "alleyMidWest" | "alleyMidEast" | "alleyEast" | "passageEast",
  THREE.Vector3
>;
type Zones = Record<"date" | "taxi" | "supper" | "van" | "alley", Zone>;

const COLOURS: Record<string, HumanColours> = {
  warden: { skin: 0xd9a385, hair: 0x33302c, top: 0x3a4f3f, trousers: 0x2c2d31, slippers: 0x15130f },
  cook: { skin: 0xb98a6a, hair: 0x15110f, top: 0xf3efe7, trousers: 0x4a4a52, slippers: 0x2c2d31 },
  umbrella: { skin: 0xe2b79d, hair: 0x8c8c8c, top: 0x2f3a4a, trousers: 0x33363b, slippers: 0x3a2d22 },
};

/** How long the tram stands at a stop, seconds, how fast it goes between them, and how long before it goes that its bell rings. */
const DWELL = 14;
const TRAM_SPEED = 2.2;
const BELL = 2.5;
/** How far from the middle of the tram a cat can be, along it and across it, and still be on it. */
const ABOARD = [2.35, 0.8] as const;
/** How near somebody a cat has to sit to be sitting at them, metres. */
const AT_THEIR_FEET = 1.5;

const up = new THREE.Vector3();
const va = new THREE.Vector3();

function tipped(prop: Prop): boolean {
  return !prop.held && !prop.broken && up.set(0, 1, 0).applyQuaternion(prop.object.quaternion).y < 0.5;
}

export const night: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const posts = level.posts as Record<string, readonly Post[]>;
  const cast = sim.cast;
  const player = sim.player;
  const props = sim.props;
  const timers = new Timers();

  const person = (id: string, extra: Partial<StrangerSpec> = {}): Stranger => {
    const round = posts[id] as readonly Post[];
    const stranger = new Stranger(sim, { id, colours: COLOURS[id] as HumanColours, post: round.length === 1 ? (round[0] as Post) : round, ...extra });
    cast.strangers.push(stranger);
    return stranger;
  };
  // Round the row by either end: the street, the two passages and the alley.
  const paths = new Paths(
    sim.physics,
    {
      streetWest: spots.streetWest,
      streetMid: spots.streetMid,
      streetEast: spots.streetEast,
      passageWest: spots.passageWest,
      alleyWest: spots.alleyWest,
      alleyMidWest: spots.alleyMidWest,
      alleyMidEast: spots.alleyMidEast,
      alleyEast: spots.alleyEast,
      passageEast: spots.passageEast,
    },
    [
      ["streetWest", "streetMid"],
      ["streetMid", "streetEast"],
      ["streetWest", "passageWest"],
      ["passageWest", "alleyWest"],
      ["alleyWest", "alleyMidWest"],
      ["alleyMidWest", "alleyMidEast"],
      ["alleyMidEast", "alleyEast"],
      ["alleyEast", "passageEast"],
      ["passageEast", "streetEast"],
    ],
  );
  const onBeat = person("warden");
  onBeat.paths = paths;
  const warden = new Warden(sim, onBeat, paths);
  cast.wardens.push(warden);
  const cook = person("cook", { guard: zones.supper, sight: 4, shoo: ["Oi. That's mine.", "Paws off my supper!"] });
  const umbrella = person("umbrella");
  const near = (who: Stranger, reach: number): boolean => Math.hypot(player.centre.x - who.position.x, player.centre.z - who.position.z) < reach;
  /** Somewhere on the ground just in front of the cat's nose: where a thing is put that is being given to it. */
  const atItsFeet = (out: THREE.Vector3, lift: number): THREE.Vector3 =>
    out.set(player.chest.x + Math.sin(player.yaw) * 0.34, player.ground + lift, player.chest.z + Math.cos(player.yaw) * 0.34);

  cast.dogs.push(new Dog(sim, { id: "yard", anchor: spots.dogAnchor, rope: 1.5, bed: spots.dogBed, tint: 0x4a3a2c, size: 1.5 }));

  // The tom, if he was given his lunch on the roofs, has come down to see how this goes.
  const history = sim.record.choices.tom;
  if (history === "fed") {
    cast.cats.push(new OtherCat(sim, { id: "tom", coat: "ginger", build: { chonk: 0.9, fluff: 1.2 }, home: { position: spots.tom, yaw: 2.4 }, rest: "sit", temper: "proud", settled: "friends" }));
  }

  // ---- the tram -----------------------------------------------------------------------------------
  const tram = level.movers?.tram ?? null;
  let end: 0 | 1 = 0;
  let moving = false;
  let dwell = DWELL * 0.6;
  let rung = false;
  let riding = false;
  const aboard = (): boolean =>
    tram !== null && !player.airborne && Math.abs(player.centre.x - tram.position.x) < ABOARD[0] && Math.abs(player.centre.z - tram.position.z) < ABOARD[1] && player.ground > TRAM_FLOOR - 0.12 && player.ground < 1.2;
  /** A cat on the rails in front of it: the tram waits. */
  const inTheWay = (heading: number): boolean => {
    if (!tram || player.ground > 0.25) return false;
    const ahead = (player.centre.x - tram.position.x) * heading;
    return ahead > 2.3 && ahead < 4.6 && Math.abs(player.centre.z - TRACK) < 1.1;
  };
  const updateTram = (dt: number): void => {
    if (!tram) return;
    if (!moving) {
      dwell -= dt;
      if (dwell < BELL && !rung) {
        rung = true;
        sim.say("Ding ding!", "calm", va.copy(tram.position).setY(2.4));
        sim.tell("tram:bell", tram.position);
      }
      if (dwell > 0 || inTheWay(end === 0 ? 1 : -1)) return;
      moving = true;
      riding = aboard();
      sim.tell(`tram:off:${end}`, tram.position);
      return;
    }
    const to = STOPS[end === 0 ? 1 : 0];
    const heading = Math.sign(to - tram.position.x);
    if (inTheWay(heading)) return;
    const step = Math.min(Math.abs(to - tram.position.x), TRAM_SPEED * dt);
    tram.place(va.copy(tram.position).setX(tram.position.x + heading * step));
    // Whatever is on it goes with it. A cat that gets off while it is going has got off.
    if (riding) {
      if (aboard() || Math.abs(player.centre.x + heading * step - tram.position.x) < ABOARD[0]) sim.carry(heading * step, 0);
      else riding = false;
    }
    if (Math.abs(to - tram.position.x) > 1e-3) return;
    moving = false;
    end = end === 0 ? 1 : 0;
    dwell = DWELL;
    rung = false;
    sim.tell(`tram:in:${end}`, tram.position);
    if (!riding) return;
    riding = false;
    sim.tell("tram:rode", tram.position);
    // And whatever of the warden's came along has gone where the warden will not look.
    const loot = player.carrying;
    const kind = loot && (loot.tag === "keys" || loot.tag === "torch" || loot.tag === "net") ? loot.tag : null;
    if (kind && sim.record.choices.warden === undefined) {
      sim.choose("warden", kind);
      sim.tell(`robbed:${kind}`, tram.position);
    }
  };

  // ---- the kitchens -------------------------------------------------------------------------------
  const bins = props.byTag("bins");
  const dinners = new Map<Prop, string>();
  for (const which of ["bins", "cook", "window"]) {
    const dinner = props.byTag(`dinner:${which}`)[0];
    if (dinner) dinners.set(dinner, which);
  }
  const fromBins = props.byTag("dinner:bins")[0] ?? null;
  const fromCook = props.byTag("dinner:cook")[0] ?? null;
  const eaten = new Set<string>();
  let binsBusy = false;
  let robbed = history !== "beaten";
  let thrown = false;
  const updateBins = (): void => {
    if (binsBusy || !bins.some(tipped)) return;
    binsBusy = true;
    // A bin going over in an alley at night is heard at the other end of the street.
    sim.noise(spots.bins, 0.9, "crash");
    timers.after(1.3, () => {
      if (!robbed) {
        // The tom that was stared off his roof has been here first.
        robbed = true;
        sim.say("Who's at my— oh. Hang on. That big ginger one's had yours already.", "cross", spots.firstDoor);
        sim.tell("dinner:stolen", spots.firstDoor);
      } else if (!thrown && fromBins) {
        thrown = true;
        sim.say("Who's at my bins! ...Oh. Here. Now clear off.", "cross", spots.firstDoor);
        props.place(fromBins, spots.thrown, 0.6);
        sim.tell("kitchen:bins", spots.firstDoor);
      } else sim.say("Leave my bins ALONE.", "cross", spots.firstDoor);
    });
    // They are stood up again, so that they can go over again.
    timers.after(4.5, () => {
      for (const bin of bins) if (tipped(bin)) props.place(bin, bin.home, bin.homeYaw);
      binsBusy = false;
    });
  };
  let asking = 0;
  let given = false;
  let stayed = false;
  const updateCook = (dt: number): void => {
    const polite = !given && (stayed || !cook.busy) && player.posture !== "stand" && near(cook, AT_THEIR_FEET) && !player.carrying;
    asking = polite ? asking + dt + (player.meowed ? 1 : 0) : 0;
    // He does not walk off while he is being looked at like that.
    if (polite && !stayed) {
      stayed = true;
      cook.walkTo(cook.position);
      cook.lookAt(player.head, 3, false);
    } else if (!polite && stayed) {
      stayed = false;
      cook.release();
    }
    if (asking < 3 || !fromCook || fromCook.held) return;
    given = true;
    cook.friendly = true;
    cook.say("Go on, then. I wasn't going to finish it.", "fond");
    cook.gesture("place", 1.3, atItsFeet(va, 0.05));
    props.place(fromCook, atItsFeet(va, 0.06), 0.4);
  };

  // ---- the warden ---------------------------------------------------------------------------------
  let seen = false;
  let helped = history !== "fed";
  const updateWarden = (): void => {
    if (warden.seeing) seen = true;
    // The things in the van are spares, but a warden whose net has gone for a ride has no net.
    const gone = sim.record.choices.warden;
    warden.hasNet = gone !== "net";
    warden.hasTorch = gone !== "torch";
  };

  // ---- everybody else -----------------------------------------------------------------------------
  let dateTime = 0;
  let watched = false;
  let honked = false;
  let waiting = 0;
  let moved = false;
  const updateOthers = (dt: number): void => {
    dateTime = !watched && player.posture !== "stand" && inZone(zones.date, player.centre) ? dateTime + dt : 0;
    if (dateTime > 1.2) {
      watched = true;
      sim.say("Don't look now. We have company.", "fond", spots.dateInside);
      timers.after(2.6, () => sim.say("It's looking at your fish.", "calm", spots.dateInside));
      sim.tell("date:watched", spots.date);
    }
    if (!honked && !player.airborne && inZone(zones.taxi, player.centre)) {
      honked = true;
      sim.say("BEEEEEP!", "alarmed", spots.taxi);
      sim.noise(spots.taxi, 0.9, "crash");
      timers.after(1.2, () => sim.say("Wha— I'm awake! I'm awake. Where to?", "alarmed", spots.taxi));
      timers.after(20, () => (honked = false));
      sim.tell("taxi:horn", spots.taxi);
    }
    waiting = !moved && player.posture !== "stand" && near(umbrella, 1.2) ? waiting + dt : 0;
    if (waiting > 2.5) {
      moved = true;
      umbrella.say("No.", "cross");
      umbrella.walkTo(spots.umbrellaAside, () => umbrella.lookAt(spots.streetWest, 4, false));
      sim.tell("umbrella:moved", umbrella.position);
    }
  };

  sim.listen({
    pickUp: (prop) => {
      const which = dinners.get(prop);
      if (which && !eaten.has(which)) {
        eaten.add(which);
        sim.tell(`dinner:${which}`, prop.position);
      }
      if (prop.tag === "keys" || prop.tag === "torch" || prop.tag === "net") sim.tell("warden:taken", prop.position);
    },
    story: (beat) => {
      if (beat === "warden:netted") {
        // The worst that happens: a ride in the van as far as the corner, and out through the gap in the door.
        seen = false;
        sim.rescue("netted", level.catStart);
      } else if (beat === "warden:lost") {
        if (seen) sim.tell("beam:slipped", onBeat.position);
        seen = false;
      } else if (beat === "warden:chase" && !helped) {
        // The tom, who was given his lunch, walks through the torchlight. Once.
        helped = true;
        seen = false;
        warden.callOff("...Two of them? Where did THAT one come from?", 6);
        sim.tell("tom:beam", onBeat.position);
      }
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      updateTram(dt);
      updateBins();
      updateCook(dt);
      updateWarden();
      updateOthers(dt);
    },
  };
};
