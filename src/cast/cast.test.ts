import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Script } from "../game/script";
import { Simulation } from "../game/simulation";
import { Tasks } from "../game/tasks";
import { OtherCat, type OtherCatSpec } from "./other-cat";
import { Paths } from "./paths";
import { Stranger } from "./stranger";
import { Warden } from "./warden";

/**
 * The parts of the cast that the market does not put to use yet, tried out
 * on its cobbles with nobody else about: cats of each temper, and somebody
 * with a torch. (The strangers, the pigeons, the gull and the dog are played
 * with in `game/city.test.ts`.)
 */

const STEP = 1 / 60;
const DEGREES = Math.PI / 180;

async function emptyMarket(): Promise<{ sim: Simulation; beats: string[] }> {
  const sim = await Simulation.create({ human: false, level: "market", scene: false });
  sim.controller.autoRest = false;
  const beats: string[] = [];
  sim.listen({ story: (beat) => beats.push(beat) });
  return { sim, beats };
}

function play(sim: Simulation, at: readonly [number, number, number, number] | null, source: string): void {
  if (at) sim.teleport(new THREE.Vector3(at[0], at[1], at[2]), at[3] * DEGREES);
  const script = new Script(source);
  const centre = new THREE.Vector3();
  while (!script.finished) {
    sim.cat.centre(centre);
    sim.step(STEP, script.advance(STEP, { x: centre.x, z: centre.z, yaw: sim.cat.locomotion.yaw }));
  }
}

/** A cat sat in the middle of the street at the east end, looking west. */
function cat(sim: Simulation, spec: Partial<OtherCatSpec> & Pick<OtherCatSpec, "id" | "temper">): OtherCat {
  const other = new OtherCat(sim, { coat: "smoke", home: { position: new THREE.Vector3(6, 0.02, 0.4), yaw: -Math.PI / 2 }, rest: "sit", ...spec });
  sim.cast.cats.push(other);
  return other;
}

describe("another cat", () => {
  it("of an easy temper gives way to a cat that makes itself big, and remembers it", async () => {
    const { sim, beats } = await emptyMarket();
    const other = cat(sim, { id: "grey", temper: "easy", retreat: new THREE.Vector3(9, 0, -1.5) });
    play(sim, [2.6, 0, 0.4, 90], "idle:0.5,e+slow:1.2,idle:2");
    expect(other.standing).toBe(true);
    expect(sim.cast.standoff).toBe(other);
    play(sim, null, "puff:5");
    expect(beats).toContain("standoff:faced:grey");
    expect(other.outcome).toBe("faced");
    expect(sim.record.name).toBe(-1);
    // It takes itself off, and does not come back for more.
    play(sim, null, "idle:6");
    expect(other.state).toBe("sulk");
    expect(sim.cast.standoff).toBeNull();
  }, 30000);

  it("that is proud is only made surer of itself by a slow blink, until it has been given a reason", async () => {
    const { sim, beats } = await emptyMarket();
    const other = cat(sim, { id: "tom", temper: "proud" });
    play(sim, [2.6, 0, 0.4, 90], "idle:0.5,e+slow:1.2,idle:2");
    expect(other.standing).toBe(true);
    play(sim, null, "sit:1,blink:4");
    expect(other.warmth).toBe(0);
    expect(other.standing).toBe(true);
    // Something has been done for it.
    other.soften();
    expect(beats).toContain("standoff:friends:tom");
    expect(sim.record.friends).toContain("tom");
  }, 30000);

  it("that cannot be moved sees off a cat that stands its ground", async () => {
    const { sim, beats } = await emptyMarket();
    const other = cat(sim, { id: "black", temper: "unmovable" });
    play(sim, [2.6, 0, 0.4, 90], "idle:0.5,e+slow:1.2,idle:2");
    expect(other.standing).toBe(true);
    play(sim, null, "puff:8");
    expect(other.nerve).toBe(1);
    expect(beats).toContain("standoff:fled:black");
    expect(beats).not.toContain("standoff:faced:black");
  }, 30000);

  it("leaves alone a cat that turns round and goes", async () => {
    const { sim, beats } = await emptyMarket();
    const other = cat(sim, { id: "tom", temper: "proud" });
    play(sim, [2.6, 0, 0.4, 90], "idle:0.5,e+slow:1.2,idle:2");
    expect(other.standing).toBe(true);
    play(sim, null, "w+run:3");
    expect(beats).toContain("standoff:fled:tom");
    expect(other.wins).toBe(1);
  }, 30000);
});

describe("somebody with a torch", () => {
  async function night(): Promise<{ sim: Simulation; beats: string[]; warden: Warden; rescued: string[] }> {
    const { sim, beats } = await emptyMarket();
    // Stood in the middle of the street at the west end, shining it east.
    const post = { position: new THREE.Vector3(-3, 0, 0.4), yaw: Math.PI / 2 };
    const stranger = new Stranger(sim, { id: "warden", colours: { skin: 0xd9a385, hair: 0x333333, top: 0x2f4f6a, trousers: 0x2c2d31, slippers: 0x111111 }, post });
    sim.cast.strangers.push(stranger);
    const warden = new Warden(sim, stranger, new Paths(sim.physics, { post: post.position }, []));
    sim.cast.wardens.push(warden);
    const rescued: string[] = [];
    sim.listen({
      rescue: (why) => rescued.push(why),
      // What a place with a warden in it does about its warden's net.
      story: (beat) => {
        if (beat === "warden:netted") sim.rescue("netted", { position: new THREE.Vector3(8, 0.02, 0.4), yaw: 0 });
      },
    });
    return { sim, beats, warden, rescued };
  }

  it("does not see a cat that is out of the beam, or up on something", async () => {
    const { sim, warden } = await night();
    // Behind them.
    play(sim, [-6, 0, 0.4, 90], "idle:3");
    expect(warden.suspicion).toBe(0);
    // Off to one side of where the torch points.
    play(sim, [0, 0, 3.6, 90], "idle:3");
    expect(warden.suspicion).toBe(0);
    // In front of them, but up on the fire escape.
    expect(warden.lit(new THREE.Vector3(1, 1.9, 0.4))).toBe(false);
    expect(warden.lit(new THREE.Vector3(1, 0.2, 0.4))).toBe(true);
    expect(warden.state).toBe("beat");
  }, 30000);

  it("comes for a look at a glimpse, and nets a cat that sits and waits for them", async () => {
    const { sim, beats, warden, rescued } = await night();
    play(sim, [1, 0, 0.4, -90], "idle:1.2");
    expect(beats).toContain("warden:look");
    play(sim, null, "idle:8");
    expect(beats).toContain("warden:chase");
    expect(beats).toContain("warden:netted");
    // The worst that happens: it is somewhere else, and nothing is lost.
    expect(rescued).toEqual(["netted"]);
    expect(sim.cat.centre(new THREE.Vector3()).x).toBeGreaterThan(7);
    expect(warden.state).toBe("beat");
  }, 30000);

  it("loses a cat that gets out of the light in time, and can do nothing much without a net", async () => {
    const { sim, beats, warden, rescued } = await night();
    play(sim, [1, 0, 0.4, -90], "idle:1.2");
    expect(beats).toContain("warden:look");
    // Round the back of the cheese stall.
    play(sim, [3.6, 0, -3.9, 0], "idle:9");
    expect(beats).toContain("warden:lost");
    expect(beats).not.toContain("warden:netted");
    expect(warden.slipped).toBe(1);
    warden.hasNet = false;
    play(sim, [1, 0, 0.4, -90], "idle:12");
    expect(rescued).toEqual([]);
  }, 30000);
});

describe("the list, at a checkpoint", () => {
  it("keeps which steps are done, which way a line went, and the back of the page", async () => {
    const first = await Simulation.create({ human: false, level: "market" });
    const before = new Tasks(first);
    first.tell("awning:down:empty");
    first.tell("fish:away");
    first.tell("busker:sang");
    const state = JSON.parse(JSON.stringify(before.snapshot())) as ReturnType<Tasks["snapshot"]>;

    const second = await Simulation.create({ human: false, level: "market" });
    const after = new Tasks(second);
    after.restore(state);
    expect(after.get("bigFish").done).toBe(true);
    expect(after.get("bigFish").text).toBe("Stole the big fish");
    expect(after.get("bigFish").way).toBe("stolen");
    const awning = after.get("awning");
    expect(awning.near).toBe(true);
    expect(awning.steps.map((step) => step.done)).toEqual([false, true]);
    expect(after.finds.filter((find) => find.found).map((find) => find.id)).toEqual(["busker"]);
    // And goes on from there.
    second.tell("awning:down:on");
    expect(awning.done).toBe(true);
  });
});
