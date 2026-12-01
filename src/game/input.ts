/**
 * Keyboard, mouse and gamepad, folded into one description of what the
 * player is asking for this frame. Nothing else in the game reads a key.
 */

export interface InputState {
  /** Left stick or WASD: x to the right, y forwards, length 0..1. */
  moveX: number;
  moveY: number;
  /** Camera turn this frame, radians: x to the right, y up. */
  lookX: number;
  lookY: number;
  /** Camera distance change this frame, metres. */
  zoom: number;
  sprint: boolean;
  sneak: boolean;
  jump: boolean;
  scratch: boolean;
  /** Held: make the cat big; and held: shut its eyes slowly. */
  puff: boolean;
  blink: boolean;
  /** The swat button, for as long as it is held. */
  paw: boolean;
  /** These are true only on the frame the button goes down. */
  swipe: boolean;
  grab: boolean;
  meow: boolean;
  sit: boolean;
  pause: boolean;
  list: boolean;
  /** Anything at all was pressed this frame. */
  any: boolean;
  /** True if the last thing touched was a gamepad. */
  gamepad: boolean;
}

export function createInputState(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    lookX: 0,
    lookY: 0,
    zoom: 0,
    sprint: false,
    sneak: false,
    jump: false,
    scratch: false,
    puff: false,
    blink: false,
    paw: false,
    swipe: false,
    grab: false,
    meow: false,
    sit: false,
    pause: false,
    list: false,
    any: false,
    gamepad: false,
  };
}

const KEYS = {
  forward: ["KeyW", "ArrowUp"],
  back: ["KeyS", "ArrowDown"],
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  sprint: ["ShiftLeft", "ShiftRight"],
  sneak: ["ControlLeft", "ControlRight", "KeyC"],
  jump: ["Space"],
  swipe: ["KeyE"],
  grab: ["KeyF"],
  meow: ["KeyQ"],
  sit: ["KeyZ", "KeyX"],
  scratch: ["KeyR"],
  puff: ["KeyG"],
  blink: ["KeyB"],
  pause: ["Escape", "KeyP"],
  list: ["Tab"],
} as const;

type Action = keyof typeof KEYS;

const PAD = { jump: 0, grab: 1, swipe: 2, meow: 3, puff: 4, scratch: 5, blink: 12, sneak: 6, sprint: 7, list: 8, pause: 9, sit: 13 } as const;

export class Input {
  /** Radians of camera turn per pixel of mouse travel. */
  sensitivity = 0.0026;
  invertY = false;
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private wheel = 0;
  private mouseButtons = 0;
  private mousePressed = 0;
  private padPrevious: boolean[] = [];
  private usingPad = false;
  private readonly state: InputState = createInputState();

  constructor(private readonly element: HTMLElement) {
    window.addEventListener("keydown", (event) => {
      if (event.code === "Tab" || event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
      if (!event.repeat) this.pressed.add(event.code);
      this.down.add(event.code);
      this.usingPad = false;
    });
    window.addEventListener("keyup", (event) => this.down.delete(event.code));
    window.addEventListener("blur", () => {
      this.down.clear();
      this.mouseButtons = 0;
    });
    element.addEventListener("mousedown", (event) => {
      this.mouseButtons |= 1 << event.button;
      // The first click only takes the pointer; it is not a swipe.
      if (this.locked) this.mousePressed |= 1 << event.button;
      this.usingPad = false;
    });
    window.addEventListener("mouseup", (event) => {
      this.mouseButtons &= ~(1 << event.button);
    });
    window.addEventListener("mousemove", (event) => {
      if (!this.locked) return;
      this.mouseX += event.movementX;
      this.mouseY += event.movementY;
    });
    element.addEventListener("wheel", (event) => {
      this.wheel += Math.sign(event.deltaY);
      event.preventDefault();
    }, { passive: false });
    element.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  get locked(): boolean {
    return document.pointerLockElement === this.element;
  }

  lock(): void {
    if (this.locked || typeof this.element.requestPointerLock !== "function") return;
    // Browsers may refuse (no click yet, or an embedded frame): the game still plays without the mouse.
    const asked: unknown = this.element.requestPointerLock();
    if (asked instanceof Promise) asked.catch(() => undefined);
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  private held(action: Action): boolean {
    return KEYS[action].some((code) => this.down.has(code));
  }

  private tapped(action: Action): boolean {
    return KEYS[action].some((code) => this.pressed.has(code));
  }

  /** Reads everything that has happened since the last call. */
  poll(dt: number): InputState {
    const state = this.state;
    let moveX = (this.held("right") ? 1 : 0) - (this.held("left") ? 1 : 0);
    let moveY = (this.held("forward") ? 1 : 0) - (this.held("back") ? 1 : 0);
    const length = Math.hypot(moveX, moveY);
    if (length > 1) {
      moveX /= length;
      moveY /= length;
    }
    const flip = this.invertY ? -1 : 1;
    state.lookX = this.mouseX * this.sensitivity;
    state.lookY = -this.mouseY * this.sensitivity * flip;
    state.zoom = this.wheel * 0.14;
    state.sprint = this.held("sprint");
    state.sneak = this.held("sneak");
    state.jump = this.held("jump");
    state.scratch = this.held("scratch");
    state.puff = this.held("puff");
    state.blink = this.held("blink");
    state.swipe = this.tapped("swipe") || (this.mousePressed & 1) !== 0;
    state.paw = this.held("swipe") || (this.locked && (this.mouseButtons & 1) !== 0);
    state.grab = this.tapped("grab") || (this.mousePressed & 4) !== 0;
    state.meow = this.tapped("meow");
    state.sit = this.tapped("sit");
    state.pause = this.tapped("pause");
    state.list = this.tapped("list");
    state.any = this.pressed.size > 0 || this.mousePressed !== 0;

    const pad = typeof navigator.getGamepads === "function" ? [...navigator.getGamepads()].find((candidate) => candidate && candidate.connected) : null;
    if (pad) {
      const dead = (value: number): number => {
        const magnitude = Math.abs(value);
        return magnitude < 0.16 ? 0 : (Math.sign(value) * (magnitude - 0.16)) / 0.84;
      };
      const lx = dead(pad.axes[0] ?? 0);
      const ly = -dead(pad.axes[1] ?? 0);
      const rx = dead(pad.axes[2] ?? 0);
      const ry = -dead(pad.axes[3] ?? 0);
      const button = (index: number): boolean => (pad.buttons[index]?.value ?? 0) > 0.35;
      const tap = (index: number): boolean => button(index) && !(this.padPrevious[index] ?? false);
      if (Math.hypot(lx, ly) > 0.05 || Math.hypot(rx, ry) > 0.05 || pad.buttons.some((b) => b.pressed)) this.usingPad = true;
      if (Math.hypot(lx, ly) > Math.hypot(moveX, moveY)) {
        moveX = lx;
        moveY = ly;
      }
      state.lookX += rx * Math.abs(rx) * 2.8 * dt;
      state.lookY += ry * Math.abs(ry) * 1.9 * dt * flip;
      state.sprint ||= button(PAD.sprint);
      state.sneak ||= button(PAD.sneak);
      state.jump ||= button(PAD.jump);
      state.scratch ||= button(PAD.scratch);
      state.puff ||= button(PAD.puff);
      state.blink ||= button(PAD.blink);
      state.swipe ||= tap(PAD.swipe);
      state.paw ||= button(PAD.swipe);
      state.grab ||= tap(PAD.grab);
      state.meow ||= tap(PAD.meow);
      state.sit ||= tap(PAD.sit);
      state.pause ||= tap(PAD.pause);
      state.list ||= tap(PAD.list);
      state.any ||= pad.buttons.some((b, index) => b.pressed && !(this.padPrevious[index] ?? false));
      this.padPrevious = pad.buttons.map((b) => b.value > 0.35);
    }
    state.moveX = moveX;
    state.moveY = moveY;
    state.gamepad = this.usingPad;

    this.pressed.clear();
    this.mouseX = 0;
    this.mouseY = 0;
    this.wheel = 0;
    this.mousePressed = 0;
    return state;
  }
}
