import * as THREE from "three";
import { Critter } from "../../cast/critter";
import { OtherCat } from "../../cast/other-cat";
import { Paths } from "../../cast/paths";
import { Stranger } from "../../cast/stranger";
import { Warden } from "../../cast/warden";
import { angleDelta } from "../../core/math";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import type { Mover } from "../../world/mover";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Timers, type Scene, type Stage } from "./scene";

/**
 * The pound: who is in it, and what goes on there at night.
 *
 * The cat is in a pen, and so is everybody else. Each pen is held shut by
 * a bolt at the foot of its door, which a blow only rattles: a paw laid
 * against it and pushed, patiently, works it out of its hole. The old cat
 * in the next pen shows how, now and then, and then lets it drop again,
 * because he gets fed here.
 *
 * Nothing here is done by the cat alone. The dog barks at whatever it can
 * see, and the warden comes to see what it is barking at. The parrot says
 * whatever the warden says, loudly, when it is spoken to. The rabbits go
 * everywhere. The feral in the last pen goes for anything that moves, the
 * warden included, and a warden who has been gone for sits in the van for
 * a while with the doors locked.
 *
 * What went missing in the night shift is missing here too, and decides
 * which way into the office is open: no keys, and its door will not lock;
 * no torch, and the back passage is dark and its door is propped; no net,
 * and the window onto the yard is open, and nobody can do more than shout.
 *
 * The button over the filing cabinet opens every pen at once. In the
 * confusion the yard gate is unlocked, and swings shut behind whatever goes
 * through it, unless a cat sits in the gateway and holds it for one more:
 * whoever it let out first. The list (`lists-wild.ts`) is told by `tell`.
 */

type Spots = Record<
  | "desk" | "pen0" | "pen1" | "pen2" | "pen3" | "pen4" | "pen5" | "pen6" | "doorA" | "doorB" | "radio" | "panel" | "perch" | "perchOffice"
  | "van" | "vanCab" | "gateIn" | "gateOut" | "yardMid" | "officeMid" | "officeIn" | "corridorEast" | "corridorMid" | "corridorWest"
  | "laundryIn" | "laundryMid" | "passageWest" | "passageMid" | "backIn" | "passageEast" | "yardDoor" | "yardWest" | "windowOut",
  THREE.Vector3
>;
type Zones = Record<"corridor" | "office" | "panel" | "laundry" | "yard" | "gateway" | "out" | "shelf", Zone>;

const WARDEN: HumanColours = { skin: 0xd9a385, hair: 0x33302c, top: 0x3a4f3f, trousers: 0x2c2d31, slippers: 0x15130f };
/** How far a bolt has to be out of its hole for the door to swing, metres; and how long after a paw was laid on it that still counts as patience, seconds. */
const BOLT_OUT = 0.045;
const PATIENT = 4;
/** How fast a door swings, radians a second. */
const SWING = 2.4;
/** Who might come out of the gate with the cat, and the pens they are let out of. */
const COMPANIONS = { dog: 2, parrot: 3, rabbits: 5 } as const;
type Companion = keyof typeof COMPANIONS;
/** What the parrot has heard the warden say, and says back. */
const PARROT = ["WHAT WAS THAT?", "HM? HM?", "COME HERE, PUSS.", "MUST HAVE BEEN A RAT."] as const;

const va = new THREE.Vector3();

export const pound: Stage = (sim: Simulation): Scene => {
  const level = sim.level;
  const spots = level.spots as Spots;
  const zones = level.zones as Zones;
  const posts = level.posts as Record<string, readonly Post[]>;
  const movers = level.movers as Record<string, Mover>;
  const cast = sim.cast;
  const player = sim.player;
  const props = sim.props;
  const timers = new Timers();
  // What went for a ride on the tram. A cat that comes here without having been to the night shift finds the keys gone.
  const gone = sim.record.choices.warden ?? "keys";
  if (gone === "torch") {
    sim.unlit.add("laundry");
    sim.unlit.add("passage");
  }

  // ---- doors -------------------------------------------------------------------------------------
  interface Swing {
    readonly mover: Mover;
    readonly shut: number;
    readonly open: number;
    want: boolean;
    angle: number;
  }
  const swings = new Map<string, Swing>();
  const hang = (name: string, open: number): Swing => {
    const mover = movers[name] as Mover;
    const swing = { mover, shut: mover.yaw, open, want: false, angle: mover.yaw };
    swings.set(name, swing);
    return swing;
  };
  const HALF = Math.PI / 2;
  const pens: Swing[] = [];
  for (let index = 0; index < 5; index += 1) pens.push(hang(`pen${index}`, 1.75));
  for (let index = 5; index < 7; index += 1) pens.push(hang(`pen${index}`, Math.PI - 1.75));
  const officeDoor = hang("officeDoor", -0.15);
  const backDoor = hang("backDoor", -HALF + 0.1);
  const gate = hang("gate", -0.1);
  const officeOpen = gone === "keys";
  const backOpen = gone === "torch";
  officeDoor.want = officeOpen;
  backDoor.want = backOpen;
  // No net, and the window was left open for the warden to call out of: it is not there to shut.
  movers.window?.show(gone !== "net");
  const updateDoors = (dt: number): void => {
    for (const swing of swings.values()) {
      const target = swing.want ? swing.open : swing.shut;
      const off = target - swing.angle;
      if (Math.abs(off) < 1e-4) continue;
      swing.angle += Math.sign(off) * Math.min(Math.abs(off), SWING * dt);
      swing.mover.place(swing.mover.position, swing.angle);
    }
  };
  for (const swing of swings.values()) {
    swing.angle = swing.want ? swing.open : swing.shut;
    swing.mover.place(swing.mover.position, swing.angle);
  }

  // ---- the bolts ---------------------------------------------------------------------------------
  const bolts = pens.map((_, index) => props.byTag(`latch${index}`)[0] as Prop);
  const laid = bolts.map(() => -100);
  const rattled = bolts.map(() => 0);
  const opened = pens.map(() => false);
  const openPen = (index: number, by: "cat" | "button"): void => {
    if (opened[index]) return;
    opened[index] = true;
    (pens[index] as Swing).want = true;
    sim.tell(`pen:open:${index}`, (pens[index] as Swing).mover.position);
    if (by === "cat") sim.tell(`pen:bolt:${index}`, (pens[index] as Swing).mover.position);
    letOut(index);
  };
  const shutPen = (index: number): void => {
    opened[index] = false;
    (pens[index] as Swing).want = false;
    const bolt = bolts[index] as Prop;
    props.place(bolt, bolt.home, bolt.homeYaw);
  };
  /** True while the old hand is showing how it is done: his bolt is out, and that is his business. */
  let showingHow = false;
  const updateBolts = (dt: number): void => {
    bolts.forEach((bolt, index) => {
      if (opened[index] || bolt.held || (index === 1 && showingHow)) return;
      const out = Math.hypot(bolt.position.x - bolt.home.x, bolt.position.z - bolt.home.z);
      if (out < BOLT_OUT) {
        rattled[index] = 0;
        return;
      }
      // Pushed out patiently, it is out. Knocked, it drops back into its hole.
      if (sim.time - (laid[index] as number) < PATIENT) {
        openPen(index, "cat");
        return;
      }
      rattled[index] = (rattled[index] as number) + dt;
      if ((rattled[index] as number) > 0.5) {
        props.place(bolt, bolt.home, bolt.homeYaw);
        sim.tell(`bolt:rattled:${index}`, bolt.position);
        rattled[index] = 0;
      }
    });
  };

  // ---- the ways about ----------------------------------------------------------------------------
  const ways = {
      desk: spots.desk,
      officeMid: spots.officeMid,
      officeIn: spots.officeIn,
      corridorEast: spots.corridorEast,
      corridorMid: spots.corridorMid,
      corridorWest: spots.corridorWest,
      laundryIn: spots.laundryIn,
      laundryMid: spots.laundryMid,
      passageWest: spots.passageWest,
      passageMid: spots.passageMid,
      backIn: spots.backIn,
      passageEast: spots.passageEast,
      yardDoor: spots.yardDoor,
      yardWest: spots.yardWest,
      yardMid: spots.yardMid,
      van: spots.van,
      gateIn: spots.gateIn,
      windowOut: spots.windowOut,
  };
  const doors: [string, string][] = [
    ["officeIn", "corridorEast"],
    ["passageMid", "backIn"],
  ];
  const halls: [string, string][] = [
      ["officeMid", "officeIn"],
      ["corridorEast", "corridorMid"],
      ["corridorMid", "corridorWest"],
      ["corridorMid", "laundryIn"],
      ["laundryIn", "laundryMid"],
      ["laundryMid", "passageWest"],
      ["passageWest", "passageMid"],
      ["backIn", "officeMid"],
      ["passageMid", "passageEast"],
      ["passageEast", "yardDoor"],
      ["yardDoor", "yardWest"],
      ["yardWest", "yardMid"],
      ["yardMid", "van"],
      ["yardMid", "gateIn"],
      ["yardWest", "windowOut"],
  ];
  // The warden goes through any door, opening it on the way. Everybody else goes through the ones that are open.
  const paths = new Paths(sim.physics, ways, [...halls, ...doors]);
  const afoot = new Paths(sim.physics, ways, [...halls, ...doors.filter(([from]) => (from === "officeIn" ? gone === "keys" : gone === "torch"))]);

  // ---- the warden --------------------------------------------------------------------------------
  const onBeat = new Stranger(sim, { id: "warden", colours: WARDEN, post: posts.warden as readonly Post[] });
  onBeat.paths = paths;
  cast.strangers.push(onBeat);
  // A desk is within reach of a net. The shelf along the corridor is not.
  const warden = new Warden(sim, onBeat, paths, { reach: 6.5, netReach: 0.95 });
  cast.wardens.push(warden);
  warden.hasTorch = gone !== "torch";
  warden.hasNet = gone !== "net";
  /** True while the warden is in their office. */
  const inOffice = (): boolean => inZone(zones.office, va.copy(onBeat.position).setY(0.5));
  // A door that is not open for the cat is open for the warden, while they go through it. So a cat can go in behind them.
  const updateWarden = (): void => {
    const by = (point: THREE.Vector3): boolean => Math.hypot(onBeat.position.x - point.x, onBeat.position.z - point.z) < 1.3;
    if (!officeOpen) officeDoor.want = by(spots.doorA);
    if (!backOpen) backDoor.want = by(spots.doorB);
  };

  // ---- who else is here -------------------------------------------------------------------------
  const oldHand = new OtherCat(sim, { id: "oldhand", coat: "tabby", build: { chonk: 0.05, fluff: 0.75 }, home: { position: spots.pen1, yaw: Math.PI }, rest: "sit", temper: "easy" });
  const feral = new OtherCat(sim, {
    id: "feral",
    coat: "smoke",
    build: { chonk: 0.15, fluff: 1.5 },
    home: { position: spots.pen4, yaw: Math.PI },
    rest: "lie",
    temper: "unmovable",
    nerve: 3,
  });
  cast.cats.push(oldHand, feral);
  const penZone = (centre: THREE.Vector3, north: boolean): Zone => ({
    min: new THREE.Vector3(centre.x - 1.2, -0.1, north ? 1.2 : -4.4),
    max: new THREE.Vector3(centre.x + 1.2, 1, north ? 4.4 : -1.2),
  });
  const dog = new Critter(sim, { id: "dog", kind: "dog", home: spots.pen2, yaw: Math.PI, range: penZone(spots.pen2, true) });
  const parrot = new Critter(sim, { id: "parrot", kind: "parrot", home: spots.pen3, yaw: Math.PI, flies: true });
  const rabbits = [0, 1, 2, 3].map(
    (index) => new Critter(sim, { id: `rabbit${index}`, kind: "rabbit", home: va.copy(spots.pen5).add(new THREE.Vector3((index % 2) * 0.6 - 0.3, 0, Math.floor(index / 2) * 0.5)).clone(), range: penZone(spots.pen5, false), shy: 0.7, tint: [0x8a7a68, 0xe9e2d2, 0x5a4a3a, 0xb8a37a][index] }),
  );
  const tortoise = new Critter(sim, { id: "tortoise", kind: "tortoise", home: spots.pen6, yaw: 0, range: penZone(spots.pen6, false) });
  for (const critter of [dog, parrot, ...rabbits, tortoise]) critter.paths = afoot;
  cast.critters.push(dog, parrot, ...rabbits, tortoise);
  /** The run of the place, for anybody who is out: the corridor, the laundry and the back passage. */
  const loose: Zone = { min: new THREE.Vector3(-11.6, -0.1, -4.2), max: new THREE.Vector3(1.6, 1, 0.8) };

  let companion: Companion | null = null;
  let chosen = false;
  const companions = (): Critter[] => (companion === "dog" ? [dog] : companion === "parrot" ? [parrot] : companion === "rabbits" ? rabbits : []);
  /** Somewhere for a parrot following the cat to be: over its head, or over the walls if there is one in the way. */
  const above = new THREE.Vector3();
  const look = new THREE.Vector3();
  const overCat = (): THREE.Vector3 => {
    above.set(player.centre.x, player.ground + 1.5, player.centre.z);
    const far = above.distanceTo(parrot.position);
    if (far > 0.5 && sim.physics.raycast(parrot.position, look.subVectors(above, parrot.position).normalize(), far, "ground") < far - 0.1) above.y = 3.3;
    return above;
  };
  const letOut = (index: number): void => {
    const which = (Object.keys(COMPANIONS) as Companion[]).find((name) => COMPANIONS[name] === index) ?? null;
    if (which && companion === null) {
      // The first one out is the one that sticks to the cat.
      companion = which;
      sim.tell(`companion:${which}`, (pens[index] as Swing).mover.position);
    }
    const follows = which !== null && which === companion;
    // Whoever comes out comes out through the door first: the corridor side of it, and then wherever they are going.
    const penX = index < 5 ? [spots.pen0, spots.pen1, spots.pen2, spots.pen3, spots.pen4][index]!.x : index === 5 ? spots.pen5.x : spots.pen6.x;
    const inside = new THREE.Vector3(penX, 0, index < 5 ? 1.7 : -1.7);
    const front = va.set(index < 5 ? (index === 4 ? spots.pen4.x : [spots.pen0, spots.pen1, spots.pen2, spots.pen3][index]!.x) : (index === 5 ? spots.pen5.x : spots.pen6.x), 0, index < 5 ? 0.35 : -0.35).clone();
    if (index === 2) {
      // Out, its patch is the whole of the run.
      (dog.spec as { range?: Zone }).range = loose;
      dog.goTo(inside, true, () => dog.goTo(front, true, () => (follows ? dog.follow(() => player.centre, 1.0) : dog.release())));
    } else if (index === 3) {
      if (follows) parrot.goTo(va.copy(front).setY(1.4).clone(), false, () => parrot.follow(overCat, 0.7));
      else parrot.goTo(va.copy(front).setY(1.4).clone(), false, () => parrot.goTo(spots.perch, false, () => parrot.stay()));
    } else if (index === 5) {
      rabbits.forEach((rabbit, order) => {
        (rabbit.spec as { range?: Zone }).range = loose;
        rabbit.goTo(inside, true, () => rabbit.goTo(front, true, () => (follows ? rabbit.follow(() => player.centre, 0.6 + order * 0.35) : rabbit.goTo(va.set(-10.6 + order * 0.9, 0, 0).clone(), true, () => rabbit.release()))));
      });
      sim.tell("rabbits:out", spots.pen5);
    } else if (index === 6) {
      // The tortoise sets off for the yard at once, and gets there in the end if nothing shuts in front of it.
      tortoise.goTo(inside, false, () =>
        tortoise.goTo(front, false, () =>
          tortoise.goTo(spots.yardMid, false, () => {
            tortoise.stay();
            sim.tell("tortoise:yard", tortoise.position);
          }),
        ),
      );
    } else if (index === 4) goesFor();
    else if (index === 1) sim.tell("oldhand:stays", spots.pen1);
  };

  // ---- the dog: it barks at whatever it can see ----------------------------------------------
  let barking = 0;
  let bout = 0;
  let rest = 0;
  const dogSees = (point: THREE.Vector3, height: number): boolean => {
    // Not up on the shelf, and not through a wall: in front of it in the corridor, or wherever it is if it is out.
    if (height > 0.9) return false;
    const near = Math.hypot(point.x - dog.position.x, point.z - dog.position.z);
    if (near > 3.6) return false;
    if (!opened[2] && point.z > 1.1) return false;
    return sim.physics.raycast(va.set(dog.position.x, 0.5, dog.position.z), new THREE.Vector3(point.x - dog.position.x, 0, point.z - dog.position.z).normalize(), near, "ground") >= near - 0.2;
  };
  const updateDog = (dt: number): void => {
    rest = Math.max(0, rest - dt);
    barking = Math.max(0, barking - dt);
    if (rest > 0 || barking > 0 || companion === "dog") return;
    // A cat at its bolt is not something to bark at: the dog knows exactly what that is, and holds its breath.
    const atBolt = Math.hypot(player.centre.x - (bolts[2] as Prop).position.x, player.centre.z - (bolts[2] as Prop).position.z) < 1.1;
    const something =
      (!player.airborne && !atBolt && dogSees(player.centre, player.ground) ? player.centre : null) ??
      rabbits.find((rabbit) => opened[5] && dogSees(rabbit.position, 0))?.position ??
      (opened[4] && dogSees(feral.position, 0) ? feral.position : null);
    if (!something) {
      bout = 0;
      return;
    }
    dog.alert = 1;
    barking = 0.9;
    bout += 1;
    sim.say(bout % 2 ? "WOOF! WOOF!" : "ROWF!", "alarmed", va.copy(dog.position).setY(1.0));
    sim.noise(dog.position, 0.85, "crash");
    sim.tell("dog:bark", dog.position);
    if (bout >= 4) {
      bout = 0;
      rest = 6;
    }
  };

  // ---- the parrot: it says what the warden says, when it is spoken to -------------------------
  let parroted = 0;
  let squawks = 0;
  const updateParrot = (dt: number): void => {
    parroted = Math.max(0, parroted - dt);
    if (!player.meowed || parroted > 0) return;
    if (player.centre.distanceTo(parrot.position) > 3.5) return;
    parroted = 3;
    timers.after(0.6, () => {
      const line = PARROT[squawks % PARROT.length] as string;
      squawks += 1;
      sim.say(line, "alarmed", va.copy(parrot.position).setY(parrot.position.y + 0.4));
      sim.noise(parrot.position, 0.8, "crash");
      sim.tell("parrot:said", parrot.position);
    });
  };

  // ---- the feral: it goes for anything that moves --------------------------------------------
  let wentFor = false;
  function goesFor(): void {
    sim.tell("feral:out", feral.position);
    feral.rush([spots.corridorEast, ...paths.route(spots.corridorEast, onBeat.position)], null);
  }
  let chaseTime = 0;
  const updateFeral = (dt: number): void => {
    if (!opened[4]) return;
    if (feral.running) {
      // Whatever it went for has moved: it goes for where they are now.
      chaseTime += dt;
      if (!wentFor && chaseTime > 1.5) {
        chaseTime = 0;
        feral.rush(paths.route(feral.position, onBeat.position), null);
      }
      // It is after the warden, wherever they have got to.
      if (!wentFor && Math.hypot(feral.position.x - onBeat.position.x, feral.position.z - onBeat.position.z) < 1.3) {
        wentFor = true;
        warden.standDown(paths.route(onBeat.position, spots.vanCab), 40, "NOPE. Nope nope nope.");
        sim.tell("feral:warden", onBeat.position);
        // And then back to its own pen by the front of it, to wait for whatever moves next.
        timers.after(4, () => feral.rush([...paths.route(feral.position, spots.corridorEast), va.set(spots.pen4.x, 0, 0.3).clone(), spots.pen4], null));
        timers.after(42, () => (wentFor = false));
      }
    }
  };

  // ---- the old hand: shows how, and thinks better of it --------------------------------------
  let showing = 18;
  const updateOldHand = (dt: number): void => {
    if (opened[1]) return;
    const near = Math.hypot(player.centre.x - spots.pen1.x, player.centre.z - spots.pen1.z) < 5;
    showing -= near ? dt : 0;
    if (showing > 0) return;
    showing = 22;
    const bolt = bolts[1] as Prop;
    const pen = pens[1] as Swing;
    showingHow = true;
    props.place(bolt, va.copy(bolt.home).setZ(bolt.home.z - 0.12), bolt.homeYaw);
    timers.after(0.8, () => {
      pen.want = true;
      sim.tell("oldhand:latch", spots.pen1);
      // A cat that is looking his way, and close enough to see, has learnt something.
      const looking = Math.abs(angleDelta(player.yaw, Math.atan2(spots.pen1.x - player.centre.x, spots.pen1.z - player.centre.z))) < 1.1;
      if (looking && Math.hypot(player.centre.x - spots.pen1.x, player.centre.z - spots.pen1.z) < 4) sim.tell("oldhand:watched", spots.pen1);
    });
    timers.after(2.6, () => {
      showingHow = false;
      if (opened[1]) return;
      pen.want = false;
      props.place(bolt, bolt.home, bolt.homeYaw);
    });
  };
  // His door swings a little way and no further.
  (pens[1] as { open: number }).open = 0.45;

  // ---- the button --------------------------------------------------------------------------------
  let pressed = false;
  let unlocked = false;
  const press = (): void => {
    if (pressed) return;
    if (inOffice() && !warden.away) {
      onBeat.say("Don't you DARE.", "alarmed");
      warden.investigate(spots.panel, null);
      sim.tell("panel:caught", spots.panel);
      return;
    }
    pressed = true;
    sim.tell("panel:away", spots.panel);
    sim.tell("panel:pressed", spots.panel);
    sim.say("BZZZZT", "alarmed", spots.panel);
    for (let index = 0; index < pens.length; index += 1) {
      if (index === 1) {
        // The old hand stays where he is. He gets fed here.
        (pens[1] as { open: number }).open = 1.75;
      }
      openPen(index, "button");
    }
    unlocked = true;
    if (!warden.away) {
      onBeat.say("Oh no. Oh, no no no. Everybody stay CALM.", "alarmed");
      warden.standDown(paths.route(onBeat.position, spots.corridorWest), 25, null);
    }
    sim.tell("gate:unlocked", spots.gateIn);
  };

  // ---- the gate ----------------------------------------------------------------------------------
  let gateHeld = 0;
  let left = false;
  const updateGate = (dt: number): void => {
    if (!unlocked) return;
    const at = player.centre;
    const inGateway = inZone(zones.gateway, va.copy(at).setY(player.ground + 0.1));
    const near = Math.hypot(at.x - zones.gateway.max.x + 0.5, at.z - (zones.gateway.min.z + zones.gateway.max.z) / 2) < 1.2;
    // It opens for a cat that leans on it, and swings to behind it.
    gateHeld = near || inGateway ? 1.0 : Math.max(0, gateHeld - dt);
    gate.want = gateHeld > 0;
    const sat = inGateway && player.posture !== "stand";
    const helpers = companions();
    if (helpers.length > 0 && !chosen) {
      const dx = at.x - zones.gateway.min.x;
      // Near the gate, whoever is following waits to see whether it will be held for them.
      // One still trotting up behind keeps coming until it is near too.
      if (dx > -3.5 && !sat) for (const helper of helpers) if (helper.mode === "follow" && helper.position.x - zones.gateway.min.x > -4.5) helper.stay();
      if (dx < -3.5) for (const [order, helper] of helpers.entries()) if (helper.mode === "stay") helper.follow(helper.kind === "parrot" ? overCat : () => player.centre, 0.8 + order * 0.35);
      if (sat) {
        chosen = true;
        const which = companion as Companion;
        sim.say(which === "dog" ? "Wuff." : which === "parrot" ? "GOOD NIGHT, PUSS." : "...", "fond", spots.gateIn);
        helpers.forEach((helper, order) =>
          timers.after(order * 0.3, () =>
            helper.goTo(va.copy(spots.gateOut).add(new THREE.Vector3(order * 0.3, helper.kind === "parrot" ? 1.6 : 0, -order * 0.3)).clone(), true, () => helper.stay()),
          ),
        );
        timers.after(1.2, () => {
          sim.choose("pound", which);
          sim.tell(`held:${which}`, spots.gateIn);
        });
      }
    }
    if (!left && inZone(zones.out, va.copy(at).setY(player.ground + 0.1))) {
      left = true;
      sim.tell("pound:left", at);
    }
  };

  // ---- odds and ends -----------------------------------------------------------------------------
  const lostMouse = props.byTag("lostMouse")[0] ?? null;
  let lured = false;
  sim.listen({
    nudge: (prop) => {
      const index = bolts.indexOf(prop);
      if (index >= 0) laid[index] = sim.time;
    },
    swipe: () => {
      if (inZone(zones.panel, player.centre) || inZone(zones.panel, va.copy(player.centre).setY(player.ground + 0.1))) press();
    },
    pickUp: (prop) => {
      if (prop === lostMouse) sim.tell("lost:mouse", prop.position);
    },
    story: (beat) => {
      if (beat === "warden:netted") {
        // Back in the pen, and the bolt dropped behind it.
        sim.rescue("netted", { position: va.copy(spots.pen0).setY(0.02).clone(), yaw: Math.PI });
        shutPen(0);
        sim.tell("pound:netted", spots.pen0);
      } else if (beat === "warden:look" && !lured && !warden.seeing && warden.suspicion < 0.3) {
        lured = true;
        sim.tell("warden:lured", onBeat.position);
        timers.after(1, () => (lured = false));
      }
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      updateBolts(dt);
      updateWarden();
      updateDog(dt);
      updateParrot(dt);
      updateFeral(dt);
      updateOldHand(dt);
      updateGate(dt);
      updateDoors(dt);
    },
    prompt() {
      const at = player.centre;
      if (unlocked && !chosen && companion && inZone(zones.gateway, va.copy(at).setY(player.ground + 0.1)) && player.posture === "stand") return { action: "sit", text: "Hold the gate" };
      if (!pressed && inZone(zones.panel, va.copy(at).setY(player.ground + 0.1))) return { action: "swipe", text: "Press the red button" };
      for (const [index, bolt] of bolts.entries()) {
        if (opened[index] || index === 1) continue;
        if (Math.hypot(bolt.position.x - player.chest.x, bolt.position.z - player.chest.z) < 0.55 && player.ground < 0.2) return { action: "swipe", text: "Hold to work the bolt out, slowly" };
      }
      return null;
    },
  };
};
