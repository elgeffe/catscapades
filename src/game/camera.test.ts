import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCommand } from "../cat/controller";
import { FollowCamera } from "./camera";
import { Simulation } from "./simulation";

const STEP = 1 / 60;

interface Take {
  /** What the stick does: forwards is away from the lens, as in the game. */
  readonly stick?: (time: number) => { x: number; y: number };
  /** The player keeps a hand on the camera throughout. */
  readonly held?: boolean;
  readonly seconds: number;
}

interface Frame {
  readonly boom: number;
  readonly yaw: number;
  readonly fov: number;
  /** Where the cat is. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Puts the cat somewhere and follows it with the camera, exactly as the game does, for a while. */
async function film(at: [number, number, number], yawDegrees: number, take: Take): Promise<Frame[]> {
  const sim = await Simulation.create({ human: false });
  sim.teleport(new THREE.Vector3(...at), (yawDegrees * Math.PI) / 180);
  const lens = new THREE.PerspectiveCamera(48, 16 / 9, 0.04, 80);
  const camera = new FollowCamera(lens, sim.physics);
  const centre = sim.cat.centre(new THREE.Vector3());
  camera.snap(centre, sim.cat.locomotion.yaw);
  const command = createCommand();
  const frames: Frame[] = [];
  for (let time = 0; time < take.seconds; time += STEP) {
    if (take.held) camera.hands = 0;
    const stick = take.stick?.(time) ?? { x: 0, y: 0 };
    const yaw = camera.steer(stick.x, stick.y);
    command.moveX = Math.sin(yaw) * stick.y - Math.cos(yaw) * stick.x;
    command.moveZ = Math.cos(yaw) * stick.y + Math.sin(yaw) * stick.x;
    sim.step(STEP, command);
    sim.cat.centre(centre);
    const velocity = sim.cat.locomotion.velocity;
    camera.update(STEP, centre, sim.cat.heading, Math.hypot(velocity.x, velocity.z));
    frames.push({ boom: lens.position.distanceTo(centre), yaw: camera.yaw, fov: lens.fov, x: centre.x, y: centre.y, z: centre.z });
  }
  return frames;
}

/** How many times the camera changed its mind about which way to turn. */
function reversals(frames: readonly Frame[]): number {
  let count = 0;
  let last = 0;
  for (let index = 1; index < frames.length; index += 1) {
    const turn = (frames[index] as Frame).yaw - (frames[index - 1] as Frame).yaw;
    if (Math.abs(turn) < 1e-4) continue;
    const way = Math.sign(turn);
    if (last !== 0 && way !== last) count += 1;
    last = way;
  }
  return count;
}

const last = (frames: readonly Frame[]): Frame => frames[frames.length - 1] as Frame;

describe("the camera", () => {
  it("stays put at full stretch behind a cat in the open", async () => {
    const frames = await film([-1.4, 0, -0.6], 20, { seconds: 2 });
    expect(last(frames).boom).toBeGreaterThan(1.3);
    expect(Math.abs(last(frames).yaw - (frames[0] as Frame).yaw)).toBeLessThan(0.01);
    expect(last(frames).fov).toBeCloseTo(48, 1);
  });

  it("steps aside when the cat has its back to a wall", async () => {
    // On the worktop, looking out into the room: straight behind is tile.
    const frames = await film([-1.5, 0.92, 4.0], 180, { seconds: 3 });
    expect((frames[2] as Frame).boom).toBeLessThan(0.6);
    expect(last(frames).boom).toBeGreaterThan(1.0);
    expect(reversals(frames)).toBe(0);
  });

  it("finds a view of a cat on top of the fridge", async () => {
    const frames = await film([1.0, 1.8, 4.0], 180, { seconds: 3 });
    expect(last(frames).boom).toBeGreaterThan(0.8);
    expect(reversals(frames)).toBe(0);
  });

  it("leaves the view alone while the player is steering it", async () => {
    const frames = await film([-1.5, 0.92, 4.0], 180, { seconds: 2, held: true });
    expect(Math.abs(last(frames).yaw - (frames[0] as Frame).yaw)).toBeLessThan(1e-6);
    expect(last(frames).boom).toBeLessThan(0.6);
    // Squeezed, it opens the lens instead.
    expect(last(frames).fov).toBeGreaterThan(52);
  });

  it("does not turn a cat that is being walked along the worktop when it steps aside", async () => {
    // Facing the room with the stick held to the right: the cat should go along the worktop, whatever
    // the camera does meanwhile, and the picture should come to rest once the stick is let go.
    const frames = await film([-0.6, 0.92, 4.0], 180, {
      seconds: 5,
      stick: (time) => (time < 2 ? { x: 1, y: 0 } : { x: 0, y: 0 }),
    });
    const start = frames[0] as Frame;
    const end = last(frames);
    expect(Math.abs(end.x - start.x)).toBeGreaterThan(0.8);
    expect(Math.abs(end.z - 4.0)).toBeLessThan(0.2);
    expect(end.y).toBeGreaterThan(1);
    const tail = frames.slice(-60);
    expect(Math.abs(end.yaw - (tail[0] as Frame).yaw)).toBeLessThan(0.02);
    expect(end.boom).toBeGreaterThan(0.9);
  });
});
