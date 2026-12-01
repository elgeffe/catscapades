import type { Quality } from "../game/graphics";
import { MAX_CHONK } from "../cat/anatomy";
import { NAME_LENGTH, tidyName, type Settings } from "../game/settings";
import { nextLevel, STORY } from "../game/story";
import { fullscreenWay, isFullscreen, onFullscreenChange, toggleFullscreen } from "./fullscreen";
import type { Find, Task } from "../game/tasks";
import type { HumanMood } from "../human/human";
import { LEVEL_ORDER, type LevelId } from "../world/levels";
import "./hud.css";

/**
 * Everything drawn over the game: the to-do note, the button prompts, what
 * the human says, and the title, pause and end screens. Plain DOM; the game
 * tells it what to show and it reports back what was clicked.
 */

export type PromptAction = "move" | "look" | "run" | "swipe" | "grab" | "jump" | "meow" | "sit" | "scratch" | "list" | "puff" | "blink";

export interface Prompt {
  readonly action: PromptAction;
  readonly text: string;
}

export interface DayStats {
  readonly seconds: number;
  readonly knocked: number;
  readonly broken: number;
  readonly shooed: number;
  readonly meows: number;
  /** How much of the back of the page is written on, in a place that has one. */
  readonly found?: { readonly found: number; readonly total: number };
}

/** Where in the story the player is. */
export interface Chapter {
  /** The place being played. */
  readonly level: LevelId;
  /** How far along the places the player may go. */
  readonly reached: number;
}

/** What has been kept: the baskets there are, and whether this place carried on from a tick. */
export interface Saved {
  /** How the list stood at the tick this place carried on from; null if it started from the top. */
  readonly resumed: { readonly done: number; readonly total: number } | null;
  /** What is in each basket: a few words about the cat, or null if it is empty. */
  readonly baskets: readonly (string | null)[];
  /** Which basket is being played. */
  readonly current: number;
}

export interface CoatChoice {
  readonly id: string;
  readonly label: string;
}

/** Which kind of control the prompts should name: whichever was touched last. */
export type Device = "key" | "pad" | "touch";

const GLYPHS: Record<PromptAction, Record<Device, string>> = {
  move: { key: "W A S D", pad: "Left stick", touch: "Left thumb" },
  look: { key: "Mouse", pad: "Right stick", touch: "Drag" },
  run: { key: "Shift", pad: "RT", touch: "Push past the ring" },
  swipe: { key: "E", pad: "X", touch: "Tap" },
  grab: { key: "F", pad: "B", touch: "Tap here" },
  jump: { key: "Space", pad: "A", touch: "Rest a finger, drag to aim" },
  meow: { key: "Q", pad: "Y", touch: "Tap the cat" },
  sit: { key: "Z", pad: "D-pad down", touch: "Stroke the cat down" },
  scratch: { key: "R", pad: "RB", touch: "Claws" },
  list: { key: "Tab", pad: "Back", touch: "☰" },
  // The touch prototype has no gesture for these yet (docs/TOUCH.md): say so rather than name one that does nothing.
  puff: { key: "G", pad: "LB", touch: "Not on touch yet" },
  blink: { key: "B", pad: "D-pad up", touch: "Not on touch yet" },
};

const CONTROLS: readonly (readonly [keys: string, pad: string, what: string])[] = [
  ["W A S D", "Left stick", "Walk"],
  ["Mouse", "Right stick", "Look around"],
  ["Shift", "RT", "Run"],
  ["Ctrl", "LT", "Creep"],
  ["Space", "A", "Jump: hold to aim, let go to leap"],
  ["E", "X", "Swat with a paw"],
  ["F", "B", "Pick up, put down, eat"],
  ["R", "RB", "Scratch"],
  ["Q", "Y", "Meow"],
  ["Z", "D-pad down", "Sit, then lie down"],
  ["G", "LB", "Make yourself big"],
  ["B", "D-pad up", "Shut your eyes, slowly"],
  ["Tab", "Back", "The to-do list"],
  ["Esc", "Start", "Pause"],
];

/** The same, for a touch screen (docs/TOUCH.md): what each hand does, and the chips in the corner. */
const TOUCH_CONTROLS: readonly (readonly [how: string, what: string])[] = [
  ["Left thumb", "Walk; push past the ring to run"],
  ["Rest it, then move", "Creep"],
  ["Drag on the right", "Look around"],
  ["Rest a finger", "Jump: drag it to aim, lift to leap"],
  ["Flick up", "Hop to the nearest thing"],
  ["Tap", "Swat with a paw; rest on a thing to push it"],
  ["Tap the prompt", "Pick up, put down, eat"],
  ["Tap the cat", "Meow"],
  ["Stroke the cat down", "Sit, then lie down"],
  ["Claws", "Scratch"],
  ["☰", "The to-do list"],
  ["II", "Pause"],
];

/** Phones and tablets: menus name gestures rather than keys. Set once, before the first `Hud`. */
let touchFirst = false;
export function preferTouch(on: boolean): void {
  touchFirst = on;
}

const QUALITY_LABEL: Record<Quality, string> = { low: "Low", medium: "Medium", high: "High" };
const QUALITIES: readonly Quality[] = ["low", "medium", "high"];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

/**
 * A button for something that cannot be taken back. While `risky` says
 * there is something to lose, the first press only asks, in so many words,
 * and a second press within a few seconds does it.
 */
function careful(label: string, asking: string, className: string, risky: () => boolean, onClick: () => void): HTMLButtonElement {
  let armed = 0;
  const node = button(label, className, () => {
    if (!risky() || armed) {
      window.clearTimeout(armed);
      armed = 0;
      node.textContent = label;
      onClick();
      return;
    }
    node.textContent = asking;
    node.classList.add("asking");
    armed = window.setTimeout(() => {
      armed = 0;
      node.textContent = label;
      node.classList.remove("asking");
    }, 3500);
  });
  return node;
}

export class Hud {
  /** The player has asked to begin. */
  onStart: (() => void) | null = null;
  onResume: (() => void) | null = null;
  /** Start the day again from the beginning. */
  onRestart: (() => void) | null = null;
  /** Go and play somewhere else. */
  onLevel: ((level: LevelId) => void) | null = null;
  /** Put things back as they were at the last tick. */
  onLastTick: (() => void) | null = null;
  /** Play the cat in another basket; or, with `empty`, let the cat in this one go and start a new one. */
  onBasket: ((index: number, empty: boolean) => void) | null = null;
  /**
   * A setting changed: `changed` says which. `settled` is false while a
   * slider is still being dragged, and there may be more to come.
   */
  onSettings: ((settings: Settings, changed: keyof Settings, settled: boolean) => void) | null = null;

  private readonly root: HTMLElement;
  private readonly note: HTMLElement;
  private readonly noteName: HTMLElement;
  private readonly noteCount: HTMLElement;
  private readonly endName: HTMLElement = el("small", "whose");
  private readonly noteList: HTMLElement;
  private readonly noteFoot: HTMLElement;
  private readonly tab: HTMLElement;
  private readonly prompts: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly paw: HTMLElement;
  private pawTimer = 0;
  /** Whether there is a tick in this place to go back to. */
  private checkpoint: boolean;
  private readonly lastTick: HTMLButtonElement;
  private readonly speech: HTMLElement;
  private readonly title: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly end: HTMLElement;
  private readonly endStats: HTMLElement;
  private readonly rows = new Map<string, { item: HTMLElement; text: HTMLElement; count: HTMLElement; steps: HTMLElement }>();
  /** What has been found that was on no list: written under the list, as on the back of the page. */
  private readonly back: HTMLElement;
  private readonly backList: HTMLElement;
  private readonly toasts: { text: string; fresh: boolean; label?: string }[] = [];
  /** One for each control on a menu: shows what its setting is now. The same setting can be on more than one menu. */
  private readonly controls: (() => void)[] = [];
  private toastTimer = 0;
  private speechTimer = 0;
  private promptKey = "";
  private listOpen = true;
  private playing = false;
  private device: Device = touchFirst ? "touch" : "key";

  constructor(
    parent: HTMLElement,
    private readonly tasks: readonly Task[],
    private readonly settings: Settings,
    private readonly coats: readonly CoatChoice[],
    private readonly chapter: Chapter = { level: "flat", reached: LEVEL_ORDER.length - 1 },
    private readonly saved: Saved = { resumed: null, baskets: [], current: 0 },
  ) {
    this.checkpoint = saved.resumed !== null;
    this.lastTick = button("Back to the last tick", "", () => this.onLastTick?.());
    const root = el("div");
    root.id = "hud";
    this.root = root;

    // ---- the note ----
    this.note = el("div", "note");
    const heading = el("div", "note-title");
    this.noteName = el("span");
    this.noteCount = el("small");
    heading.append(this.noteName, this.noteCount);
    this.noteList = el("ul", "note-list");
    this.noteFoot = el("div", "note-foot");
    this.back = el("div", "note-back");
    this.backList = el("ul", "note-list");
    this.back.append(el("div", "note-back-title", "On the back"), this.backList);
    this.back.hidden = true;
    this.note.append(heading, this.noteList, this.back, this.noteFoot);
    this.tab = el("div", "tab");
    for (const task of tasks) if (!task.hidden) this.addRow(task, false);
    this.note.dataset.open = "false";
    this.tab.dataset.open = "false";

    this.prompts = el("div", "prompts");
    this.toast = el("div", "toast");
    this.speech = el("div", "speech");
    this.paw = el("div", "paw");
    // Four toes and a pad: drawn here so that there is no picture to load.
    this.paw.innerHTML =
      '<svg viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="20" cy="27" rx="9.5" ry="8"/><ellipse cx="8" cy="16" rx="3.6" ry="4.6" transform="rotate(-20 8 16)"/>' +
      '<ellipse cx="15.5" cy="9.5" rx="3.6" ry="4.8" transform="rotate(-6 15.5 9.5)"/><ellipse cx="24.5" cy="9.5" rx="3.6" ry="4.8" transform="rotate(6 24.5 9.5)"/>' +
      '<ellipse cx="32" cy="16" rx="3.6" ry="4.6" transform="rotate(20 32 16)"/></svg>';

    this.title = this.buildTitle();
    this.pause = this.buildPause();
    this.pause.hidden = true;
    this.endStats = el("div", "stats");
    this.end = this.buildEnd();
    this.end.hidden = true;

    root.append(this.note, this.tab, this.prompts, this.toast, this.speech, this.paw, this.title, this.pause, this.end);
    parent.append(root);
    this.refreshNote();
  }

  // ---- building ----------------------------------------------------------------------------

  private keys(): HTMLElement {
    const list = el("dl", "keys");
    if (touchFirst) {
      for (const [how, what] of TOUCH_CONTROLS) {
        const term = el("dt");
        term.append(el("kbd", "pad", how));
        list.append(term, el("dd", "", what));
      }
      return list;
    }
    for (const [keys, pad, what] of CONTROLS) {
      const term = el("dt");
      term.append(el("kbd", "", keys), " ", el("kbd", "pad", pad));
      list.append(term, el("dd", "", what));
    }
    return list;
  }

  /**
   * A button to go full screen, where the browser can; on an iPhone, where it
   * cannot, a button that unfolds how to play from the Home Screen instead.
   * Nothing at all where there is no way, or the game already has the screen.
   */
  private fullscreenControls(): [HTMLButtonElement | null, HTMLElement | null] {
    const way = fullscreenWay();
    if (way === "api") {
      const node = button("Full screen", "", () => toggleFullscreen());
      const label = (): void => {
        node.textContent = isFullscreen() ? "Leave full screen" : "Full screen";
      };
      onFullscreenChange(label);
      return [node, null];
    }
    if (way !== "home-screen") return [null, null];
    const hint = el("p", "screen-hint");
    hint.append(
      "Safari on iPhone will not let a game have the whole screen. Instead, tap ",
      el("b", "", "Share"),
      ", then ",
      el("b", "", "Add to Home Screen"),
      ", and start Catscapades from its icon: it opens with nothing round it but the cat. Its saves are its own, kept apart from Safari's.",
    );
    hint.hidden = true;
    const node = button("Full screen", "", () => {
      hint.hidden = !hint.hidden;
    });
    return [node, hint];
  }

  private stepper(label: string, read: () => string, step: (direction: 1 | -1) => void): HTMLElement {
    const row = el("div", "row");
    const value = el("span", "value", read());
    const controls = el("span", "stepper");
    const move = (direction: 1 | -1) => (): void => step(direction);
    controls.append(button("‹", "small", move(-1)), value, button("›", "small", move(1)));
    row.append(el("span", "", label), controls);
    this.controls.push(() => (value.textContent = read()));
    return row;
  }

  /** @param write is told each value the slider passes through, and `settled` once it has been let go */
  private slider(label: string, minimum: number, maximum: number, read: () => number, write: (value: number, settled: boolean) => void): HTMLElement {
    const row = el("label", "row");
    const input = el("input");
    input.type = "range";
    input.min = String(minimum);
    input.max = String(maximum);
    input.step = String((maximum - minimum) / 20);
    input.value = String(read());
    input.addEventListener("input", () => write(Number(input.value), false));
    input.addEventListener("change", () => write(Number(input.value), true));
    row.append(el("span", "", label), input);
    this.controls.push(() => {
      // Not the one under the player's thumb: that one is where it was put.
      if (document.activeElement !== input) input.value = String(read());
    });
    return row;
  }

  private checkbox(label: string, read: () => boolean, write: (value: boolean) => void): HTMLElement {
    const row = el("label", "row");
    const box = el("input");
    box.type = "checkbox";
    box.checked = read();
    box.addEventListener("change", () => write(box.checked));
    row.append(el("span", "", label), box);
    this.controls.push(() => (box.checked = read()));
    return row;
  }

  /** Something to type a few words into. `write` is told what is there at each key, and `settled` once it has been left. */
  private field(label: string, hint: string, length: number, read: () => string, write: (value: string, settled: boolean) => void): HTMLElement {
    const row = el("label", "row");
    const input = el("input");
    input.type = "text";
    input.maxLength = length;
    input.placeholder = hint;
    input.spellcheck = false;
    input.autocomplete = "off";
    input.value = read();
    input.addEventListener("input", () => write(input.value, false));
    input.addEventListener("change", () => {
      write(input.value, true);
      input.value = read();
    });
    // Enter is the end of a name, and not the start of the day.
    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") input.blur();
    });
    input.addEventListener("keyup", (event) => event.stopPropagation());
    row.append(el("span", "", label), input);
    this.controls.push(() => {
      if (document.activeElement !== input) input.value = read();
    });
    return row;
  }

  private changed(changed: keyof Settings, settled = true): void {
    for (const show of this.controls) show();
    if (changed === "name") this.refreshNote();
    this.onSettings?.(this.settings, changed, settled);
  }

  /** What the cat looks like. */
  private catRows(): HTMLElement[] {
    const settings = this.settings;
    const coatIndex = (): number => Math.max(0, this.coats.findIndex((coat) => coat.id === settings.coat));
    return [
      this.field("Name", "Not yet", NAME_LENGTH, () => settings.name, (value, settled) => {
        settings.name = tidyName(value);
        this.changed("name", settled);
      }),
      this.stepper(
        "Coat",
        () => this.coats[coatIndex()]?.label ?? settings.coat,
        (direction) => {
          const next = this.coats[(coatIndex() + direction + this.coats.length) % this.coats.length];
          if (!next) return;
          settings.coat = next.id;
          this.changed("coat");
        },
      ),
      this.slider("Chonkiness", 0, MAX_CHONK, () => settings.chonk, (value, settled) => {
        settings.chonk = value;
        this.changed("chonk", settled);
      }),
    ];
  }

  private pictureRow(): HTMLElement {
    const settings = this.settings;
    return this.stepper(
      "Quality",
      () => QUALITY_LABEL[settings.quality],
      (direction) => {
        settings.quality = QUALITIES[(QUALITIES.indexOf(settings.quality) + direction + QUALITIES.length) % QUALITIES.length] as Quality;
        this.changed("quality");
      },
    );
  }

  private buildTitle(): HTMLElement {
    const screen = el("div", "screen title");
    const main = el("div", "main");
    const wordmark = el("h1", "wordmark");
    wordmark.append("Cat", el("em", "", "scapades"));
    const card = STORY[this.chapter.level];
    const buttons = el("div", "buttons");
    const resumed = this.saved.resumed;
    if (resumed) {
      // Carrying on comes first; starting from the top asks before it throws the ticks away.
      const carry = button("Carry on", "primary", () => this.onStart?.());
      carry.append(el("small", "", `${resumed.done} of ${resumed.total} done`));
      buttons.append(carry, careful("Start this again", "Lose those ticks?", "", () => this.checkpoint, () => this.onRestart?.()));
    } else buttons.append(button(card.start, "primary", () => this.onStart?.()));
    const [screenButton, screenHint] = this.fullscreenControls();
    if (screenButton) buttons.append(screenButton);
    const story = el("div", "story");
    story.append(el("small", "", card.chapter), el("h2", "", card.title), ...card.intro.map((line) => el("p", "", line)));
    // The places there are to play in, so that one already done can be gone back to.
    const places = el("div", "places");
    LEVEL_ORDER.forEach((level, index) => {
      const place = button(STORY[level].title, "small", () => this.onLevel?.(level));
      if (level === this.chapter.level) place.classList.add("here");
      if (index > this.chapter.reached) {
        place.disabled = true;
        place.title = "Not yet";
      }
      places.append(place);
    });
    main.append(wordmark, el("p", "tagline", "The unfinished business of a small domestic menace."), story, buttons);
    if (screenHint) main.append(screenHint);
    main.append(places);
    if (this.saved.baskets.length > 1) main.append(this.basketRow());

    const side = el("div", "panel side");
    side.append(el("h2", "", "The cat"), ...this.catRows(), this.pictureRow());
    side.append(el("h2", "", "How to be a cat"), this.keys());
    screen.append(main, side);
    return screen;
  }

  /** The baskets, each with a cat in it or waiting for one. */
  private basketRow(): HTMLElement {
    const row = el("div", "places baskets");
    row.append(el("span", "label", "Baskets"));
    this.saved.baskets.forEach((cat, index) => {
      const here = index === this.saved.current;
      const pick = button(cat ?? "Empty", "small", () => {
        if (!here) this.onBasket?.(index, false);
      });
      if (here) pick.classList.add("here");
      if (!cat) pick.classList.add("empty");
      row.append(pick);
    });
    row.append(careful("Let this cat go", "Gone for good?", "small quiet", () => true, () => this.onBasket?.(this.saved.current, true)));
    return row;
  }

  private buildPause(): HTMLElement {
    const settings = this.settings;
    const screen = el("div", "screen centre pause");
    const panel = el("div", "panel");
    panel.append(el("h2", "", "Paused"));
    panel.append(
      this.slider("Sound", 0, 1, () => settings.volume, (value, settled) => {
        settings.volume = value;
        this.changed("volume", settled);
      }),
      this.checkbox("Music", () => settings.music, (value) => {
        settings.music = value;
        this.changed("music");
      }),
      this.slider("Look speed", 0.3, 2.5, () => settings.sensitivity, (value, settled) => {
        settings.sensitivity = value;
        this.changed("sensitivity", settled);
      }),
      this.checkbox("Flip looking up and down", () => settings.invertY, (value) => {
        settings.invertY = value;
        this.changed("invertY");
      }),
      this.pictureRow(),
    );
    panel.append(el("h2", "", "The cat"), ...this.catRows());
    const buttons = el("div", "buttons");
    buttons.append(
      button("Back to it", "primary", () => this.onResume?.()),
      this.lastTick,
      careful("Start this again", "Lose those ticks?", "", () => this.checkpoint, () => this.onRestart?.()),
    );
    this.lastTick.hidden = !this.checkpoint;
    const [screenButton, screenHint] = this.fullscreenControls();
    if (screenButton) buttons.append(screenButton);
    panel.append(buttons);
    if (screenHint) panel.append(screenHint);
    const side = el("div", "panel side");
    side.append(el("h2", "", "How to be a cat"), this.keys());
    screen.append(panel, side);
    return screen;
  }

  private buildEnd(): HTMLElement {
    const screen = el("div", "screen centre end");
    const panel = el("div", "panel");
    const card = STORY[this.chapter.level];
    panel.append(this.endName, el("h2", "", card.outro.title), ...card.outro.text.map((line) => el("p", "", line)), this.endStats);
    const buttons = el("div", "buttons");
    const next = nextLevel(this.chapter.level);
    if (next) buttons.append(button(`Next: ${STORY[next].title}`, "primary", () => this.onLevel?.(next)));
    buttons.append(
      button("Stay a while", next ? "" : "primary", () => this.onResume?.()),
      button("Do it all again", "", () => this.onRestart?.()),
    );
    panel.append(buttons);
    screen.append(panel);
    return screen;
  }

  // ---- the note ------------------------------------------------------------------------------

  private addRow(task: Task, fresh: boolean): void {
    const item = el("li", "task");
    const count = el("span", "count");
    // The words sit in an inline span inside the column, so that a strike drawn on them breaks with each line they wrap onto.
    const column = el("span", "text");
    const text = el("span", "words", task.text);
    column.append(text);
    item.append(el("span", "box"), column, count);
    if (fresh) item.classList.add("new");
    // What a line takes, where it takes more than one thing: written under it once the cat has been to look.
    const steps = el("li", "steps");
    steps.hidden = true;
    this.noteList.append(item, steps);
    this.rows.set(task.id, { item, text, count, steps });
    this.paintRow(task, false);
  }

  private paintRow(task: Task, fresh: boolean): void {
    const row = this.rows.get(task.id);
    if (!row) return;
    row.item.classList.toggle("done", task.done);
    if (fresh && task.done) row.item.classList.add("fresh");
    row.count.textContent = task.goal > 1 && !task.done ? `${task.count}/${task.goal}` : "";
    // A line that went one way or another is written again, in the cat's own words.
    if (row.text.textContent !== task.text) row.text.textContent = task.text;
    row.item.classList.toggle("rewritten", task.way !== null);
    const shown = task.steps.length > 0 && task.near && !task.done;
    row.steps.hidden = !shown;
    if (!shown) return;
    row.steps.replaceChildren(
      ...task.steps.map((step) => {
        const line = el("div", step.done ? "step done" : "step", step.text);
        return line;
      }),
    );
  }

  /** The cat has been put back somewhere: the picture shuts its eyes for a moment, as anybody would. */
  blink(): void {
    const lid = el("div", "blink");
    this.root.append(lid);
    lid.addEventListener("animationend", () => lid.remove());
    // Where animations are switched off, nothing would ever take it away again.
    window.setTimeout(() => lid.remove(), 1200);
  }

  /** Something has been found that was on no list. */
  found(find: Find, quietly = false): void {
    this.back.hidden = false;
    const item = el("li", "task found");
    item.append(el("span", "text", find.text));
    this.backList.append(item);
    if (!quietly) this.toasts.push({ text: find.text, fresh: true, label: "Not on the list" });
  }

  private refreshNote(): void {
    let done = 0;
    let total = 0;
    for (const task of this.tasks) {
      if (task.hidden) continue;
      total += 1;
      if (task.done) done += 1;
    }
    this.noteCount.textContent = `${done} of ${total}`;
    const glyph = GLYPHS.list[this.device];
    this.noteFoot.textContent = `${glyph} folds this away`;
    // A cat with a name has its name on its list.
    const name = this.settings.name;
    const title = name ? `${name}'s list` : "To do";
    this.noteName.textContent = title;
    this.endName.textContent = name ? `${name}'s day` : "";
    this.endName.hidden = !name;
    this.tab.replaceChildren(`${title} · ${done}/${total}`, this.kbd(glyph));
    const show = this.playing;
    this.note.dataset.open = String(show && this.listOpen);
    this.tab.dataset.open = String(show && !this.listOpen);
  }

  private kbd(label: string): HTMLElement {
    return el("kbd", this.device === "key" ? "" : "pad", label);
  }

  /** A task has moved on: a step, a tick, or a new one on the list. */
  progress(task: Task): void {
    if (!this.rows.has(task.id)) {
      this.addRow(task, true);
      this.toasts.push({ text: task.text, fresh: true });
    } else {
      this.paintRow(task, true);
      if (task.done) this.toasts.push({ text: task.text, fresh: false });
    }
    this.refreshNote();
  }

  /** Things have been kept: a paw print shows in the corner for a moment. */
  kept(): void {
    this.checkpoint = true;
    this.lastTick.hidden = false;
    this.paw.dataset.show = "true";
    this.pawTimer = 1.6;
  }

  /** Says something in the toast that is not a tick: once, for something the player should know. */
  notice(text: string, label: string): void {
    this.toasts.push({ text, fresh: true, label });
  }

  toggleList(): void {
    this.listOpen = !this.listOpen;
    this.refreshNote();
  }

  // ---- while playing ---------------------------------------------------------------------------

  /** What the buttons would do right now. */
  setPrompts(prompts: readonly Prompt[], device: Device): void {
    if (device !== this.device) {
      this.device = device;
      this.promptKey = "";
      this.refreshNote();
    }
    const key = prompts.map((prompt) => `${prompt.action}:${prompt.text}`).join("|");
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompts.replaceChildren(
      ...prompts.map((prompt) => {
        const node = el("span", "prompt");
        const glyph = GLYPHS[prompt.action];
        node.append(this.kbd(glyph[device]), prompt.text);
        // On a touch screen a prompt is also a button for what it says, for anything without a gesture to learn first.
        if (device === "touch" && prompt.action !== "move" && prompt.action !== "look" && prompt.action !== "run") node.dataset.touchAction = prompt.action;
        return node;
      }),
    );
  }

  /** Puts words in the human's mouth. */
  speak(text: string, mood: HumanMood): void {
    this.speech.textContent = text;
    this.speech.dataset.mood = mood;
    this.speech.dataset.show = "true";
    this.speechTimer = 1.6 + text.length * 0.055;
  }

  /**
   * Where the speech bubble's tail should point, in pixels from the top
   * left. `ahead` is false when the speaker is behind the camera.
   */
  placeSpeech(x: number, y: number, ahead: boolean): void {
    if (this.speechTimer <= 0) return;
    const width = this.speech.offsetWidth;
    const height = this.speech.offsetHeight;
    const margin = 14;
    const maxX = window.innerWidth - width - margin;
    const maxY = window.innerHeight - height - margin - 60;
    let left = x - width / 2;
    let top = y - height - 16;
    if (!ahead) {
      // Somewhere behind: park it at the bottom edge, on the side they are on.
      left = x < window.innerWidth / 2 ? margin : maxX;
      top = maxY;
    }
    const clampedX = Math.min(Math.max(left, margin), Math.max(margin, maxX));
    let clampedY = Math.min(Math.max(top, margin + 50), Math.max(margin, maxY));
    if (this.toast.dataset.show === "true") {
      // A tick on the list is often what they are shouting about: the words go under it, not across it.
      const card = this.toast.getBoundingClientRect();
      const gap = 10;
      const across = clampedX < card.right + gap && clampedX + width > card.left - gap;
      const down = clampedY < card.bottom + gap && clampedY + height > card.top - gap;
      if (across && down) clampedY = Math.min(card.bottom + gap, Math.max(margin, maxY));
    }
    this.speech.dataset.edge = String(!ahead || Math.abs(clampedX - left) > 4 || Math.abs(clampedY - top) > 4);
    this.speech.style.transform = `translate(${Math.round(clampedX)}px, ${Math.round(clampedY)}px)`;
  }

  update(dt: number): void {
    if (this.pawTimer > 0) {
      this.pawTimer -= dt;
      if (this.pawTimer <= 0) this.paw.dataset.show = "false";
    }
    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) this.speech.dataset.show = "false";
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0.4) this.toast.dataset.show = "false";
    }
    if (this.toastTimer <= 0 && this.toasts.length > 0 && this.playing) {
      const next = this.toasts.shift();
      if (next) {
        const mark = el("span", "mark", next.fresh ? "+" : "✓");
        const words = next.fresh ? el("span", "", next.text) : el("s", "", next.text);
        if (next.label) mark.textContent = "!";
        this.toast.replaceChildren(mark, words, el("small", "", next.label ?? (next.fresh ? "One more thing" : "Done")));
        this.toast.dataset.show = "true";
        this.toastTimer = 3.1;
      }
    }
  }

  // ---- screens ---------------------------------------------------------------------------------

  /** Shows or hides everything that belongs to play rather than to a menu. */
  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.prompts.hidden = !playing;
    this.refreshNote();
  }

  showTitle(): void {
    this.title.hidden = false;
    this.pause.hidden = true;
    this.end.hidden = true;
    this.setPlaying(false);
  }

  showPlay(): void {
    this.title.hidden = true;
    this.pause.hidden = true;
    this.end.hidden = true;
    this.setPlaying(true);
  }

  showPause(): void {
    this.pause.hidden = false;
    this.setPlaying(false);
  }

  showEnd(stats: DayStats): void {
    const minutes = Math.floor(stats.seconds / 60);
    const seconds = Math.floor(stats.seconds % 60);
    const rows: readonly (readonly [string, string])[] = [
      ["Time taken", `${minutes}:${String(seconds).padStart(2, "0")}`],
      ["Things knocked off things", String(stats.knocked)],
      ["Things broken", String(stats.broken)],
      ["Times shooed", String(stats.shooed)],
      ["Meows", String(stats.meows)],
      ...(stats.found && stats.found.total > 0 ? ([["And other things", `${stats.found.found} of ${stats.found.total}`]] as const) : []),
    ];
    this.endStats.replaceChildren(...rows.flatMap(([label, value]) => [el("span", "", label), el("b", "", value)]));
    this.end.hidden = false;
    this.setPlaying(false);
  }

  /** Stops everything animating, so that a screenshot shows things as they end up. */
  freeze(): void {
    this.root.classList.add("still");
  }

  /** True while a menu is up. */
  get busy(): boolean {
    return !this.playing;
  }

  dispose(): void {
    this.root.remove();
  }
}
