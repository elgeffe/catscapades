import * as THREE from "three";
import type { GroundSample } from "../../cat/environment";
import { Stranger } from "../../cast/stranger";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import type { Mover } from "../../world/mover";
import type { Prop } from "../../world/props";
import type { Choices } from "../record";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The finale: everything.
 *
 * The house is the chain. Each link is one thing, and it is ready when it
 * has been left poised: pushed to the very edge of what it stands on and
 * no further, or (the yarn, and what came down the mountain) put where it
 * is wanted. A poised thing shows a faint dotted line to the next link;
 * when that one is poised as well, the line joins up (`Simulation.guides`).
 *
 * Two things undo the cat's work, and neither means any harm. The person,
 * asleep on the sofa, gets up now and then for a glass of water and puts
 * one poised thing back where it goes without really waking; a crash wakes
 * them properly, and they put back more. The robot vacuum goes round the
 * floor bumping whatever is left on it, and goes the other way when swatted.
 *
 * There is more than one way from the mug to the food on the fridge, and
 * any one of them will do (`WAYS`): along the shelves of the sitting room
 * and the dining table to the counter; down the cat tree with the yarn;
 * or round through the study. A way is joined when every link in it is
 * poised. Until one is, the mug will not go: swatted, it teeters at the
 * edge of the coffee table like everything else.
 *
 * And then the mug. One swat at it, with a way joined, and the camera
 * leaves the cat (`Simulation.watching`) and follows the chain down every
 * way in turn: each link goes over until one that was never got ready,
 * where that way stops and the rest of it stays standing. The yarn ball
 * comes down off the cat tree and across the room to the kitchen, gathering
 * whatever is on the floor, the vacuum included if it is in the way. Then
 * the last two links, whichever way got there: the food tips into the bowl,
 * and the cat's blanket slides to a stop in the sun. The person laughs.
 */

type LinkId = "books" | "lamp" | "table" | "fruit" | "vase" | "yarn" | "deskLamp" | "desk" | "keepsake";
/** The ways from the mug to the food, named as their lines on the list are. */
export type WayId = "shelves" | "ball" | "study";
/** Each way's links, in the order they go. */
export const WAYS: Readonly<Record<WayId, readonly LinkId[]>> = {
  shelves: ["books", "lamp", "table", "fruit"],
  ball: ["vase", "yarn"],
  study: ["deskLamp", "desk"],
};
type Spots = Record<"keepsake" | "sofa" | "sofaSide" | "kitchen" | "middle" | "food" | "bowl" | "sun" | "treeTop" | `round${number}`, THREE.Vector3>;
type Zones = Record<"treeTop" | "bed" | "coffeeTable", Zone>;

interface Link {
  readonly id: LinkId;
  readonly prop: Prop;
  /** Ready by being at the edge of what it is on, or by being somewhere in particular. */
  readonly ready: "edge" | Zone;
  poised: boolean;
  /** Which way is off the edge, for a link poised at one. */
  readonly off: THREE.Vector3;
}

const PERSON: HumanColours = { skin: 0xe8b996, hair: 0x5a3a2a, top: 0x8fa58a, trousers: 0x3a3d42, slippers: 0xd8a23f };
/** Seconds between the person's trips for a glass of water. */
const THIRST = 50;
/** How loud a noise has to be to wake the person properly. */
const CRASH = 0.75;
/** How fast the vacuum goes round, m/s, and how near it has to come to something on the floor to bump it. */
const VACUUM_PACE = 0.28;
const BUMP = 0.26;
/** How long each link that goes takes, and each that stays standing, seconds. */
const LINK_TIME = 1.6;
const SKIP_TIME = 0.35;
/** How near the edge something has to be left, past its own width, to count as poised. */
const EDGE = 0.15;
/** How fast something has to be going, m/s, to go over an edge it has got to rather than teeter there. */
const KNOCK = 2.5;
/** What the keepsake is, by what the high country remembered. */
const KEEPSAKE: Record<NonNullable<Choices["keepsake"]>, string | null> = { cone: "pineCone", feather: "feather", glove: "glove", ribbon: "ribbon", nothing: null };

const sample: GroundSample = { y: 0, normal: new THREE.Vector3() };
const va = new THREE.Vector3();
const vb = new THREE.Vector3();
const AROUND = Array.from({ length: 8 }, (_, index) => new THREE.Vector3(Math.sin((index / 8) * Math.PI * 2), 0, Math.cos((index / 8) * Math.PI * 2)));

export const home: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const movers = level.movers as Record<string, Mover>;
  const props = sim.props;
  const player = sim.player;
  const timers = new Timers();
  sim.bowlFull = false;

  // ---- what came home ------------------------------------------------------------------------------
  const brought = KEEPSAKE[sim.record.choices.keepsake ?? "nothing"];
  let keepsake: Prop | null = null;
  for (const prop of props.byTag("keepsake")) {
    if (prop.kind === brought) keepsake = prop;
    // Not this time: out of the house altogether.
    else {
      props.hold(prop);
      props.carry(prop, va.set(prop.home.x, -6, prop.home.z), new THREE.Quaternion());
    }
  }

  // ---- the links -----------------------------------------------------------------------------------
  const byHome = (kind: string, x: number, z: number): Prop =>
    props.all.filter((prop) => prop.kind === kind).sort((p, q) => Math.hypot(p.home.x - x, p.home.z - z) - Math.hypot(q.home.x - x, q.home.z - z))[0] as Prop;
  const mug = props.byTag("coffeeMug")[0] as Prop;
  const link = (id: LinkId, prop: Prop, ready: "edge" | Zone): Link => ({ id, prop, ready, poised: false, off: new THREE.Vector3() });
  const links: Link[] = [
    link("books", byHome("book", -2.3, -3.42), "edge"),
    link("lamp", props.byTag("sideLamp")[0] as Prop, "edge"),
    link("table", props.byTag("tableVase")[0] as Prop, "edge"),
    link("fruit", props.byTag("fruitBowl")[0] as Prop, "edge"),
    link("vase", props.byTag("bookcaseVase")[0] as Prop, "edge"),
    link("yarn", byHome("yarn", -1.4, -0.4), zones.treeTop),
    link("deskLamp", props.byTag("deskLamp")[0] as Prop, "edge"),
    link("desk", props.byTag("deskMug")[0] as Prop, "edge"),
  ];
  // What came home is in no way of its own: it goes last, with the blanket, if it is in the bed.
  const kept = keepsake ? link("keepsake", keepsake, zones.bed) : null;
  if (kept) links.push(kept);
  const linkOf = (id: LinkId): Link => links.find((each) => each.id === id) as Link;
  const ways = (Object.keys(WAYS) as WayId[]).map((id) => ({ id, links: WAYS[id].map(linkOf) }));
  const joined = (way: { links: readonly Link[] }): boolean => way.links.every((each) => each.poised);
  const anyJoined = (): boolean => ways.some(joined);
  const food = props.byTag("food")[0] as Prop;
  const blanket = props.byTag("blanket")[0] as Prop;
  const told = new Set<LinkId>();

  /**
   * Which way is over the edge of what a thing stands on, if it is within a paw of one and was pushed
   * that way from where it lives (an edge it was always near, against a wall, does not count).
   */
  const overEdge = (prop: Prop, off: THREE.Vector3): boolean => {
    if (prop.held || prop.broken || prop.position.y < prop.home.y - 0.15) return false;
    const moved = va.subVectors(prop.position, prop.home).setY(0);
    if (moved.length() < 0.03) return false;
    // Within a paw of the edge counts: any closer than that is luck, not play.
    const reach = prop.spec.radius * 0.85 + EDGE;
    const top = prop.position.y + 0.02;
    if (!sim.physics.groundBelow(prop.position.x, prop.position.z, top, top - 0.4, sample)) return false;
    const floor = sample.y;
    for (const way of AROUND) {
      if (way.dot(moved) < 0.02) continue;
      const x = prop.position.x + way.x * reach;
      const z = prop.position.z + way.z * reach;
      if (sim.physics.groundBelow(x, z, top, floor - 0.1, sample) && sample.y > floor - 0.06) continue;
      off.copy(way);
      return true;
    }
    return false;
  };
  const atEdge = (prop: Prop, off: THREE.Vector3): boolean => prop.still >= 0.3 && overEdge(prop, off);
  /**
   * A push hard enough to reach the edge is usually hard enough to go over it, so a thing that slides
   * up to the edge teeters there and stays: getting it there is the cat's work, and not having it go
   * too is the house's kindness. Only a hard knock sends it over from there.
   */
  const teetered = new Set<Link>();
  const mugOff = new THREE.Vector3();
  const teeter = (): void => {
    // The mug as well, while there is no way joined for it to start: it is the one thing that cannot go early.
    if (!anyJoined() && !mug.held && !mug.broken && mug.still <= 0.3 && mug.velocity.y > -0.3 && overEdge(mug, mugOff)) {
      mug.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      mug.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      mug.velocity.set(0, 0, 0);
      if (sim.catMeddling === mug) sim.controller.letGo();
    }
    for (const each of links) {
      const prop = each.prop;
      if (each.ready !== "edge" || prop.held || prop.broken) continue;
      if (prop.position.distanceTo(prop.home) < 0.03) teetered.delete(each);
      if (prop.still > 0.3) continue;
      const speed = Math.hypot(prop.velocity.x, prop.velocity.z);
      if (speed > KNOCK || prop.velocity.y < -0.3) continue;
      if (!overEdge(prop, vb)) continue;
      // Stopped dead as it lies, on its side or not: rolling is how a vase goes over.
      prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      prop.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      prop.velocity.set(0, 0, 0);
      if (sim.catMeddling === prop) sim.controller.letGo();
      if (teetered.has(each)) continue;
      teetered.add(each);
      sim.tell(`teeter:${each.id}`, prop.position);
    }
  };
  let looked = 0;
  const joinedOnce = new Set<WayId>();
  const updateLinks = (dt: number): void => {
    if (!fired) teeter();
    looked += dt;
    if (looked < 0.25 || fired) return;
    looked = 0;
    for (const each of links) {
      each.poised = each.ready === "edge" ? atEdge(each.prop, each.off) : !each.prop.held && inZone(each.ready, each.prop.position);
      if (each.poised && !told.has(each.id)) {
        told.add(each.id);
        sim.tell(`poised:${each.id}`, each.prop.position);
      }
    }
    for (const way of ways) {
      if (!joined(way) || joinedOnce.has(way.id)) continue;
      joinedOnce.add(way.id);
      sim.tell(`way:joined:${way.id}`, food.position);
    }
    // The dotted lines, along each way: from the mug, and from each poised link, to the next link on; joined up where that is poised too.
    sim.guides.length = 0;
    for (const way of ways) {
      const chain = [{ prop: mug, poised: true }, ...way.links, { prop: food, poised: true }];
      for (let index = 0; index < chain.length - 1; index += 1) {
        const from = chain[index] as { prop: Prop; poised: boolean };
        if (!from.poised) break;
        const to = chain[index + 1] as { prop: Prop; poised: boolean };
        sim.guides.push({ from: from.prop.position.clone(), to: to.prop.position.clone(), lit: to.poised });
      }
    }
  };

  // ---- the person, asleep on the sofa --------------------------------------------------------------
  const seat: Post = { position: spots.sofa.clone(), yaw: Math.PI / 2, seat: 0.45 };
  const person = new Stranger(sim, { id: "person", colours: PERSON, post: seat, sight: 3 });
  sim.cast.strangers.push(person);
  let thirst = THIRST * 0.6;
  let awake = 0;
  /** Puts one poised link back where it goes, the one nearest the way they are going. */
  const tidyOne = (near: THREE.Vector3): boolean => {
    const ready = links.filter((each) => each.poised && !each.prop.held);
    if (ready.length === 0 || person.busy) return false;
    ready.sort((p, q) => p.prop.position.distanceTo(near) - q.prop.position.distanceTo(near));
    const chosen = ready[0] as Link;
    const from = vb.copy(chosen.prop.home).setY(0);
    const towards = va.copy(spots.middle).sub(from).setY(0).normalize().multiplyScalar(0.55);
    chosen.poised = false;
    person.tidy(chosen.prop, from.add(towards).clone());
    sim.tell(`tidied:${chosen.id}`, chosen.prop.home);
    return true;
  };
  const updatePerson = (dt: number): void => {
    if (fired) return;
    thirst -= dt;
    awake = Math.max(0, awake - dt);
    if (thirst > 0 || person.busy) return;
    thirst = THIRST;
    // Up for a glass of water, half asleep, and one thing put straight on the way.
    sim.tell("person:water", spots.kitchen);
    if (!tidyOne(spots.kitchen)) person.walkTo([spots.sofaSide, spots.kitchen], () => timers.after(2, () => person.release()));
  };

  // ---- the robot vacuum ---------------------------------------------------------------------------
  const vacuum = movers.vacuum as Mover;
  const round: THREE.Vector3[] = [];
  for (let index = 0; spots[`round${index}`]; index += 1) round.push(spots[`round${index}`] as THREE.Vector3);
  let leg = 1;
  let way = 1;
  let caught = false;
  const updateVacuum = (dt: number): void => {
    if (caught) return;
    const target = round[leg] as THREE.Vector3;
    const to = va.copy(target).sub(vacuum.position).setY(0);
    const distance = to.length();
    if (distance < 0.05) {
      leg = (leg + way + round.length) % round.length;
      return;
    }
    to.multiplyScalar(Math.min(VACUUM_PACE * dt, distance) / distance);
    vacuum.place(vb.copy(vacuum.position).add(to), Math.atan2(to.x, to.z));
    for (const prop of props.all) {
      if (prop.held || prop.broken || prop.position.y > 0.2) continue;
      const dx = prop.position.x - vacuum.position.x;
      const dz = prop.position.z - vacuum.position.z;
      const apart = Math.hypot(dx, dz);
      if (apart > BUMP + prop.spec.radius * 0.5 || apart < 1e-3) continue;
      props.push(prop, va.set(dx / apart, 0.05, dz / apart).multiplyScalar(0.25 * prop.spec.mass));
    }
  };

  // ---- the chain -----------------------------------------------------------------------------------
  let fired = false;
  let count = 0;
  const watch = new THREE.Vector3();
  let watched: (() => THREE.Vector3) | null = null;
  const look = (at: () => THREE.Vector3): void => {
    watched = at;
    sim.watching = watch.copy(at());
  };
  /** The ball's way down off the tree, by where the toy mouse lives, across the room and the dining end, and into the foot of the fridge. */
  const rolling = [new THREE.Vector3(0.88, 1.18, -3.16), new THREE.Vector3(0.5, 0.07, -2.4), new THREE.Vector3(-0.3, 0.07, -1.3), new THREE.Vector3(0.3, 0.07, 1.0), new THREE.Vector3(0.9, 0.07, 3.3)];
  const gathered: { prop: Prop; offset: THREE.Vector3 }[] = [];
  const roll = (ball: Prop, then: () => void): void => {
    props.hold(ball);
    let leg = 0;
    let along = 0;
    let size = 1;
    const at = new THREE.Vector3().copy(rolling[0] as THREE.Vector3);
    look(() => at);
    const step = (dt: number): boolean => {
      const from = rolling[leg] as THREE.Vector3;
      const to = rolling[leg + 1];
      if (!to) return false;
      const length = from.distanceTo(to);
      along += (dt * 2.4) / Math.max(length, 0.01);
      if (along >= 1) {
        along = 0;
        leg += 1;
      }
      at.lerpVectors(from, to, Math.min(along, 1));
      // What it rolls over, it picks up, and it gets bigger and heavier for it.
      for (const prop of props.all) {
        if (prop === ball || prop.held || prop.broken || gathered.some((each) => each.prop === prop)) continue;
        if (prop.position.distanceTo(at) > 0.22 * size + prop.spec.radius) continue;
        props.hold(prop);
        gathered.push({ prop, offset: new THREE.Vector3().subVectors(prop.position, at).setLength(0.06 * size + prop.spec.radius * 0.5) });
        size += 0.25;
        sim.tell(`ball:gathered:${prop.kind}`, at);
      }
      if (!caught && vacuum.position.distanceTo(va.copy(at).setY(0)) < 0.3 * size + 0.17) {
        caught = true;
        size += 0.6;
        sim.tell("chain:link:vacuum", at);
        count += 1;
      }
      ball.object.scale.setScalar(size);
      props.carry(ball, at, ball.object.quaternion.setFromAxisAngle(va.set(1, 0, 0), along * 6));
      for (const each of gathered) props.carry(each.prop, vb.copy(at).add(each.offset), each.prop.object.quaternion);
      if (caught) vacuum.place(vb.copy(at).setY(0).addScaledVector(va.set(0.2, 0, 0.1), size * 0.3), vacuum.yaw + dt * 5);
      return true;
    };
    rollStep = step;
    finishRoll = () => {
      rollStep = null;
      props.release(ball, va.set(-0.4, 0, 1.2));
      for (const each of gathered) props.release(each.prop, va.set((Math.random() - 0.5) * 2, 1.5, 1 + Math.random()));
      then();
    };
  };
  let rollStep: ((dt: number) => boolean) | null = null;
  let finishRoll: (() => void) | null = null;

  const fire = (): void => {
    fired = true;
    sim.guides.length = 0;
    person.halt();
    count = 1;
    sim.tell("chain:start", mug.position);
    look(() => mug.position);
    // Every way in turn, each as far as it goes: a way stops at the first link never got ready, and the rest of it stays standing.
    const order: (Link | { stop: WayId; rest: Link[] })[] = [];
    for (const way of ways) {
      const short = way.links.findIndex((each) => !each.poised);
      if (short < 0) order.push(...way.links);
      else order.push(...way.links.slice(0, short), { stop: way.id, rest: way.links.slice(short) });
    }
    if (kept?.poised) order.push(kept);
    const next = (index: number): void => {
      const each = order[index];
      if (!each) {
        finale();
        return;
      }
      if ("stop" in each) {
        sim.tell(`way:short:${each.stop}`, (each.rest[0] as Link).prop.position);
        for (const standing of each.rest) sim.tell(`chain:skip:${standing.id}`, standing.prop.position);
        timers.after(SKIP_TIME, () => next(index + 1));
        return;
      }
      count += 1;
      sim.tell(`chain:link:${each.id}`, each.prop.position);
      if (each.id === "yarn") {
        roll(each.prop, () => next(index + 1));
        return;
      }
      if (each.id === "keepsake") {
        // It goes last, with the blanket, into the sun.
        timers.after(0.2, () => next(index + 1));
        return;
      }
      look(() => each.prop.position);
      const mass = each.prop.spec.mass;
      props.strike(each.prop, va.copy(each.off).multiplyScalar(1.6 * mass).setY(0.6 * mass), vb.copy(each.prop.position).setY(each.prop.position.y + 0.05));
      timers.after(LINK_TIME, () => next(index + 1));
    };
    timers.after(LINK_TIME, () => next(0));
  };

  /** The last two links, whatever was built: the food into the bowl, and the blanket into the sun. */
  const finale = (): void => {
    look(() => spots.bowl);
    props.place(food, va.copy(spots.bowl).add(new THREE.Vector3(0.12, 0.12, 0.08)), 1.1);
    sim.bowlFull = true;
    count += 1;
    sim.tell("chain:link:food", spots.bowl);
    timers.after(LINK_TIME, () => {
      const start = blanket.position.clone();
      const keep = keepsake && inZone(zones.bed, keepsake.position) ? keepsake : null;
      props.hold(blanket);
      if (keep) props.hold(keep);
      let t = 0;
      const at = new THREE.Vector3().copy(start);
      look(() => at);
      slide = (dt: number) => {
        t = Math.min(1, t + dt / 2);
        const eased = 1 - (1 - t) * (1 - t);
        at.lerpVectors(start, va.copy(spots.sun).setY(start.y), eased);
        props.carry(blanket, at, blanket.object.quaternion);
        if (keep) props.carry(keep, vb.copy(at).setY(at.y + 0.08), keep.object.quaternion);
        if (t < 1) return;
        slide = null;
        props.release(blanket, va.set(0, 0, 0));
        if (keep) props.release(keep, va.set(0, 0, 0));
        count += 1;
        sim.tell("chain:link:blanket", at);
        laugh();
      };
    });
  };
  let slide: ((dt: number) => void) | null = null;

  const laugh = (): void => {
    person.release();
    person.walkTo([spots.sofaSide, spots.middle], () => {
      person.lookAt(player.centre, 6);
      person.say("...oh.", "calm");
      timers.after(1.6, () => person.say("Ha. Ha ha. HA HA HA.", "fond"));
      timers.after(3.2, () => {
        sim.watching = null;
        watched = null;
        sim.tell(`chain:done:${count}`, spots.middle);
      });
    });
  };

  sim.listen({
    bat: (prop) => {
      if (!fired && prop === mug && anyJoined()) fire();
    },
    // However the mug comes off the table, that is the start of it.
    fall: (prop) => {
      if (!fired && prop === mug && anyJoined()) fire();
    },
    swipe: () => {
      if (caught || fired) return;
      if (Math.hypot(player.chest.x - vacuum.position.x, player.chest.z - vacuum.position.z) > 0.5) return;
      way = -way;
      leg = (leg + way + round.length) % round.length;
      sim.tell("vacuum:turned", vacuum.position);
    },
    noise: (_where, loudness) => {
      if (fired || loudness < CRASH || awake > 0) return;
      // A crash before the end wakes them properly, and they put back more than one thing.
      awake = 20;
      person.say("Mm? What was that?", "calm");
      sim.tell("person:woke", spots.sofa);
      tidyOne(spots.sofa);
      timers.after(9, () => void tidyOne(spots.sofa));
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      updateLinks(dt);
      updatePerson(dt);
      updateVacuum(dt);
      if (rollStep && !rollStep(dt)) finishRoll?.();
      slide?.(dt);
      if (watched) sim.watching = watch.copy(watched());
    },
    prompt() {
      if (fired) return { action: "meow", text: "Watch" };
      if (Math.hypot(mug.position.x - player.chest.x, mug.position.z - player.chest.z) < 0.6 && anyJoined()) return { action: "swipe", text: "One swat" };
      if (Math.hypot(player.chest.x - vacuum.position.x, player.chest.z - vacuum.position.z) < 0.5) return { action: "swipe", text: "Send the vacuum the other way" };
      return null;
    },
  };
};
