import * as THREE from "three";
import { DEFAULT_BUILD, MAX_CHONK, type CatBuild } from "../cat/anatomy";
import { CatModel } from "../cat/cat-model";
import { createCommand, type CatCommand } from "../cat/controller";
import { CatGrower, threadWorker } from "../cat/grower";
import { clamp, damp } from "../core/math";
import { installCreatureShader } from "../creature/fur";
import { HumanModel, type Fineness } from "../human/human-model";
import type { DayStats, Prompt } from "../ui/hud";
import { breeze, treaders } from "../world/breeze";
import { growth } from "../world/greenery";
import { propName } from "../world/names";
import type { Prop } from "../world/props";
import { FollowCamera } from "./camera";
import { DotView } from "./dot-view";
import { Bird } from "./bird";
import { BirdView } from "./bird-view";
import { GuideView } from "./guide-view";
import { CastView } from "./cast-view";
import type { CastModels } from "../cast/world";
import type { StoryRecord } from "./record";
import { FlyView } from "./fly-view";
import { Graphics, type Quality } from "./graphics";
import type { InputState } from "./input";
import type { LevelId } from "../world/levels";
import { Simulation } from "./simulation";
import { STORY } from "./story";
import type { Checkpoint } from "./saves";
import { Tasks } from "./tasks";

/**
 * The game as the player sees it: the simulation, plus a renderer, a camera
 * and everything that exists only to be looked at.
 */

export interface GameOptions {
  readonly quality: Quality;
  readonly coat: string;
  readonly chonk: number;
  /** Which place to play in. */
  readonly level: LevelId;
  /** What the story remembers of how it has gone so far. */
  readonly record?: StoryRecord;
  /** Fur shell count; leave out to follow the quality setting. */
  readonly shells?: number;
  /** Called between the slow parts of loading, so that a loading screen can say what is going on. */
  readonly onProgress?: (label: string) => Promise<void> | void;
}

const SHELLS: Record<Quality, number> = { low: 8, medium: 16, high: 24 };
/** How finely the cat's skin is sampled at each picture quality, metres. */
const CELL: Record<Quality, number> = { low: 0.0036, medium: 0.003, high: 0.003 };
/** Other cats are seen from further off, and there may be several: they are made more coarsely. */
const OTHER_CAT_SHELLS: Record<Quality, number> = { low: 5, medium: 8, high: 12 };
const OTHER_CAT_CELL = 0.0055;
/** Strangers are met from a cat's height and a few steps off, and there can be seven of them at once. */
const STRANGER: Record<Quality, Fineness> = {
  low: { body: 0.0175, head: 0.0075, cell: 0.0056 },
  medium: { body: 0.0145, head: 0.0062, cell: 0.0046 },
  high: { body: 0.0125, head: 0.0052, cell: 0.004 },
};
/** The longest step the simulation is asked to take in one go. */
const MAX_STEP = 1 / 50;
/** How long what was being stalked has to have been gone before the player is told it got away, seconds. */
const LOST_AFTER = 0.4;

const centre = new THREE.Vector3();
const projected = new THREE.Vector3();
/** How much of the fur of the animals that are not cats is drawn, and of the grass and the leaves. */
const FUR: Record<Quality, number> = { low: 0.4, medium: 0.7, high: 1 };
const GROWTH: Record<Quality, number> = { low: 0.35, medium: 0.7, high: 1 };

/** Everybody else: people are grown one shape at a time and kept (human-model.ts), and other cats are the cat again, more coarsely. */
function castModels(quality: Quality): CastModels {
  return {
    human: (colours) => new HumanModel(colours, STRANGER[quality]),
    cat: (coat, build) => new CatModel({ build: { ...DEFAULT_BUILD, ...build }, coat, shells: OTHER_CAT_SHELLS[quality], cell: OTHER_CAT_CELL }),
  };
}

export class Game {
  static async create(canvas: HTMLCanvasElement, options: GameOptions): Promise<Game> {
    growth.value = GROWTH[options.quality];
    await options.onProgress?.("Growing a cat");
    const model = new CatModel({
      build: { ...DEFAULT_BUILD, chonk: options.chonk },
      coat: options.coat,
      shells: options.shells ?? SHELLS[options.quality],
      cell: CELL[options.quality],
    });
    const loading = STORY[options.level].loading;
    await options.onProgress?.(loading[0]);
    const humanModel = new HumanModel();
    await options.onProgress?.(loading[1]);
    const simulation = await Simulation.create({ visual: true, model, humanModel, level: options.level, models: castModels(options.quality), record: options.record });
    await options.onProgress?.(loading[2]);
    return new Game({ graphics: new Graphics(canvas, options.quality), model, humanModel, grower: null, build: null }, simulation, options.shells);
  }

  /**
   * Leaves this place for another, without loading the page again. The
   * renderer, the cat (coat, build, and whatever it is part-way through
   * growing into) and the person's body all go along; everything else of
   * this place is let go of. This game is no use afterwards: carry on with
   * the one this returns.
   */
  async goTo(options: { readonly level: LevelId; readonly record: StoryRecord; readonly onProgress?: (label: string) => Promise<void> | void }): Promise<Game> {
    growth.value = GROWTH[this.graphics.quality];
    const loading = STORY[options.level].loading;
    await options.onProgress?.(loading[0]);
    this.graphics.clearPlace([this.model.group, this.humanModel.group]);
    this.simulation.physics.dispose();
    await options.onProgress?.(loading[1]);
    const simulation = await Simulation.create({
      visual: true,
      model: this.model,
      humanModel: this.humanModel,
      level: options.level,
      models: castModels(this.graphics.quality),
      record: options.record,
    });
    await options.onProgress?.(loading[2]);
    return new Game({ graphics: this.graphics, model: this.model, humanModel: this.humanModel, grower: this.grower, build: this.build }, simulation, this.shells);
  }

  readonly graphics: Graphics;
  readonly camera: FollowCamera;
  readonly command: CatCommand = createCommand();
  /** Seconds of play. */
  time = 0;
  readonly tasks: Tasks;
  /** What the day has cost the household so far. */
  readonly stats = { knocked: 0, broken: 0, shooed: 0, meows: 0 };
  private readonly aimMarker: THREE.Group;
  private readonly guideView = new GuideView();
  private aimShown = 0;
  /** 0..1 as the marker closes in on something to pounce on. */
  private aimTight = 0;
  private readonly lampLights: { prop: Prop; light: THREE.PointLight; bulb: THREE.Object3D; level: number }[] = [];

  private readonly kibble: THREE.Mesh;
  private readonly flyView: FlyView | null;
  private readonly birdView: BirdView | null;
  /** True once the cat has got its mouth to the fly it caught. */
  private flyEaten = false;
  private readonly dotView = new DotView();
  private readonly castView: CastView;
  /** Where whoever spoke last is, if it was not the cat's own person. */
  private readonly speaker = new THREE.Vector3();
  private strangerSpoke = false;
  private readonly grower: CatGrower;
  /** The cat as it has been asked for, which it may not have finished growing into yet. */
  private build: CatBuild;
  /** The ground under the middle of the cat the last time it was on its feet and nobody had hold of it, and which way it faced. */
  private readonly safe = { at: new THREE.Vector3(), yaw: 0 };

  readonly model: CatModel;
  readonly humanModel: HumanModel;

  private constructor(
    /** What goes from one place to the next; the grower and the build are null for the first place. */
    shared: { readonly graphics: Graphics; readonly model: CatModel; readonly humanModel: HumanModel; readonly grower: CatGrower | null; readonly build: CatBuild | null },
    readonly simulation: Simulation,
    /** A fur shell count asked for outright, whatever the picture quality. */
    private readonly shells?: number,
  ) {
    const model = shared.model;
    const humanModel = shared.humanModel;
    this.model = model;
    this.humanModel = humanModel;
    this.build = shared.build ?? model.anatomy.build;
    // A cat that is to change shape is grown on another thread, where there are threads to be had.
    this.grower =
      shared.grower ??
      new CatGrower(model, typeof Worker === "undefined" ? null : () => threadWorker(new Worker(new URL("../cat/hide.worker.ts", import.meta.url), { type: "module" })));
    this.grower.onGrown = () => simulation.cat.regrown();
    const graphics = shared.graphics;
    this.graphics = graphics;
    const scene = graphics.scene;
    scene.add(simulation.level.group, simulation.props.group, model.group);
    if (simulation.human) scene.add(humanModel.group);
    graphics.setPlace(simulation.level);
    graphics.addLamps(simulation.level.lamps.filter((lamp) => !lamp.tag || !simulation.unlit.has(lamp.tag)));

    // Fur, eyes and whiskers take no part in ambient occlusion; the cat does, as one solid shape the size
    // of its coat. (The size of its skin will not do: the floor round the skin is in the cat's shade, and
    // the fur drawn over that floor would be darkened with it, a dark line all round the cat.)
    model.group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh && object !== model.skinMesh) object.userData.noAO = true;
    });
    const normals = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending });
    installCreatureShader(normals, model.fur.uniforms, "coat");
    graphics.special.push({ mesh: model.skinMesh, material: normals });

    for (const prop of simulation.props.all) {
      const bulb = prop.object.getObjectByName("bulb");
      if (!bulb) continue;
      const light = new THREE.PointLight(0xffd6a0, 1.1, 3.2, 1.8);
      scene.add(light);
      this.lampLights.push({ prop, light, bulb, level: 1 });
    }

    // Dinner, when there is any.
    this.kibble = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.95, flatShading: true }),
    );
    if (simulation.level.bowl) this.kibble.position.copy(simulation.level.bowl).y -= 0.03;
    this.kibble.visible = false;
    scene.add(this.kibble);

    this.flyView = simulation.fly?.kind === "fly" ? new FlyView() : null;
    if (this.flyView) scene.add(this.flyView.group, this.flyView.haze);
    this.birdView = simulation.fly instanceof Bird ? new BirdView() : null;
    if (this.birdView) scene.add(this.birdView.group);
    scene.add(this.dotView.group);
    this.castView = new CastView(simulation.cast);
    scene.add(this.castView.group);
    for (const other of simulation.cast.cats) {
      const fur = other.model;
      if (!fur) continue;
      fur.group.traverse((object) => {
        if ((object as THREE.Mesh).isMesh && object !== fur.skinMesh) object.userData.noAO = true;
      });
      const flat = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending });
      installCreatureShader(flat, fur.fur.uniforms, "coat");
      graphics.special.push({ mesh: fur.skinMesh, material: flat });
    }

    scene.add(this.guideView.group);
    this.aimMarker = createAimMarker();
    this.aimMarker.visible = false;
    scene.add(this.aimMarker);

    this.tasks = new Tasks(simulation);
    this.safe.at.copy(simulation.level.catStart.position);
    this.safe.yaw = simulation.level.catStart.yaw;
    const stats = this.stats;
    simulation.listen({
      fall: () => (stats.knocked += 1),
      shatter: () => {
        stats.knocked += 1;
        stats.broken += 1;
      },
      meow: () => (stats.meows += 1),
      says: (_text, _mood, where) => {
        this.strangerSpoke = where !== undefined;
        if (where) this.speaker.copy(where);
      },
      story: (beat) => {
        // Seen off by a stranger is seen off.
        if (beat.startsWith("shoo:")) stats.shooed += 1;
      },
      moment: (moment) => {
        // Carried off is seen off as well.
        if (moment === "shoo" || moment === "lift") stats.shooed += 1;
      },
    });

    this.camera = new FollowCamera(graphics.camera, simulation.physics);
    simulation.cat.centre(centre);
    this.camera.snap(centre, simulation.cat.locomotion.yaw);
    this.present(0);
    graphics.placeSet();
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.graphics.resize(width, height, pixelRatio);
  }

  /** Gives the cat another coat, there and then. */
  setCoat(coat: string): void {
    this.model.setCoat(coat);
  }

  /**
   * Makes the cat rounder or leaner, 0..`MAX_CHONK`. It is a moment before it shows,
   * and a second or two before the new cat is as finely made as the old; the
   * game goes on in the meantime. It makes no difference to what the cat can
   * do.
   */
  setChonk(chonk: number): void {
    this.build = { ...this.build, chonk: clamp(chonk, 0, MAX_CHONK) };
    this.grower.want(this.build, CELL[this.graphics.quality]);
  }

  /** Changes how much trouble is taken over the picture. */
  setQuality(quality: Quality): void {
    this.graphics.setQuality(quality);
    growth.value = GROWTH[quality];
    this.model.setShellCount(this.shells ?? SHELLS[quality]);
    this.grower.want(this.build, CELL[quality]);
  }

  /** True while the cat is still growing into what was last asked of it. */
  get growing(): boolean {
    return this.grower.busy;
  }

  /** One frame of play: the player's input for `dt` seconds. */
  update(dt: number, input: InputState): void {
    this.camera.look(input.lookX, input.lookY, input.zoom);
    // The stick is relative to the camera: forwards is away from the lens.
    const yaw = this.camera.steer(input.moveX, input.moveY);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const command = this.command;
    command.moveX = fx * input.moveY - fz * input.moveX;
    command.moveZ = fz * input.moveY + fx * input.moveX;
    command.sprint = input.sprint;
    command.sneak = input.sneak;
    command.jump = input.jump;
    command.scratch = input.scratch;
    command.puff = input.puff;
    command.blink = input.blink;
    command.swipe = input.swipe;
    command.paw = input.paw;
    command.grab = input.grab;
    command.meow = input.meow;
    command.sit = input.sit;
    this.advance(dt, command);
  }

  /** Advances the world by `dt` with the cat doing as `command` says, then brings the picture up to date. */
  advance(dt: number, command: CatCommand): void {
    const steps = clamp(Math.ceil(dt / MAX_STEP - 1e-6), 1, 5);
    const step = Math.min(dt / steps, 1 / 24);
    for (let index = 0; index < steps; index += 1) {
      this.simulation.step(step, command);
      this.noteSafePlace();
      this.tasks.update(step);
      // Buttons that fire once must not fire again in the same frame.
      if (index === 0 && steps > 1) {
        command.swipe = false;
        command.grab = false;
        command.meow = false;
        command.sit = false;
      }
    }
    this.time += dt;
    breeze.value += dt;
    this.present(dt);
  }

  /** Moves the camera, the lights and the markers to match the simulation. */
  present(dt: number): void {
    const simulation = this.simulation;
    const cat = simulation.cat;
    const controller = simulation.controller;
    cat.centre(centre);
    const velocity = cat.locomotion.velocity;
    // The chain in the finale takes the camera away from the cat, and gives it back.
    const watching = simulation.watching;
    if (watching) this.camera.update(dt, watching, this.camera.yaw, 0);
    else this.camera.update(dt, centre, cat.heading, Math.hypot(velocity.x, velocity.z));
    this.guideView.update(simulation.guides);
    this.tread();

    // Where the cat will land.
    const aiming = controller.aiming && controller.aimValid;
    this.aimShown = damp(this.aimShown, aiming ? 1 : 0, aiming ? 18 : 30, dt);
    const marker = this.aimMarker;
    marker.visible = this.aimShown > 0.02;
    if (aiming) {
      // A pounce is marked where the paws come down, on the thing itself; a leap where the cat ends up.
      const quarry = controller.quarry;
      if (quarry) marker.position.set(quarry.x, controller.aim.point.y, quarry.z);
      else marker.position.copy(controller.aim.point);
      marker.position.y += 0.006;
      this.aimTight = damp(this.aimTight, quarry ? 1 : 0, 14, dt);
    }
    if (marker.visible) {
      const pulse = 1 + Math.sin(this.time * 9) * 0.05 + controller.power * 0.25;
      marker.scale.setScalar(this.aimShown * pulse * (1 - 0.35 * this.aimTight));
      marker.rotation.y = this.time * (0.9 + 2.2 * this.aimTight);
    }

    const fly = simulation.fly;
    if (fly && this.flyView) {
      // Under the paws until the head comes down for it, and then it is gone.
      if (fly.state !== "caught") this.flyEaten = false;
      else if (controller.eating > 0 && controller.eating < 0.6) this.flyEaten = true;
      this.flyView.update(fly, this.flyEaten, dt, this.graphics.camera.quaternion);
    }
    if (fly instanceof Bird) this.birdView?.update(fly, dt);
    this.dotView.update(simulation.dot, dt);
    this.castView.update(dt, FUR[this.graphics.quality], this.graphics.camera.position);

    const kibble = simulation.kibble;
    this.kibble.visible = kibble > 0.02;
    this.kibble.scale.set(1, 0.12 + kibble * 0.36, 1);

    // Lamps: a knocked-over lamp gutters, a broken one is dark.
    for (const lamp of this.lampLights) {
      const prop = lamp.prop;
      const alive = !prop.broken;
      if (alive) lamp.bulb.getWorldPosition(lamp.light.position);
      const shaken = alive && prop.velocity.lengthSq() > 0.6 ? 0.35 + 0.65 * Math.abs(Math.sin(this.time * 47)) : 1;
      lamp.level = alive ? damp(lamp.level, shaken, 25, dt) : 0;
      lamp.light.intensity = 1.1 * lamp.level;
    }
  }

  /** Lays the grass over where the cat is, and where the person's feet are. */
  private tread(): void {
    const { cat, human } = this.simulation;
    const [front, rear, left, right] = treaders.value as [THREE.Vector4, THREE.Vector4, THREE.Vector4, THREE.Vector4];
    const { frontPoint, rearPoint } = cat.locomotion;
    front.set(frontPoint.x, frontPoint.z, frontPoint.y, 0.17);
    rear.set(rearPoint.x, rearPoint.z, rearPoint.y, 0.17);
    left.w = 0;
    right.w = 0;
    if (!human) return;
    for (const [side, foot] of [[1, left], [-1, right]] as const) {
      const x = human.position.x + Math.cos(human.body.yaw) * 0.1 * side;
      const z = human.position.z - Math.sin(human.body.yaw) * 0.1 * side;
      foot.set(x, z, human.position.y, 0.2);
    }
  }

  render(): void {
    this.graphics.render();
  }

  /**
   * Somewhere to put the cat back to: on its own four feet, on something
   * level, and not in the air, in anybody's hands or hanging off anything.
   */
  private noteSafePlace(): void {
    const controller = this.simulation.controller;
    if (controller.held || controller.jump.active || controller.hang.active || controller.spooked > 0) return;
    const locomotion = this.simulation.cat.locomotion;
    const front = locomotion.frontPoint;
    const rear = locomotion.rearPoint;
    if (Math.abs(front.y - rear.y) > 0.04) return;
    this.safe.at.addVectors(front, rear).multiplyScalar(0.5);
    this.safe.yaw = locomotion.yaw;
  }

  /** How things stand, to be carried on from later. */
  checkpoint(): Checkpoint {
    const simulation = this.simulation;
    const carried = simulation.carried;
    const index = carried ? simulation.props.all.indexOf(carried) : -1;
    const round = (value: number): number => Math.round(value * 1000) / 1000;
    return {
      list: this.tasks.snapshot(),
      at: [round(this.safe.at.x), round(this.safe.at.y), round(this.safe.at.z)],
      yaw: round(this.safe.yaw),
      carrying: index >= 0 ? index : null,
      seconds: Math.round(this.time),
      stats: { ...this.stats },
    };
  }

  /** Carries on from a checkpoint, in a place that has only just been built. */
  resume(checkpoint: Checkpoint): void {
    const simulation = this.simulation;
    this.tasks.restore(checkpoint.list);
    const at = new THREE.Vector3(...checkpoint.at);
    simulation.teleport(at, checkpoint.yaw);
    this.safe.at.copy(at);
    this.safe.yaw = checkpoint.yaw;
    const prop = checkpoint.carrying === null ? undefined : simulation.props.all[checkpoint.carrying];
    if (prop) simulation.giveToCat(prop);
    this.time = checkpoint.seconds;
    Object.assign(this.stats, checkpoint.stats);
    simulation.cat.centre(centre);
    this.camera.snap(centre, checkpoint.yaw);
    this.present(0);
  }

  /** The day's figures, for the end card. */
  get day(): DayStats {
    return { seconds: this.time, ...this.stats, found: this.tasks.found };
  }

  /** What the buttons would do at this moment. */
  prompts(out: Prompt[]): Prompt[] {
    out.length = 0;
    const simulation = this.simulation;
    const controller = simulation.controller;
    if (controller.held) {
      // In somebody's hands there are two things to be done about it.
      out.push({ action: "jump", text: "Hold to wriggle free" }, { action: "grab", text: "Bite the hand" });
      return out;
    }
    if (controller.jump.active || controller.spooked > 0 || controller.shifting > 0 || controller.nipping || controller.hang.active) return out;
    if (controller.aiming) {
      // Prey that has hopped a little way off is as often as not sat still again before the words could be read.
      const text = controller.quarryLost
        ? controller.quarryLostFor > LOST_AFTER ? "It got away" : "Let go to pounce"
        : !controller.aimValid ? "Nowhere to land" : controller.quarry ? "Let go to pounce" : "Let go to leap";
      out.push({ action: "jump", text });
      return out;
    }
    if (controller.eating > 0 || controller.pinning > 0) return out;
    // Squared up to another cat, there are two things to be done about it, and neither is on any other button.
    const other = simulation.cast.standoff;
    if (other) {
      out.push({ action: "puff", text: "Hold to make yourself big" }, { action: controller.posture === "stand" ? "sit" : "blink", text: controller.posture === "stand" ? "Sit down..." : "Hold to shut your eyes, slowly" });
      return out;
    }
    const scenePrompt = simulation.scene?.prompt?.();
    if (scenePrompt) out.push(scenePrompt);
    if (controller.nudging) {
      // One thing at a time, and this one takes as long as it takes.
      out.push({ action: "swipe", text: "Keep holding to push" });
      return out;
    }
    if (simulation.carried) out.push({ action: "grab", text: `Drop the ${propName(simulation.carried.kind)}` });
    else if (controller.handy) out.push({ action: "grab", text: "Bite the hand" });
    else if (simulation.canEat) out.push({ action: "grab", text: "Eat" });
    else if (simulation.pickable) out.push({ action: "grab", text: `Pick up the ${propName(simulation.pickable.kind)}` });
    if (simulation.flyNear) out.push({ action: "swipe", text: "Swat the fly" });
    else if (simulation.focus) out.push({ action: "swipe", text: `Swat the ${propName(simulation.focus.kind)}` });
    if (simulation.pushable) out.push({ action: "swipe", text: "Hold to push it slowly" });
    const quarry = simulation.pounceTarget();
    if (quarry) out.push({ action: "jump", text: `Hold to pounce on the ${quarry === "fly" ? simulation.fly?.kind ?? "fly" : quarry === "dot" ? "red dot" : propName(quarry.kind)}` });
    else if (simulation.lapAhead) out.push({ action: "jump", text: "Jump up on their lap" });
    // Where the list is there to teach, what to press for the next thing on it, unless that button has just been spoken for.
    const hints = this.tasks.current?.hints.filter((hint) => !out.some((prompt) => prompt.action === hint.action));
    if (hints) out.unshift(...hints);
    return out;
  }

  /**
   * Where on the screen something in the world is, in pixels from the top
   * left of a `width` by `height` picture. `ahead` is false if it is behind
   * the camera.
   */
  project(point: THREE.Vector3, width: number, height: number, out: { x: number; y: number; ahead: boolean }): void {
    const camera = this.graphics.camera;
    projected.copy(point).applyMatrix4(camera.matrixWorldInverse);
    out.ahead = projected.z < -0.05;
    projected.applyMatrix4(camera.projectionMatrix);
    out.x = (projected.x * 0.5 + 0.5) * width;
    out.y = (-projected.y * 0.5 + 0.5) * height;
  }

  /** Just above the human's head, where a speech bubble goes. Returns false if there is nobody in. */
  speechPoint(out: THREE.Vector3): boolean {
    if (this.strangerSpoke) {
      out.copy(this.speaker);
      return true;
    }
    const human = this.simulation.human;
    if (!human) return false;
    human.body.crown(out);
    out.y += 0.14;
    return true;
  }

  /** Puts the camera in front of the cat, looking back at it: for the title screen. */
  faceCat(): void {
    const cat = this.simulation.cat;
    cat.centre(centre);
    this.camera.pitch = 0.17;
    this.camera.distance = 1.2;
    this.camera.snap(centre, cat.locomotion.yaw + 2.5);
    this.camera.hands = 0;
  }

  /** Swings the camera slowly round the cat: for the title screen. */
  drift(dt: number): void {
    this.camera.yaw += dt * 0.07;
    this.camera.hands = 0;
  }

  /** Hands the camera back to the player: behind the cat, at its usual distance. */
  followCat(): void {
    const cat = this.simulation.cat;
    cat.centre(centre);
    this.camera.pitch = 0.3;
    this.camera.distance = 1.4;
    this.camera.snap(centre, cat.locomotion.yaw);
  }
}

/** A ring on the ground: where a leap will land. */
function createAimMarker(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.066, 0.084, 48), material);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  // Four ticks, so that it reads as a target and can be seen to turn.
  for (let index = 0; index < 4; index += 1) {
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.034), material);
    const angle = (index / 4) * Math.PI * 2;
    tick.rotation.x = -Math.PI / 2;
    tick.rotation.z = -angle;
    tick.position.set(Math.sin(angle) * 0.105, 0, Math.cos(angle) * 0.105);
    group.add(tick);
  }
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.011, 20), material);
  dot.rotation.x = -Math.PI / 2;
  group.add(dot);
  group.traverse((object) => {
    object.userData.noAO = true;
    object.renderOrder = 5;
  });
  return group;
}
