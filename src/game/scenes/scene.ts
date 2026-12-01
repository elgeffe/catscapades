import type { Simulation } from "../simulation";

/**
 * The scene of a place: who is in it and what they are up to. A place is
 * laid out by its own file in `src/world`, which knows where everything is
 * and says so by name (`spots`, `zones`, `routes`, `movers`). Its scene
 * knows the people and the animals, and what happens when: who looks away
 * from the fish, when the tram comes, what the flower seller does the
 * fourth time. It makes things happen; the list (`lists.ts`) only watches.
 */
export interface Scene {
  update(dt: number): void;
  /** Something for the player to be told the button for, here and now. */
  prompt?(): { readonly action: "puff" | "blink" | "sit" | "meow" | "grab" | "scratch" | "swipe" | "jump"; readonly text: string } | null;
}

export type Stage = (simulation: Simulation) => Scene;

/** A count of how many times something has been done to somebody, and what they do about it each time: the last entry is what they do from then on. */
export class Habit {
  rounds = 0;
  private rest = 0;

  constructor(private readonly responses: readonly ((round: number) => void)[], private readonly gap = 2.5) {}

  /** True once they have got to the last thing they do about it. */
  get spent(): boolean {
    return this.rounds >= this.responses.length;
  }

  update(dt: number): void {
    this.rest = Math.max(0, this.rest - dt);
  }

  /** It has been done again. Does nothing if it was only just done. */
  provoke(): boolean {
    if (this.rest > 0) return false;
    this.rest = this.gap;
    const response = this.responses[Math.min(this.rounds, this.responses.length - 1)];
    this.rounds += 1;
    response?.(this.rounds);
    return true;
  }
}

/** Things to be done in a while: "three seconds after the awning comes down, somebody goes to wind it up again". */
export class Timers {
  private readonly waiting: { left: number; then: () => void }[] = [];

  after(seconds: number, then: () => void): void {
    this.waiting.push({ left: seconds, then });
  }

  update(dt: number): void {
    for (let index = this.waiting.length - 1; index >= 0; index -= 1) {
      const entry = this.waiting[index] as { left: number; then: () => void };
      entry.left -= dt;
      if (entry.left > 0) continue;
      this.waiting.splice(index, 1);
      entry.then();
    }
  }
}
