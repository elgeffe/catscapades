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
  | "bins" | "car" | "shelves" | "slide" | "ball" | "slipper" | "bench" | "wall" | "sandwich" | "van"
  // The market.
  | "where" | "pigeons" | "bigFish" | "fedBy" | "crate" | "oranges" | "photo" | "awning" | "up"
  // The rooftops.
  | "cross" | "line" | "loft" | "dinner" | "tom" | "sun" | "high" | "hills"
  // The night shift.
  | "dinners" | "tram" | "beam" | "warden" | "poster" | "box"
  // The pound.
  | "unpen" | "letOut" | "lure" | "office" | "card" | "release" | "leave"
  // The campsite.
  | "breakfast" | "tent" | "lose" | "takeBack" | "dry" | "river" | "upward"
  // The high country.
  | "trees" | "drink" | "snow" | "far" | "found"
  // The finale.
  | "everything" | "books" | "lamp" | "table" | "fruit" | "desk" | "keepsake";

/** A button to tell somebody about, for a task that is there to teach it. */
export type HintAction = "move" | "look" | "run" | "jump" | "swipe" | "grab" | "meow" | "sit" | "scratch";

export interface Hint {
  readonly action: HintAction;
  readonly text: string;
}

/** One of the things that has to be true before a line with steps is done. It says what has to be so, and not what to press. */
export interface StepSpec {
  readonly id: string;
  readonly text: string;
}

export interface Step {
  readonly id: string;
  readonly text: string;
  done: boolean;
}

/** Something that is on no list: written on the back of the page the first time the cat does it, and never needed for anything. */
export interface FindSpec {
  readonly id: string;
  readonly text: string;
}

export interface Find {
  readonly id: string;
  /** What is written down. The watcher may have its own words for how it went. */
  text: string;
  found: boolean;
}

export interface TaskSpec {
  readonly id: TaskId;
  readonly text: string;
  /** What it takes, where it takes more than one thing: written under the line once the cat has been near it, and ticked one by one. */
  readonly steps?: readonly StepSpec[];
  /** How many times it has to happen. Once, if left out. */
  readonly goal?: number;
  /** What to press, while this is the thing to do next. */
  readonly hints?: readonly Hint[];
}

export interface Task {
  readonly id: TaskId;
  /** What the line says. A line that could go more than one way is written again, in the cat's own words, once it has gone one of them. */
  text: string;
  /** Its steps, if it has any; and whether the cat has been near enough to it for them to be written down. */
  readonly steps: Step[];
  near: boolean;
  /** Which way it went, for a line that could have gone more than one. */
  way: string | null;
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
  /** The cat has got near enough to a line for its steps to be written under it. */
  near(id: TaskId): void;
  /** One step of a line is done, and stays done. The line is done when they all are. */
  step(id: TaskId, step: string): void;
  /** Whether that step is done. */
  stepped(id: TaskId, step: string): boolean;
  /** The line went a particular way: it is written again as `text`, and `way` is what the world remembers it by. */
  rewrite(id: TaskId, way: string, text: string): void;
  /** Something for the back of the page, in other words than the usual if `text` is given. */
  find(id: string, text?: string): void;
  /** Puts a line that was not on the list yet on it, whatever the rest of the list says. */
  show(id: TaskId): void;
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
  /** What there is to be found here that is on no list. */
  readonly finds?: readonly FindSpec[];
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
  /** The back of the page: everything there is to find here, found or not. It never counts towards finishing. */
  readonly finds: Find[];
  onFind: ((find: Find) => void) | null = null;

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
    this.finds = (spec.finds ?? []).map(({ id, text }) => ({ id, text, found: false }));
    this.list = spec.tasks.map(({ id, text, goal, hints, steps: parts }, index) => ({
      id,
      text,
      steps: (parts ?? []).map((part) => ({ id: part.id, text: part.text, done: false })),
      near: false,
      way: null,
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
      near: (id) => this.near(id),
      step: (id, step) => this.step(id, step),
      stepped: (id, step) => this.get(id).steps.some((part) => part.id === step && part.done),
      rewrite: (id, way, text) => this.rewrite(id, way, text),
      find: (id, text) => this.find(id, text),
      show: (id) => {
        const task = this.get(id);
        if (task.hidden && !task.done) this.reveal(task);
      },
      keep: (save, load) => void this.keepers.push({ save, load }),
    });
    // What the list itself has to remember that a tick does not say: which steps are done, which way a line went, and the back of the page.
    // It asks last, so that what a watcher kept before there was any of this is still found where it was left.
    this.keepers.push({ save: () => this.written(), load: (kept) => this.rewritten(kept) });
  }

  private written(): Kept {
    return {
      lines: this.list
        .filter((task) => task.near || task.way !== null || task.steps.some((part) => part.done))
        .map((task) => ({ id: task.id, near: task.near, way: task.way, text: task.text, steps: task.steps.filter((part) => part.done).map((part) => part.id) })),
      finds: this.finds.filter((find) => find.found).map((find) => ({ id: find.id, text: find.text })),
    };
  }

  private rewritten(kept: Kept): void {
    if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return;
    const { lines, finds } = kept as { readonly [key: string]: Kept };
    for (const line of Array.isArray(lines) ? lines : []) {
      if (typeof line !== "object" || line === null || Array.isArray(line)) continue;
      const mark = line as { readonly [key: string]: Kept };
      const task = typeof mark.id === "string" ? this.byId.get(mark.id as TaskId) : undefined;
      if (!task) continue;
      task.near = mark.near === true;
      if (typeof mark.way === "string" && typeof mark.text === "string") {
        task.way = mark.way;
        task.text = mark.text;
      }
      const done = Array.isArray(mark.steps) ? mark.steps : [];
      for (const part of task.steps) part.done = task.done || done.includes(part.id);
    }
    for (const entry of Array.isArray(finds) ? finds : []) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
      const mark = entry as { readonly [key: string]: Kept };
      const find = this.finds.find((candidate) => candidate.id === mark.id);
      if (!find) continue;
      find.found = true;
      if (typeof mark.text === "string") find.text = mark.text;
    }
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

  private near(id: TaskId): void {
    const task = this.byId.get(id);
    if (!task || task.near || task.done || task.hidden) return;
    task.near = true;
    this.onProgress?.(task);
  }

  private step(id: TaskId, step: string): void {
    const task = this.byId.get(id);
    const part = task?.steps.find((candidate) => candidate.id === step);
    if (!task || !part || part.done || task.done || task.hidden || this.finished) return;
    part.done = true;
    // Having done part of it, the cat knows what the rest of it is.
    task.near = true;
    if (task.steps.every((candidate) => candidate.done)) this.advance(id);
    else this.onProgress?.(task);
  }

  private rewrite(id: TaskId, way: string, text: string): void {
    const task = this.byId.get(id);
    if (!task || task.way !== null) return;
    task.way = way;
    task.text = text;
    this.onProgress?.(task);
  }

  private find(id: string, text?: string): void {
    const find = this.finds.find((candidate) => candidate.id === id);
    if (!find || find.found) return;
    find.found = true;
    if (text) find.text = text;
    this.onFind?.(find);
  }

  /** How much of the back of the page is written on. */
  get found(): { found: number; total: number } {
    return { found: this.finds.filter((find) => find.found).length, total: this.finds.length };
  }

  private advance(id: TaskId): void {
    const task = this.byId.get(id);
    if (!task || task.done || task.hidden || this.finished) return;
    // One at a time means what it says: the pounce that ends one step is not also the swat that the next one asks for.
    if (this.spec.order === "steps" && this.simulation.time === this.revealed) return;
    task.count = Math.min(task.goal, task.count + 1);
    if (task.count >= task.goal) {
      task.done = true;
      for (const part of task.steps) part.done = true;
    }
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
