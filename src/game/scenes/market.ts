import * as THREE from "three";
import { Dog } from "../../cast/dog";
import { Flock } from "../../cast/flock";
import { Gull } from "../../cast/gull";
import { OtherCat } from "../../cast/other-cat";
import { Paths } from "../../cast/paths";
import { Stranger, type StrangerSpec } from "../../cast/stranger";
import type { HumanColours } from "../../human/human-model";
import { inZone, type Post, type Zone } from "../../world/level";
import { AWNING_DROP } from "../../world/market";
import type { Prop } from "../../world/props";
import type { Simulation } from "../simulation";
import { Habit, Timers, type Scene, type Stage } from "./scene";

/**
 * The market: who is in it, and what they do.
 *
 * Everybody here has one thing they are about and one or two things they do
 * about a cat. The fishmonger minds his fish, and looks away from it when
 * the pigeons go over, when his bucket goes over, and now and then of his
 * own accord. His best customer would rather a cat were given a fish than
 * took one. The woman with the flowers puts up with a great deal. Somebody
 * at the café thinks every cat is starving. None of them knows about the
 * list: that only watches (`lists-city.ts`), and is told what happened here
 * by `tell`.
 */

type Spots = Record<
  | "pigeons" | "pigeonsEast" | "roostFish" | "roostCheese" | "roostNorth" | "gull" | "bigFish" | "fishRound" | "fishFront" | "fishBack"
  | "fruitRound" | "fruitFront" | "flowersRound" | "flowersFront" | "hook" | "hookStand" | "table" | "dogAnchor" | "dogBed" | "tabby" | "backDoor" | "flowersView",
  THREE.Vector3
>;
type Zones = Record<"fishStall" | "fruitStall" | "flowerStall" | "overFish" | "alley" | "underAwning" | "frame", Zone>;

const COLOURS: Record<string, HumanColours> = {
  fishmonger: { skin: 0xc98f6f, hair: 0x8c8c8c, top: 0xe9eef2, trousers: 0x2f4f6a, slippers: 0x2c2d31 },
  customer: { skin: 0xe2b79d, hair: 0xd9d4cc, top: 0x8a5a83, trousers: 0x4a4a52, slippers: 0x6a4f3b },
  greengrocer: { skin: 0x9a6a4f, hair: 0x1f1a18, top: 0x4f7f5a, trousers: 0x5b4a3a, slippers: 0x33363b },
  florist: { skin: 0xd9a385, hair: 0xb5563f, top: 0xe9c13f, trousers: 0x4f6f7c, slippers: 0x7a4a4a },
  regular: { skin: 0xe6c1a8, hair: 0x5a4636, top: 0xb5483a, trousers: 0x3c4b63, slippers: 0x2c2d31 },
  tourist: { skin: 0xd6a98c, hair: 0xe3c66a, top: 0x3f9aa8, trousers: 0xc9b48a, slippers: 0xf3efe7 },
  busker: { skin: 0x7a5540, hair: 0x15110f, top: 0x2f3a36, trousers: 0x6a4f3b, slippers: 0x9c3d2e },
};

/** How near somebody a cat has to sit to be sitting at them, metres. */
const AT_THEIR_FEET = 1.5;
/** How long the fishmonger will come after his fish, seconds, how fast, and how near he has to get to have it back. */
const CHASE = 5;
const CHASE_PACE = 2.1;
const GRAB = 1.05;
/** How often he turns to his boxes of his own accord, seconds, and for how long. */
const TURNS_EVERY = 15;
const TURNED_FOR = 4.5;
/** How many good pulls at the rope it takes to get it off its hook. */
const PULLS = 3;

const up = new THREE.Vector3();
const va = new THREE.Vector3();

function tipped(prop: Prop): boolean {
  return !prop.held && !prop.broken && up.set(0, 1, 0).applyQuaternion(prop.object.quaternion).y < 0.5;
}

export const market: Stage = (sim: Simulation): Scene => {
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
  const fishmonger = person("fishmonger", { guard: zones.fishStall, sight: 7, shoo: ["Oi! Off!", "Not on the fish!", "I've told you once!"] });
  const customer = person("customer");
  const greengrocer = person("greengrocer", { guard: zones.fruitStall, sight: 6, shoo: ["Hey! Down!", "Mind my oranges!", "Shoo! Go on!"] });
  const florist = person("florist", { guard: zones.flowerStall, sight: 6 });
  const regular = person("regular");
  const tourist = person("tourist");
  const busker = person("busker");
  const keepers = [fishmonger, greengrocer, florist];

  // The ways round the ends of the stalls, for whoever has to come out from behind one.
  const fishPost = (posts.fishmonger as readonly Post[])[0] as Post;
  const flowerPost = (posts.florist as readonly Post[])[0] as Post;
  const fruitPosts = posts.greengrocer as readonly [Post, Post];
  const paths = new Paths(
    sim.physics,
    {
      fishPost: fishPost.position,
      fishRound: spots.fishRound,
      fishFront: spots.fishFront,
      fruitPost: fruitPosts[0].position,
      fruitRound: spots.fruitRound,
      fruitFront: spots.fruitFront,
      fruitCrates: fruitPosts[1].position,
      flowerPost: flowerPost.position,
      flowersRound: spots.flowersRound,
      flowersFront: spots.flowersFront,
    },
    [
      ["fishPost", "fishRound"],
      ["fishRound", "fishFront"],
      ["fruitPost", "fruitRound"],
      ["fruitRound", "fruitFront"],
      ["fruitFront", "fruitCrates"],
      ["flowerPost", "flowersRound"],
      ["flowersRound", "flowersFront"],
      ["fishFront", "fruitFront"],
      ["fruitFront", "flowersFront"],
    ],
  );
  fishmonger.paths = paths;
  greengrocer.paths = paths;
  florist.paths = paths;

  const flock = new Flock(sim, {
    id: "pigeons",
    count: 7,
    grounds: [{ centre: spots.pigeons, radius: 1.2 }, { centre: spots.pigeonsEast, radius: 1.0 }],
    roosts: [{ centre: spots.roostFish, along: "x" }, { centre: spots.roostCheese, along: "x" }, { centre: spots.roostNorth, along: "x" }],
  });
  cast.flocks.push(flock);
  cast.gulls.push(new Gull(sim, { id: "gull", perch: spots.gull, wants: (prop) => prop.kind === "bigFish" }));
  const terrier = new Dog(sim, { id: "terrier", anchor: spots.dogAnchor, rope: 1.25, bed: spots.dogBed, tint: 0xe9e2d2 });
  cast.dogs.push(terrier);
  const tabby = new OtherCat(sim, { id: "tabby", coat: "silver", build: {}, home: { position: spots.tabby, yaw: 0.4 }, rest: "lie", asleep: true, temper: "easy" });
  cast.cats.push(tabby);

  const fish = props.byTag("bigFish")[0] ?? null;
  const ice = props.byTag("ice")[0] ?? null;
  const titbit = props.byTag("titbit")[0] ?? null;
  const gift = props.byTag("gift")[0] ?? null;
  const buckets = props.byTag("flowers");
  const awning = level.movers?.awning ?? null;
  const rope = level.movers?.rope ?? null;
  const awningUp = awning ? awning.position.clone() : new THREE.Vector3();

  /** Somewhere on the ground just in front of the cat's nose: where a thing is put that is being given to it. */
  const atItsFeet = (out: THREE.Vector3, lift: number): THREE.Vector3 =>
    out.set(player.chest.x + Math.sin(player.yaw) * 0.34, player.ground + lift, player.chest.z + Math.cos(player.yaw) * 0.34);
  const near = (who: Stranger, reach: number): boolean => Math.hypot(player.centre.x - who.position.x, player.centre.z - who.position.z) < reach;

  // ---- the fish ---------------------------------------------------------------------------------
  // Carrying on from a tick, how the fish went is already settled, and the row remembers.
  let fishWent: "nowhere" | "stolen" | "given" = sim.record.choices.fish ?? "nowhere";
  for (const keeper of keepers) {
    if (fishWent === "stolen") keeper.wary = 1.4;
    else if (fishWent === "given") keeper.friendly = true;
  }
  let chase = 0;
  let replan = 0;
  let turns = TURNS_EVERY * 0.6;
  let iceDown = false;
  let fuss = 0;
  let greeted = false;

  const giveUp = (line: string | null): void => {
    chase = 0;
    if (line) fishmonger.say(line, "cross");
    fishmonger.release();
  };
  const afterIt = (): void => {
    if (chase > 0) return;
    chase = CHASE;
    replan = 0;
    fishmonger.say("Oi! That's my best fish!", "cross");
    sim.tell("fish:seen", fishmonger.position);
  };
  const fishTaken = (): void => {
    if (fishWent !== "nowhere") return;
    if (fishmonger.sees(player.centre)) afterIt();
    else sim.tell("fish:taken", player.centre);
  };
  const updateFish = (dt: number): void => {
    if (!fish) return;
    const carrying = sim.carried === fish;
    if (fishWent === "nowhere" && carrying) {
      if (inZone(zones.alley, player.centre)) {
        fishWent = "stolen";
        sim.choose("fish", "stolen");
        sim.tell("fish:away", player.centre);
        // Word goes down the row: from now on they keep an eye out.
        for (const keeper of keepers) keeper.wary = 1.4;
        giveUp(null);
        timers.after(2.5, () => fishmonger.say("Where's my— WHO has had my FISH?", "alarmed"));
        return;
      }
      if (chase <= 0 && fishmonger.seesCat) afterIt();
    }
    if (chase > 0) {
      chase -= dt;
      replan -= dt;
      if (!carrying) giveUp("And stay off!");
      else if (near(fishmonger, GRAB)) {
        const taken = sim.snatch();
        if (taken) props.place(taken, taken.home, taken.homeYaw);
        sim.startleCat(fishmonger.position.x, fishmonger.position.z);
        sim.tell("fish:lost", fishmonger.position);
        giveUp("I'll have that back.");
      } else if (chase <= 0) giveUp("Thieving moggy!");
      else if (replan <= 0) {
        replan = 0.4;
        fishmonger.walkTo(paths.route(fishmonger.position, va.copy(player.centre).setY(0)), null, CHASE_PACE);
      }
      return;
    }
    // Left to himself, he turns his back on it now and then to see to his boxes.
    if (fishWent === "nowhere" && !fishmonger.busy) {
      turns -= dt;
      if (turns <= 0) {
        turns = TURNS_EVERY;
        fishmonger.lookAt(spots.fishBack, TURNED_FOR);
        fishmonger.gesture("work", TURNED_FOR, spots.fishBack);
      }
    }
    // His bucket of ice, on its side.
    if (ice && !iceDown && tipped(ice)) {
      iceDown = true;
      fishmonger.say("Oh, for crying out loud.", "cross");
      fishmonger.distracted = 9;
      fishmonger.walkTo(paths.route(fishmonger.position, spots.fishFront), () => {
        fishmonger.gesture("place", 1.2, ice.home);
        props.place(ice, ice.home, ice.homeYaw);
        fishmonger.distracted = Math.max(fishmonger.distracted, 2);
        fishmonger.release();
        timers.after(6, () => (iceDown = false));
      });
    }
    // His best customer, and a cat sat at her feet looking up.
    const begging = player.posture !== "stand" && near(customer, AT_THEIR_FEET) && !player.carrying;
    fuss = begging ? fuss + dt : 0;
    if (!begging) greeted = false;
    if (fuss > 0.9 && !greeted) {
      greeted = true;
      customer.lookAt(player.head, 3, false);
      customer.say("Well, hello. Aren't you a fine big fellow.", "fond");
    }
    if (fuss > 3.2 && fishWent === "nowhere" && !fish.held && fish.position.distanceTo(fish.home) < 0.3) {
      fishWent = "given";
      customer.say("Give him the big one, Stan. Put it on mine.", "fond");
      customer.gesture("point", 1.6, fish.home);
      for (const keeper of keepers) keeper.friendly = true;
      timers.after(1.5, () => {
        fishmonger.say("It's your money, Mrs P.", "calm");
        fishmonger.gesture("place", 1.4, fish.home);
        props.place(fish, atItsFeet(va, 0.05), player.yaw + Math.PI / 2);
        sim.choose("fish", "given");
        sim.tell("fish:given", player.centre);
      });
    }
  };

  // ---- the café ---------------------------------------------------------------------------------
  let fed = false;
  let pleading = 0;
  let pulls = 0;
  let awningDown = false;
  const feed = (line: string): void => {
    if (fed) return;
    fed = true;
    regular.say(line, "fond");
    sim.tell("fed:regular", regular.position);
  };
  const dropAwning = (): void => {
    if (!awning || !rope || awningDown) return;
    awningDown = true;
    pulls = 0;
    awning.place(va.copy(awningUp).setY(awningUp.y - AWNING_DROP));
    rope.show(false);
    const under = regular.seated;
    sim.noise(spots.hook, 0.5, "thud");
    sim.tell(under ? "awning:down:on" : "awning:down:empty", spots.hook);
    if (under) {
      regular.say("WHAT the—! Who did that?", "alarmed");
      regular.gesture("flail", 1.6);
    }
    // Somebody has to wind it up again, and it is always the same somebody.
    timers.after(under ? 2.4 : 5, () => {
      if (!under) regular.say("Not again. That hook wants looking at.", "calm");
      regular.walkTo(spots.hookStand, () => {
        regular.lookAt(spots.hook, 2.4, false);
        regular.gesture("work", 2.4, spots.hook);
        timers.after(2.4, () => {
          awning.place(awningUp);
          rope.show(true);
          awningDown = false;
          regular.release();
        });
      });
    });
  };
  const updateCafe = (dt: number): void => {
    // Sat by somebody who is having their breakfast, saying so or not.
    const hopeful = regular.seated && player.posture !== "stand" && near(regular, AT_THEIR_FEET + 0.2);
    // Saying so gets there sooner.
    pleading = hopeful ? pleading + dt + (player.meowed ? 1.5 : 0) : 0;
    if (!fed && titbit && pleading > 3.5 && !titbit.held) {
      regular.gesture("place", 1.3, atItsFeet(va, 0.05));
      props.place(titbit, atItsFeet(va, 0.06), 0.4);
      feed("Oh, you poor thin thing. Here. Don't tell anybody.");
    }
  };

  // ---- the flowers ------------------------------------------------------------------------------
  const righting = new Set<Prop>();
  const lines = ["Oh! Careful, puss.", "Again? You did that on purpose.", "All right. All RIGHT. Here, have one, and leave the rest be."];
  const patience = new Habit(
    [
      () => florist.say(lines[0] as string, "calm"),
      () => florist.say(lines[1] as string, "cross"),
      () => {
        florist.say(lines[2] as string, "fond");
        florist.friendly = true;
        timers.after(2.2, () => {
          if (!gift || gift.held) return;
          props.place(gift, atItsFeet(va, 0.04), player.yaw);
          sim.tell("florist:gave", florist.position);
        });
      },
      () => florist.say("Hm.", "calm"),
    ],
    1.5,
  );
  const updateFlowers = (dt: number): void => {
    patience.update(dt);
    if (florist.busy) return;
    const down = buckets.find((bucket) => tipped(bucket) && !righting.has(bucket) && bucket.velocity.lengthSq() < 0.6);
    if (!down || !patience.provoke()) return;
    righting.add(down);
    const way = paths.route(florist.position, spots.flowersFront);
    way.push(new THREE.Vector3(down.home.x, 0, down.home.z + 0.45));
    florist.walkTo(way, () => {
      florist.gesture("place", 1.2, down.home);
      props.place(down, down.home, down.homeYaw);
      righting.delete(down);
      florist.release();
    });
  };

  // ---- everybody else ---------------------------------------------------------------------------
  let snap = 5;
  let framed = false;
  let sung = 0;
  let washed = 0;
  let terrierDone = false;
  let led = false;
  let shown = false;
  const updateOthers = (dt: number): void => {
    // The tourist takes the same photograph of the flowers every few seconds until something better turns up in it.
    snap -= dt;
    if (snap <= 0 && !tourist.busy) {
      snap = 8;
      tourist.lookAt(spots.flowersView, 3, false);
      tourist.gesture("read", 2.8, spots.flowersView);
      timers.after(2, () => {
        const dx = player.centre.x - tourist.position.x;
        const dz = player.centre.z - tourist.position.z;
        const ahead = Math.abs(Math.atan2(dx, dz) - tourist.yaw);
        const inShot = inZone(zones.frame, player.centre) || (Math.hypot(dx, dz) < 3 && Math.min(ahead, Math.PI * 2 - ahead) < 0.5);
        if (!inShot || !tourist.sees(player.centre)) return;
        sim.tell("photo", tourist.position);
        if (framed) return;
        framed = true;
        tourist.say("Oh! A cat has walked into it. ...That is the best one yet.", "fond");
      });
    }
    // The man with the squeezebox will play along with anybody.
    if (player.meowed && near(busker, 3)) {
      sung += 1;
      if (sung === 1) busker.say("Ha! Everybody's a critic.", "calm");
      else if (sung === 3) {
        busker.say("No, no, you've got it! From the top!", "fond");
        busker.gesture("up", 1.4);
        sim.tell("busker:sang", busker.position);
      }
    }
    // A hand's breadth outside the end of the rope, sat down, with the dog going mad.
    const clear = terrier.clearance;
    washed = !terrierDone && terrier.state === "rush" && clear > 0.2 && player.posture !== "stand" ? washed + dt : 0;
    if (washed > 2.5) {
      terrierDone = true;
      sim.tell("terrier:washed", terrier.position);
    }
    // The old cat, once it has decided this one is all right, shows it something.
    if (led && !shown && tabby.state === "friend" && player.centre.distanceTo(spots.backDoor) < 2.2) {
      shown = true;
      sim.tell("tabby:backdoor", spots.backDoor);
    }
  };

  sim.listen({
    pickUp: (prop) => {
      if (prop === fish) fishTaken();
      // Helped itself: they decide that is what they meant all along.
      else if (prop === titbit && !fed) timers.after(0.8, () => feed("Cheeky! ...Oh, go on. You look half starved."));
    },
    scratch: (where) => {
      if (awningDown || Math.hypot(where.x - spots.hook.x, where.z - spots.hook.z) > 0.6) return;
      pulls += 1;
      if (pulls >= PULLS) dropAwning();
    },
    story: (beat) => {
      if (beat === "flock:up:pigeons" && flock.wentOver(zones.overFish)) {
        fishmonger.lookAt(spots.roostFish, 7);
        fishmonger.gesture("shoo", 2.2, spots.roostFish);
        fishmonger.say("Get off my awning, you lot!", "cross");
      } else if (beat === "standoff:friends:tabby" && !led) {
        led = true;
        timers.after(1.6, () => tabby.lead(level.routes?.backDoor ?? []));
      }
    },
  });

  return {
    update(dt) {
      timers.update(dt);
      updateFish(dt);
      updateCafe(dt);
      updateFlowers(dt);
      updateOthers(dt);
    },
  };
};
