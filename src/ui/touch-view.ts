import type { TouchView } from "../game/input";

/**
 * What is drawn for the touch prototype (`?touch=1`): the stick under the
 * left thumb while it is down, a ring that tightens under a finger gathering
 * for a leap, and a few round chips for what has no gesture of its own. It
 * reads nothing itself; the chips only say what they are for
 * (`data-touch-action`) and `src/game/input.ts` does the rest.
 */
export class TouchOverlay {
  private readonly root: HTMLElement;
  private readonly ring: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly coil: HTMLElement;
  private readonly push: HTMLElement;
  private readonly aim: HTMLElement;

  constructor(parent: HTMLElement) {
    this.root = div("touch", parent);
    this.ring = div("touch-ring", this.root);
    this.knob = div("touch-knob", this.root);
    this.coil = div("touch-coil", this.root);
    this.push = div("touch-push", this.root);
    this.aim = div("touch-aim", this.root);
    // Top right, out of both thumbs' way and clear of the to-do note: menus go at the top.
    const tray = div("touch-corner", this.root);
    chip(tray, "meow", "Meow", "Meow");
    chip(tray, "sit", "Sit", "Sit, then lie down");
    chip(tray, "scratch", "Claws", "Scratch (hold)");
    chip(tray, "list", "☰", "To-do list");
    chip(tray, "pause", "II", "Pause");
    const style = document.createElement("style");
    style.textContent = CSS;
    document.head.append(style);
  }

  /** Brings the picture up to date; hidden altogether unless the game is being played. */
  update(view: TouchView, playing: boolean): void {
    this.root.hidden = !playing;
    if (!playing) return;
    const stick = view.stick;
    this.ring.hidden = this.knob.hidden = !stick;
    if (stick) {
      place(this.ring, stick.x, stick.y, stick.radius * 2);
      place(this.knob, stick.knobX, stick.knobY, stick.radius * 0.8);
      this.ring.dataset.gait = stick.gait;
    }
    const coil = view.coil;
    this.coil.hidden = !coil;
    // The ring closes in as the spring is wound: by the time it is shut the leap is as long as it gets.
    if (coil) place(this.coil, coil.x, coil.y, 150 - 90 * Math.min(1, Math.max(0, coil.seconds) / 0.9));
    // Dragged to aim: a dot under the finger, on a line back to where the leap was gathered.
    const aiming = coil && coil.aimX !== null && coil.aimY !== null;
    this.aim.hidden = !aiming;
    if (coil && aiming) {
      const dx = coil.aimX! - coil.x;
      const dy = coil.aimY! - coil.y;
      this.aim.style.width = `${Math.hypot(dx, dy)}px`;
      this.aim.style.transform = `translate(${coil.x}px, ${coil.y}px) rotate(${Math.atan2(dy, dx)}rad)`;
    }
    this.push.hidden = !view.push;
    if (view.push) place(this.push, view.push.x, view.push.y, 64);
  }
}

function div(className: string, parent: HTMLElement): HTMLElement {
  const node = document.createElement("div");
  node.className = className;
  parent.append(node);
  return node;
}

function chip(parent: HTMLElement, action: string, text: string, label: string): void {
  const node = document.createElement("button");
  node.className = "touch-chip";
  node.dataset.touchAction = action;
  node.textContent = text;
  node.setAttribute("aria-label", label);
  parent.append(node);
}

function place(node: HTMLElement, x: number, y: number, size: number): void {
  node.style.width = node.style.height = `${size}px`;
  node.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
}

const CSS = `
.touch { position: fixed; inset: 0; pointer-events: none; z-index: 5; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.touch[hidden], .touch [hidden] { display: none; }
.touch-ring, .touch-knob, .touch-coil, .touch-push { position: absolute; left: 0; top: 0; border-radius: 50%; }
.touch-ring { border: 2px solid rgba(253, 246, 231, 0.45); background: rgba(34, 25, 20, 0.18); transition: border-color 0.12s, box-shadow 0.12s; }
.touch-ring[data-gait="trot"] { border-color: rgba(253, 246, 231, 0.75); }
.touch-ring[data-gait="run"] { border-color: #f2a65a; box-shadow: 0 0 0 4px rgba(242, 166, 90, 0.25); }
.touch-ring[data-gait="creep"] { border-style: dashed; border-color: rgba(253, 246, 231, 0.6); background: rgba(34, 25, 20, 0.32); }
.touch-knob { background: rgba(253, 246, 231, 0.55); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25); }
.touch-coil { border: 3px solid rgba(242, 166, 90, 0.85); }
.touch-aim { position: absolute; left: 0; top: -1.5px; height: 3px; transform-origin: 0 50%; background: rgba(242, 166, 90, 0.85); border-radius: 2px; }
.touch-aim::after { content: ""; position: absolute; right: -9px; top: -7.5px; width: 18px; height: 18px; border-radius: 50%; background: #f2a65a; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3); }
.touch-push { border: 2px dotted rgba(253, 246, 231, 0.8); }
.touch-corner { position: absolute; top: max(10px, env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-right)); display: flex; gap: 8px; }
.touch-chip { pointer-events: auto; touch-action: none; min-width: 44px; height: 44px; padding: 0 12px; border: 0; border-radius: 22px;
  background: rgba(34, 25, 20, 0.6); color: #fdf6e7; font: 600 14px/1 "Avenir Next", "Segoe UI", system-ui, sans-serif; backdrop-filter: blur(6px); }
.touch-chip:active { background: rgba(217, 87, 63, 0.85); }
/* A phone held upright has no room for a row beside the to-do note: the chips go down the right edge instead. */
@media (max-width: 600px) {
  .touch-corner { flex-direction: column; align-items: flex-end; }
}
`;
