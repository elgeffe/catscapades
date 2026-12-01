import * as THREE from "three";
import { OtherCat } from "../../cast/other-cat";
import { inZone, type Zone } from "../../world/level";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The back garden: what there is in it besides the cat and its person, and
 * the two things in it that are not simply there for the taking.
 *
 *   - The sausages. Taken while the person can see, they are taken straight
 *     back. So something has to make them look the other way (a crash out
 *     on the lawn sends them to see what it was), or else the cat sits at
 *     their feet while they cook and looks at them until they give in.
 *   - The side gate is shut and bolted. The way out is the way next door's
 *     cat comes in: off the shed roof onto the board along the top of the
 *     west fence, and along it to the gate. Next door's cat is sitting on
 *     the board, and thinks it is hers. She can be stared off it; or brought
 *     a sausage, after which she will take a slow blink as meant, and walks
 *     the rest of the way ahead.
 *
 * The person's day is their own (`src/human`); this only says the things
 * that are about today.
 */

type Spots = Record<"neighbour" | "neighbourOff", THREE.Vector3>;
type Zones = Record<"rail", Zone>;

/** How near the person the cat has to sit to be begging, metres, and how long it takes them to give in, seconds. */
const AT_THEIR_FEET = 1.2;
const GIVE_IN = 4.5;
/** How near the barbecue they have to be to be minding it, metres: from further off they cannot get to the cat in time. */
const MINDING = 3.5;
/** How near next door's cat lets anybody come along the board before she lashes out, metres; and how near her a sausage has to be put down to count as hers. */
const TOO_NEAR = 0.55;
const SERVED = 0.7;

export const garden: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const player = sim.player;
  const props = sim.props;
  const human = sim.human;
  const timers = new Timers();
  const va = new THREE.Vector3();

  const sausages = props.byTag("sausage");
  const isSausage = (prop: Prop | null): prop is Prop => prop !== null && prop.tag === "sausage";

  // ---- next door's cat --------------------------------------------------------------------------
  const before = sim.record.choices.neighbour;
  const neighbour = new OtherCat(sim, {
    id: "neighbour",
    coat: "tuxedo",
    build: { chonk: 0.3 },
    home: { position: spots.neighbour, yaw: Math.PI },
    rest: "sit",
    temper: "proud",
    nerve: 1.2,
    territory: zones.rail,
    retreat: spots.neighbourOff,
    settled: before,
  });
  sim.cast.cats.push(neighbour);
  /** Along the board ahead of the cat, past the gate, to her end of it. */
  const herWay = [spots.neighbourOff];
  let settled = before !== undefined;
  let lashed = 0;
  const settle = (how: "faced" | "friends"): void => {
    if (settled) return;
    settled = true;
    sim.choose("neighbour", how);
    sim.tell(`neighbour:${how}`, neighbour.position);
    if (how === "friends") neighbour.lead(herWay);
  };
  sim.listen({
    story: (beat) => {
      if (beat === "standoff:faced:neighbour") settle("faced");
      else if (beat === "standoff:friends:neighbour") settle("friends");
    },
  });
  if (before === "friends") neighbour.lead(herWay);

  const updateNeighbour = (dt: number): void => {
    lashed = Math.max(0, lashed - dt);
    // A sausage put down by her on the board: she has been brought something, and that changes things.
    if (!settled) {
      for (const sausage of sausages) {
        if (sausage.held || sim.carried === sausage || !inZone(zones.rail, sausage.position)) continue;
        if (sausage.position.distanceTo(neighbour.position) > SERVED) continue;
        neighbour.befriend();
        settle("friends");
        break;
      }
    }
    // Nothing settled, and the cat walking right up to her along her board as if she were not there: she lashes out,
    // and it goes back the way it came. One that has stopped to have it out with her is having it out with her.
    if (settled || lashed > 0 || !inZone(zones.rail, player.centre) || player.puffed > 0.3 || player.blinking > 0.3) return;
    const near = Math.hypot(player.centre.x - neighbour.position.x, player.centre.z - neighbour.position.z);
    if (near > TOO_NEAR) return;
    lashed = 1.5;
    sim.startleCat(neighbour.position.x, neighbour.position.z);
    sim.tell("neighbour:lashed", neighbour.position);
  };

  // ---- the sausages -----------------------------------------------------------------------------
  let went: "nowhere" | "stolen" | "given" = sim.record.choices.sausage ?? "nowhere";
  let lookedAway = false;
  let begging = 0;
  let asked = false;
  let told = 0;

  const updateSausages = (dt: number): void => {
    told = Math.max(0, told - dt);
    if (went !== "nowhere") return;
    // Gone to see what that was: the barbecue is nobody's for a moment.
    if (human?.alarmed && !lookedAway) {
      lookedAway = true;
      sim.tell("sausage:away", human.position);
    } else if (!human?.alarmed) lookedAway = false;

    const carried = sim.carried;
    if (isSausage(carried)) {
      const far = carried.position.distanceTo(carried.home);
      // Seen with it, and not yet away with it: it is had back.
      if (human && human.seesCat && !human.alarmed && human.position.distanceTo(carried.home) < MINDING && far < 4) {
        if (told <= 0) human.speak(["Drop it. DROP it.", "That is DINNER.", "Oh no you don't."], "cross");
        told = 2;
        sim.snatch();
        sim.tell("sausage:seen", human.position);
        return;
      }
      if (far > 4) {
        went = "stolen";
        sim.choose("sausage", "stolen");
        sim.tell("sausage:stolen", player.centre);
        timers.after(3, () => human?.speak(["Where have the— there were THREE.", "Has anybody seen a sausage?"], "curious"));
      }
      return;
    }
    if (!human) return;

    // Sat at their feet while they cook, looking up.
    const cooking = human.activity.kind === "station" && human.activity.name === "coffee" && human.activity.stage === "use";
    const sat = player.posture !== "stand" && !player.carrying && Math.hypot(player.centre.x - human.position.x, player.centre.z - human.position.z) < AT_THEIR_FEET;
    begging = cooking && sat ? begging + dt : 0;
    if (begging > 1.2 && !asked) {
      asked = true;
      human.speak(["Don't look at me like that.", "These are not for cats.", "No. Absolutely not."], "fond");
    }
    if (begging < 0.01) asked = false;
    if (begging > GIVE_IN) {
      const sausage = sausages.find((one) => !one.held && !one.broken && one.position.distanceTo(one.home) < 0.3) ?? null;
      if (!sausage) return;
      went = "given";
      human.speak(["Oh, go on then. Don't tell anyone.", "Fine. ONE. And you didn't get it from me."], "fond");
      props.place(sausage, va.set(player.chest.x + Math.sin(player.yaw) * 0.32, player.ground + 0.03, player.chest.z + Math.cos(player.yaw) * 0.32), player.yaw + Math.PI / 2);
      sim.choose("sausage", "given");
      sim.tell("sausage:given", player.centre);
    }
  };

  return {
    update(dt) {
      timers.update(dt);
      updateNeighbour(dt);
      updateSausages(dt);
    },
    prompt() {
      // At her on the board, with nothing settled: the two ways it can go.
      if (!settled && neighbour.standing) return { action: "puff", text: "Make yourself big" };
      return null;
    },
  };
};
