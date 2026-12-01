import type { Simulation } from "./simulation";
import { LISTS } from "./lists";

/**
 * The to-do list: a day's worth of things a cat might feel need doing.
 *
 * Nothing here makes anything happen. The list only watches the simulation
 * — what falls, what breaks, where the cat is, what the human makes of it —
 * and ticks things off, so it runs the same in a test as in the game. What
 * is on it, and what counts as having done each thing, is different in each
 * place and is written down in `lists.ts`.
 */

export type TaskId =
  // Finding its feet.
  | "out" | "run" | "steps" | "hop" | "leap" | "shelf" | "beam" | "claws" | "swat" | "pounce" | "carry" | "bed" | "meow" | "lie"
  // The flat.
  | "fridge" | "mug" | "five" | "sofa" | "sock" | "fed" | "laptop" | "bin" | "vase" | "alarm" | "fish" | "trip" | "mouse" | "fly" | "dot" | "fuss" | "nip" | "escape" | "dare"
  | "nap"
  // The garden.
  | "shed" | "tree" | "pots" | "bird" | "gnome" | "sausage" | "basket" | "can" | "scold" | "gate"
  // The street.
  | "bins" | "car" | "shelves" | "slide" | "ball" | "slipper" | "bench" | "wall" | "sandwich" | "van";

/** A button to tell somebody about, for a task that is there to teach it. */
export type HintAction = "move" | "look" | "run" | "jump" | "swipe" | "grab" | "meow" | "sit" | "scratch";

export interface Hint {
  readonly action: HintAction;
  readonly text: string;
}

export interface TaskSpec {
  readonly id: TaskId;
  readonly text: string;
  /** How many times it has to happen. Once, if left out. */
  readonly goal?: number;
  /** What to press, while this is the thing to do next. */
  readonly hints?: readonly Hint[];
}

export interface Task {
  readonly id: TaskId;
  readonly text: string;
  /** How many times it has to happen. */
  readonly goal: number;
  readonly hints: readonly Hint[];
  count: number;
  done: boolean;
  /** Not on the list yet. */
  hidden: boolean;
}

/** Anything that can be written down and read back again. */
export type Kept = null | boolean | number | string | readonly Kept[] | { readonly [key: string]: Kept };

/** What the watcher of a place is given to tick things off with. */
export interface Ticker {
  advance(id: TaskId): void;
  get(id: TaskId): Task;
  /**
   * For a watcher with something of its own to remember across a
   * checkpoint: a choice made, a count kept, what is on the back of the
   * page. `save` is asked at every tick; `load` is handed back what it said
   * when the game carries on from there. Call it once, while watching starts.
   */
  keep(save: () => Kept, load: (kept: Kept) => void): void;
}

/** How the list stood at a tick: enough to put it back as it was. */
export interface ListState {
  readonly tasks: readonly { readonly id: string; readonly count: number; readonly done: boolean; readonly hidden: boolean }[];
  /** What each watcher asked to keep, in the order it asked. */
  readonly kept: readonly Kept[];
}

export interface ListSpec {
  readonly tasks: readonly TaskSpec[];
  /**
   * "day": everything is on the list from the start but the last, which
   * turns up once all but `spare` of the others are done. "steps": one at a
   * time and in order, each turning up when the one before it is done.
   */
  readonly order: "day" | "steps";
  /** How many of the others may be left undone when the last task turns up. */
  readonly spare?: number;
  /** Listens to the simulation, and returns what is to be looked at once a step. */
  watch(simulation: Simulation, ticker: Ticker): (dt: number) => void;
}

export class Tasks {
  readonly list: Task[];
  /** True once the last task is done. */
  finished = false;
  /** Called whenever a task moves on: a step of a counted one, a tick, or a new one appearing. */
  onProgress: ((task: Task) => void) | null = null;
  onFinished: (() => void) | null = null;

  private readonly byId = new Map<TaskId, Task>();
  private readonly spec: ListSpec;
  private readonly last: Task;
  private readonly look: (dt: number) => void;
  /** When the newest thing on the list turned up: what happened at that very moment was done for the one before. */
  private revealed = -1;
  private readonly keepers: { save: () => Kept; load: (kept: Kept) => void }[] = [];

  constructor(private readonly simulation: Simulation) {
    const spec = LISTS[simulation.levelId];
    this.spec = spec;
    const steps = spec.order === "steps";
    this.list = spec.tasks.map(({ id, text, goal, hints }, index) => ({
      id,
      text,
      goal: goal ?? 1,
      hints: hints ?? [],
      count: 0,
      done: false,
      hidden: steps ? index > 0 : index === spec.tasks.length - 1,
    }));
    for (const task of this.list) this.byId.set(task.id, task);
    this.last = this.list[this.list.length - 1] as Task;
    this.look = spec.watch(simulation, {
      advance: (id) => this.advance(id),
      get: (id) => this.get(id),
      keep: (save, load) => void this.keepers.push({ save, load }),
    });
  }

  /** How the list stands, for a checkpoint. */
  snapshot(): ListState {
    return {
      tasks: this.list.map(({ id, count, done, hidden }) => ({ id, count, done, hidden })),
      kept: this.keepers.map((keeper) => keeper.save()),
    };
  }

  /**
   * Puts the list back as a checkpoint had it, without telling anybody: it
   * is as if it had always been so. Lines it does not know of (a list that
   * has changed since) are left as they start.
   */
  restore(state: ListState): void {
    for (const mark of state.tasks) {
      const task = this.byId.get(mark.id as TaskId);
      if (!task) continue;
      task.count = Math.min(task.goal, Math.max(0, Math.floor(mark.count)));
      task.done = mark.done || task.count >= task.goal;
      if (task.done) task.count = task.goal;
      task.hidden = mark.hidden && !task.done;
    }
    this.finished = this.last.done;
    // A tick is kept before whatever it brings on to the list turns up: bring that on now.
    if (this.spec.order === "steps") {
      const next = this.list.find((task) => !task.done);
      if (next) next.hidden = false;
    } else if (this.last.hidden && this.list.filter((task) => task !== this.last && !task.done).length <= (this.spec.spare ?? 0)) {
      this.last.hidden = false;
    }
    this.keepers.forEach((keeper, index) => {
      const kept = state.kept[index];
      if (kept !== undefined) keeper.load(kept);
    });
  }

  get(id: TaskId): Task {
    const task = this.byId.get(id);
    if (!task) throw new Error(`No task "${id}".`);
    return task;
  }

  /** How many are done, and out of how many on the list so far. */
  get tally(): { done: number; total: number } {
    let done = 0;
    let total = 0;
    for (const task of this.list) {
      if (task.hidden) continue;
      total += 1;
      if (task.done) done += 1;
    }
    return { done, total };
  }

  /** The thing to do next, where things are done one at a time; otherwise null. */
  get current(): Task | null {
    if (this.spec.order !== "steps" || this.finished) return null;
    return this.list.find((task) => !task.hidden && !task.done) ?? null;
  }

  /** Looks at how things stand. Call once a step. */
  update(dt: number): void {
    if (this.finished) return;
    this.look(dt);
  }

  private advance(id: TaskId): void {
    const task = this.byId.get(id);
    if (!task || task.done || task.hidden || this.finished) return;
    // One at a time means what it says: the pounce that ends one step is not also the swat that the next one asks for.
    if (this.spec.order === "steps" && this.simulation.time === this.revealed) return;
    task.count = Math.min(task.goal, task.count + 1);
    if (task.count >= task.goal) task.done = true;
    this.onProgress?.(task);
    if (!task.done) return;
    if (task === this.last) {
      this.finished = true;
      this.onFinished?.();
      return;
    }
    if (this.spec.order === "steps") {
      const next = this.list[this.list.indexOf(task) + 1];
      if (next) this.reveal(next);
      return;
    }
    if (!this.last.hidden) return;
    let left = 0;
    for (const other of this.list) if (other !== this.last && !other.done) left += 1;
    if (left <= (this.spec.spare ?? 0)) this.reveal(this.last);
  }

  private reveal(task: Task): void {
    task.hidden = false;
    this.revealed = this.simulation.time;
    this.onProgress?.(task);
  }
}
