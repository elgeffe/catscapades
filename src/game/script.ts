import { createCommand, type CatCommand } from "../cat/controller";
import { DEG } from "../core/math";

/**
 * Scripted play, for screenshots and tests: a comma-separated list of things
 * to hold down and for how long.
 *
 *   n+run:1.2, jump:0.4, idle:0.6, swipe:0.5, to-2.1_3.4:3, jump+yaw90:0.5
 *
 *   n s e w        walk north (+z), south, east (+x), west
 *   yaw<degrees>   walk on that heading (0 is north, 90 east)
 *   fwd            walk the way the cat is facing
 *   to<x>_<z>      walk towards that spot and stop there
 *   run sneak slow change the pace
 *   jump           hold the jump button (released when the step ends)
 *   scratch        hold the scratch button
 *   swipe grab meow sit    press that button once, at the start of the step
 *   push           press the swat button and keep it down (let go when the step ends)
 *   puff blink     hold the button that makes the cat big, or the one that shuts its eyes slowly
 *   idle           nothing
 */
interface Step {
  readonly duration: number;
  readonly keys: readonly string[];
}

export interface ScriptSubject {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

export class Script {
  readonly command: CatCommand = createCommand();
  readonly duration: number;
  private readonly steps: Step[] = [];
  private index = 0;
  private clock = 0;
  private fresh = true;

  constructor(source: string) {
    let total = 0;
    for (const part of source.split(",")) {
      const text = part.trim();
      if (text === "") continue;
      const colon = text.lastIndexOf(":");
      const duration = colon >= 0 ? Number(text.slice(colon + 1)) : 0.5;
      // A "+" in a web address arrives as a space, so either will do.
      const keys = (colon >= 0 ? text.slice(0, colon) : text).split(/[+\s]+/).filter((key) => key !== "");
      if (!Number.isFinite(duration) || duration <= 0) throw new Error(`Bad step "${text}" in script.`);
      this.steps.push({ duration, keys });
      total += duration;
    }
    this.duration = total;
  }

  get finished(): boolean {
    return this.index >= this.steps.length;
  }

  /** Fills in the command for the next `dt` seconds. */
  advance(dt: number, subject: ScriptSubject): CatCommand {
    const command = this.command;
    command.moveX = 0;
    command.moveZ = 0;
    command.sprint = false;
    command.sneak = false;
    command.jump = false;
    command.scratch = false;
    command.swipe = false;
    command.paw = false;
    command.grab = false;
    command.meow = false;
    command.sit = false;
    command.puff = false;
    command.blink = false;
    const step = this.steps[this.index];
    if (!step) return command;
    let scale = 1;
    for (const key of step.keys) {
      if (key === "n") command.moveZ += 1;
      else if (key === "s") command.moveZ -= 1;
      else if (key === "e") command.moveX += 1;
      else if (key === "w") command.moveX -= 1;
      else if (key === "fwd") {
        command.moveX += Math.sin(subject.yaw);
        command.moveZ += Math.cos(subject.yaw);
      } else if (key.startsWith("yaw")) {
        const yaw = Number(key.slice(3)) * DEG;
        command.moveX += Math.sin(yaw);
        command.moveZ += Math.cos(yaw);
      } else if (key.startsWith("to")) {
        const [x, z] = key.slice(2).split("_").map(Number);
        if (x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z)) throw new Error(`Bad target "${key}" in script.`);
        const dx = x - subject.x;
        const dz = z - subject.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 0.07) {
          // Ease off on arrival so it does not overshoot.
          const pace = Math.min(1, 0.35 + distance * 1.6);
          command.moveX += (dx / distance) * pace;
          command.moveZ += (dz / distance) * pace;
        }
      } else if (key === "run") command.sprint = true;
      else if (key === "sneak") command.sneak = true;
      else if (key === "slow") scale = 0.5;
      else if (key === "jump") command.jump = true;
      else if (key === "scratch") command.scratch = true;
      else if (key === "swipe") command.swipe = this.fresh;
      else if (key === "push") {
        command.swipe = this.fresh;
        command.paw = true;
      }
      else if (key === "grab") command.grab = this.fresh;
      else if (key === "meow") command.meow = this.fresh;
      else if (key === "sit") command.sit = this.fresh;
      else if (key === "puff") command.puff = true;
      else if (key === "blink") command.blink = true;
      else if (key !== "idle") throw new Error(`Unknown key "${key}" in script.`);
    }
    const length = Math.hypot(command.moveX, command.moveZ);
    if (length > 1) scale /= length;
    command.moveX *= scale;
    command.moveZ *= scale;
    this.fresh = false;
    this.clock += dt;
    if (this.clock >= step.duration - 1e-9) {
      this.clock -= step.duration;
      this.index += 1;
      this.fresh = true;
    }
    return command;
  }
}
