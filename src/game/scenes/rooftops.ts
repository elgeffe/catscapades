import * as THREE from "three";
import { Flock } from "../../cast/flock";
import { OtherCat } from "../../cast/other-cat";
import { Stranger } from "../../cast/stranger";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The rooftops: who is up here, and what they do.
 *
 * Most of it is things and not people: a duvet that comes off the line when
 * its pegs do, a loft whose hatch is tied with the far end of that line, a
 * skylight with a dinner under it. The people are a man with a trumpet and
 * somebody lying in the sun. And there is the tom, who thinks the last roof
 * is his: he can be stared off it, or he can be brought somebody's lunch.
 * The list (`lists-city.ts`) is told what happened by `tell`.
 */

type Spots = Record<"aerial" | "below" | "towel" | "loftFront" | "loftRoost" | "wallRoost" | "skylight" | "kerb" | "table" | "sun" | "sulk" | "landed", THREE.Vector3>;
type Zones = Record<"onLine" | "east" | "loft" | "skylight" | "tomRoof" | "towel", Zone>;

const COLOURS: Record<string, HumanColours> = {
  trumpeter: { skin: 0xb98a6a, hair: 0x2a2320, top: 0xf3efe7, trousers: 0x2f3a36, slippers: 0x5b4a3a },
  sunbather: { skin: 0xe0a184, hair: 0x8c8c8c, top: 0xe6a48c, trousers: 0x3f6f8f, slippers: 0xe9c13f },
};

/** How far from its place on the line a peg has to be to have been moved, metres. */
const OFF = 0.15;
/** How long a cat has to sit on the glass to be noticed, and how long after it has spoken up before the pole is fetched, seconds. */
const NOTICED = 1.2;
const POLE = 4;
/** How near the tom his lunch has to be put down, metres. */
const SERVED = 2.6;
/** How many meows it takes to put a trumpeter off altogether. */
const WRONG_NOTES = 3;

const up = new THREE.Vector3();

export const rooftops: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const posts = level.posts as Record<string, readonly Post[]>;
  const routes = level.routes as Record<"tom", readonly THREE.Vector3[]>;
  const cast = sim.cast;
  const player = sim.player;
  const props = sim.props;
  const timers = new Timers();

  const person = (id: string): Stranger => {
    const stranger = new Stranger(sim, { id, colours: COLOURS[id] as HumanColours, post: (posts[id] as readonly Post[])[0] as Post });
    cast.strangers.push(stranger);
    return stranger;
  };
  const trumpeter = person("trumpeter");
  const sunbather = person("sunbather");
  const near = (who: Stranger, reach: number): boolean => Math.hypot(player.centre.x - who.position.x, player.centre.z - who.position.z) < reach;

  const flock = new Flock(sim, {
    id: "loft",
    count: 5,
    grounds: [{ centre: spots.loftFront, radius: 0.8 }],
    roosts: [{ centre: spots.loftRoost, along: "x" }, { centre: spots.wallRoost, along: "x" }],
  });
  cast.flocks.push(flock);

  // How it went with the tom the last time, if this is being carried on with.
  const before = sim.record.choices.tom;
  const tom = new OtherCat(sim, {
    id: "tom",
    coat: "ginger",
    build: { chonk: 0.9, fluff: 1.2 },
    home: { position: spots.sun, yaw: Math.PI },
    rest: "lie",
    temper: "proud",
    nerve: 1.5,
    territory: zones.tomRoof,
    beat: routes.tom,
    pause: 7,
    retreat: spots.sulk,
    settled: before === "beaten" ? "faced" : before === "fed" ? "friends" : undefined,
  });
  cast.cats.push(tom);

  const pegs = props.byTag("peg");
  const lunch = props.byTag("lunch")[0] ?? null;
  const movers = level.movers ?? {};
  const { duvet, landed, hatch, pane, paneOpen } = movers;

  // ---- the line and the loft --------------------------------------------------------------------
  let cleared = false;
  const swatted = new Set<Prop>();
  let untied = false;
  const updateLine = (): void => {
    // A peg lets go when a paw has been taken to it. One that has only been trodden on holds. (Carrying on from a
    // tick, they are found the way they were left: flat, if they had been seen to.)
    const flat = (): boolean => pegs.every((peg) => up.set(0, 1, 0).applyQuaternion(peg.object.quaternion).y < 0.5 || peg.position.distanceTo(peg.home) > OFF);
    if (!cleared && pegs.length > 0 && (pegs.every((peg) => swatted.has(peg)) || (sim.time < 0.5 && flat()))) {
      cleared = true;
      duvet?.show(false);
      landed?.show(true);
      sim.noise(spots.landed, 0.2, "thud");
      sim.tell("line:clear", spots.landed);
      timers.after(1.4, () => sim.say("My DUVET! Who— there's nobody up there!", "alarmed", spots.landed));
    }
    // The far end of the line is what the hatch is tied with: a cat's weight coming off it there shakes the knot out.
    if (cleared && !untied && inZone(zones.east, player.centre) && !player.airborne) {
      untied = true;
      hatch?.show(false);
      sim.tell("loft:open", spots.loftFront);
    }
  };
  let called = false;
  const updateLoft = (): void => {
    if (called || !inZone(zones.loft, player.centre)) return;
    called = true;
    flock.scare(player.centre);
  };

  // ---- dinner -----------------------------------------------------------------------------------
  let stage: "unseen" | "seen" | "heard" | "in" = "unseen";
  let sat = 0;
  let waited = 0;
  let nag = 0;
  const updateDinner = (dt: number): void => {
    if (stage === "in") return;
    const onGlass = inZone(zones.skylight, player.centre) && !player.airborne;
    if (stage === "unseen") {
      sat = onGlass && player.posture !== "stand" ? sat + dt : 0;
      if (sat > NOTICED) {
        stage = "seen";
        sim.say("Don't look now, but there is a cat on the skylight.", "calm", spots.skylight);
        sim.tell("dinner:seen", spots.skylight);
      }
    } else if (stage === "seen") {
      if (onGlass && player.meowed) {
        stage = "heard";
        waited = 0;
        sim.say("Oh, listen to it. It's starving. Henry, get the pole.", "fond", spots.skylight);
        sim.tell("dinner:heard", spots.skylight);
      }
    } else {
      // Patience: it has only to stay where it can be seen.
      const about = Math.hypot(player.centre.x - spots.skylight.x, player.centre.z - spots.skylight.z) < 1.6;
      waited = about ? waited + dt : 0;
      if (waited > POLE && !onGlass) {
        stage = "in";
        pane?.show(false);
        paneOpen?.show(true);
        sim.noise(spots.skylight, 0.3, "thud");
        sim.say("There. Come on, then. There's chicken.", "fond", spots.skylight);
        sim.tell("dinner:invited", spots.skylight);
      } else if (waited > POLE && onGlass) {
        // The glass cannot be opened with a cat sat on it.
        nag -= dt;
        if (nag <= 0) {
          nag = 6;
          sim.say("Off the glass, puss. Off. I can't open it with you on it.", "calm", spots.skylight);
        }
      }
    }
  };

  // ---- the tom ----------------------------------------------------------------------------------
  let carried = false;
  let settled = before !== undefined;
  const updateTom = (): void => {
    if (settled || !lunch || !carried || lunch.held) return;
    if (lunch.position.distanceTo(tom.position) > SERVED || !inZone(zones.tomRoof, lunch.position)) return;
    settled = true;
    tom.befriend();
    sim.choose("tom", "fed");
    sim.tell("tom:fed", tom.position);
  };

  // ---- everybody else ---------------------------------------------------------------------------
  let notes = 0;
  let practice = 3;
  let towelTime = 0;
  let towelled = false;
  let leant = false;
  const updateOthers = (dt: number): void => {
    // He practises: the same four bars, with a stop in the same place.
    practice -= dt;
    if (practice <= 0) {
      practice = 6;
      trumpeter.gesture("up", 3.4);
    }
    if (player.meowed && near(trumpeter, 4)) {
      notes += 1;
      if (notes === 1) trumpeter.say("Do you MIND.", "cross");
      else if (notes === 2) trumpeter.say("I had it. I had it, and now I have lost my place.", "cross");
      else if (notes === WRONG_NOTES) {
        trumpeter.say("All right. You start, and I'll come in.", "fond");
        trumpeter.lookAt(player.head, 6, false);
        sim.tell("trumpet:serenade", trumpeter.position);
      }
    }
    // The towel is for when the sun has moved. A cat gets there before the sun does.
    towelTime = !towelled && player.posture === "lie" && inZone(zones.towel, player.centre) ? towelTime + dt : 0;
    if (towelTime > 2) {
      towelled = true;
      sunbather.lookAt(player.head, 4, false);
      sunbather.say("I was about to move onto that. ...No, no. You stay there.", "calm");
      sim.tell("towel:taken", spots.towel);
    }
  };

  sim.listen({
    pickUp: (prop) => {
      if (prop === lunch) carried = true;
    },
    bat: (prop) => {
      if (pegs.includes(prop)) swatted.add(prop);
    },
    scratch: (where) => {
      if (leant || Math.hypot(where.x - spots.aerial.x, where.z - spots.aerial.z) > 0.7) return;
      leant = true;
      timers.after(0.8, () => {
        sim.say("Oh, COME ON! It was a penalty! Who is on that roof?", "alarmed", spots.below);
        sim.tell("aerial:leant", spots.aerial);
      });
    },
    story: (beat) => {
      if (beat === "standoff:faced:tom" && !settled) {
        settled = true;
        sim.choose("tom", "beaten");
        sim.tell("tom:beaten", tom.position);
      } else if (beat === "standoff:friends:tom" && !settled) {
        // Blinked round after all, with nothing brought: it comes to the same as being fed, as far as he is concerned.
        settled = true;
        sim.choose("tom", "fed");
        sim.tell("tom:fed", tom.position);
      }
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      updateLine();
      updateLoft();
      updateDinner(dt);
      updateTom();
      updateOthers(dt);
    },
  };
};
