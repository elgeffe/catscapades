/**
 * Keyboard, mouse, gamepad and a touch screen, folded into one description
 * of what the player is asking for this frame. Nothing else in the game reads
 * a key or a finger.
 */

/**
 * Whether this screen can be touched at all, and whether a finger is the main
 * way in (a phone or a tablet, rather than a laptop that happens to have a
 * touch screen). `?touch=1` forces both on and `?touch=0` both off.
 */
export function detectTouch(param: string | null): { touch: boolean; touchFirst: boolean; mouseToo: boolean } {
  // Forced on, a desktop mouse plays the fingers' part, so that the touch controls can be tried without a phone.
  if (param === "1") return { touch: true, touchFirst: true, mouseToo: true };
  if (param === "0") return { touch: false, touchFirst: false, mouseToo: false };
  const media = (query: string): boolean => typeof matchMedia === "function" && matchMedia(query).matches;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 || "ontouchstart" in window || media("(any-pointer: coarse)");
  // An iPad says it is a Mac, but a Mac has no touch points; a phone's main pointer is coarse.
  const touchFirst = touch && (media("(pointer: coarse)") || !media("(any-pointer: fine)"));
  return { touch, touchFirst, mouseToo: false };
}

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
  /** True if the last thing touched was the screen itself. */
  touch: boolean;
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
    touch: false,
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

  /** The touch layer, on any screen that can be touched; null otherwise. */
  readonly touch: TouchControls | null;
  private usingTouch: boolean;

  /**
   * @param options.touch listen for fingers at all
   * @param options.touchFirst a finger is the main way in: prompts name gestures before anything is touched
   * @param options.mouseToo the mouse is taken for a finger (`?touch=1`, for trying it on a desktop)
   */
  constructor(private readonly element: HTMLElement, options: { touch?: boolean; touchFirst?: boolean; mouseToo?: boolean } = {}) {
    this.touch = options.touch ? new TouchControls(element, options.touchFirst ?? false, options.mouseToo ?? false) : null;
    this.usingTouch = Boolean(this.touch && options.touchFirst);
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
    // A finger on glass has no pointer to take, and a phone that grants the lock anyway would swallow every touch.
    // A laptop with a touch screen still takes the mouse when the mouse was what was used.
    if (this.touch && (this.touch.mouseToo || this.touch.lastPointer !== "mouse")) return;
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
    const touch = this.touch;
    if (touch) {
      const fingers = touch.poll(dt);
      if (fingers.any) {
        this.usingTouch = true;
        this.usingPad = false;
      } else if (state.any || this.usingPad) this.usingTouch = false;
      if (Math.hypot(fingers.moveX, fingers.moveY) > Math.hypot(moveX, moveY)) {
        moveX = fingers.moveX;
        moveY = fingers.moveY;
      }
      const scale = this.sensitivity / 0.0026;
      state.lookX += fingers.lookX * TOUCH_LOOK * scale;
      state.lookY -= fingers.lookY * TOUCH_LOOK * scale * flip;
      state.sprint ||= fingers.sprint;
      state.sneak ||= fingers.sneak;
      state.jump ||= fingers.jump;
      state.scratch ||= fingers.scratch;
      state.swipe ||= fingers.swipe;
      state.paw ||= fingers.paw;
      state.grab ||= fingers.grab;
      state.meow ||= fingers.meow;
      state.sit ||= fingers.sit;
      state.pause ||= fingers.pause;
      state.list ||= fingers.list;
      state.any ||= fingers.any;
    }
    state.moveX = moveX;
    state.moveY = moveY;
    state.gamepad = this.usingPad;
    state.touch = this.usingTouch && !this.usingPad;

    this.pressed.clear();
    this.mouseX = 0;
    this.mouseY = 0;
    this.wheel = 0;
    this.mousePressed = 0;
    return state;
  }
}

// ---- touch ---------------------------------------------------------------------------------------
//
// On whenever the screen can be touched (`?touch=0` turns it off, `?touch=1`
// forces it on); docs/TOUCH.md is the design. The left thumb is the cat's body: a stick that appears wherever
// it lands, walks, trots as it is pushed further, gallops when pushed out
// past its ring, and creeps if the thumb is rested a moment before it moves.
// The right hand is the cat's head and paws: drag to look, tap to swat,
// flick up to hop to the nearest thing, rest a finger to gather for a leap
// and let go to spring. A finger rested on the thing the cat could push lays
// a paw on it instead. Tap the cat and it meows; stroke it downwards and it
// sits, and again to lie down. Anything else is a chip on the screen.

/** Radians of camera turn per CSS pixel of finger travel, before the player's own look speed. */
const TOUCH_LOOK = 0.0058;
/** Further than this, in CSS pixels, and a finger is not tapping. */
const TAP_SLOP = 12;
/** Seconds a finger may stay down and still count as a tap. */
const TAP_TIME = 0.25;
/** Seconds a finger must rest before it is gathering for a leap (or laying a paw on something). */
const HOLD_TIME = 0.22;
/** Seconds a thumb must rest where it landed before the cat creeps. */
const CREEP_TIME = 0.28;
/** A thumb that has strayed further than this, CSS pixels, before it has rested long enough, walks. */
const CREEP_SLOP = 6;
/** How far up, and how fast, a stroke must go to be a flick. */
const FLICK_DISTANCE = 40;
const FLICK_TIME = 0.3;
/** How far down a stroke along the cat's back must go to sit it down. */
const STROKE_DISTANCE = 36;
/**
 * Stick deflection, as a share of its ring: below the first the cat walks
 * (the controller trots above 0.62 by itself); past the ring it gallops; and
 * further out still the ring is dragged along under the thumb.
 */
const DEAD = 0.12;
const GALLOP = 1.22;
const DRAG = 1.55;
/** CSS pixels a finger gathering for a leap must be dragged before it aims the leap. */
const AIM_DEAD = 16;
/** Share of the screen's width, from the left, where a new thumb becomes the stick. */
const LEFT_ZONE = 0.42;

/** What is under a finger, as the game sees it. */
export type TouchHit = "cat" | "thing" | null;

/** What a finger did, from where it went down to where it came up. */
export type Gesture = "tap" | "flick" | "stroke" | "none";

/**
 * Names a finger's whole movement once it has come up. `dy` is downwards, in
 * CSS pixels, as the screen counts it.
 */
export function classifyRelease(dx: number, dy: number, seconds: number): Gesture {
  const distance = Math.hypot(dx, dy);
  if (distance < TAP_SLOP && seconds < TAP_TIME) return "tap";
  if (seconds < FLICK_TIME && -dy > FLICK_DISTANCE && -dy > Math.abs(dx) * 1.5) return "flick";
  if (dy > STROKE_DISTANCE && dy > Math.abs(dx) * 1.2) return "stroke";
  return "none";
}

/** Gait the stick is asking for, from how far it is pushed (a share of its ring). */
export function stickGait(deflection: number, creeping: boolean): "none" | "creep" | "walk" | "trot" | "run" {
  if (deflection < DEAD) return "none";
  if (creeping) return "creep";
  if (deflection >= GALLOP) return "run";
  return deflection >= 0.62 ? "trot" : "walk";
}

type FingerKind = "stick" | "pending" | "look" | "coil" | "push" | "cat" | "button";
type PulseAction = "swipe" | "grab" | "meow" | "sit" | "pause" | "list" | "hop";
const PULSES: readonly PulseAction[] = ["swipe", "grab", "meow", "sit", "pause", "list", "hop"];

interface Finger {
  kind: FingerKind;
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** Where it was when look was last read. */
  lastX: number;
  lastY: number;
  time: number;
  /** For the stick: where its ring is, and whether it is creeping. */
  baseX: number;
  baseY: number;
  creep: boolean;
  /** Has wandered off where it landed, so it is not resting there to creep. Decided as it moves, not by the frame. */
  wandered: boolean;
  gait: ReturnType<typeof stickGait>;
  /** For a chip: what it does. */
  action: string;
}

/** What the touch overlay needs to draw, in CSS pixels. Read-only outside this file. */
export interface TouchView {
  stick: { x: number; y: number; knobX: number; knobY: number; radius: number; gait: ReturnType<typeof stickGait> } | null;
  /** A finger gathering for a leap, and for how long it has been; `aimX`/`aimY` is where it has been dragged to aim, if it has. */
  coil: { x: number; y: number; seconds: number; aimX: number | null; aimY: number | null } | null;
  push: { x: number; y: number } | null;
}

interface TouchFrame {
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  sprint: boolean;
  sneak: boolean;
  jump: boolean;
  scratch: boolean;
  swipe: boolean;
  paw: boolean;
  grab: boolean;
  meow: boolean;
  sit: boolean;
  pause: boolean;
  list: boolean;
  any: boolean;
}

/** A short buzz, where the browser has one (Chromium on Android); nothing at all elsewhere. */
function buzz(ms: number): void {
  try {
    if (typeof navigator.vibrate === "function") navigator.vibrate(ms);
  } catch {
    // Not allowed yet (no gesture), or not here at all: feel is a bonus, never a requirement.
  }
}

/**
 * When a pointer event happened, on the same clock as `performance.now()`. It
 * is that already in every current browser, but older WebKit counted from
 * 1970, and a finger that seems to have gone down decades ago never rests or
 * gathers for a leap: anything far off is taken as now instead.
 */
function stamp(event: Event): number {
  const now = performance.now();
  const at = event.timeStamp;
  return Number.isFinite(at) && at > 0 && Math.abs(now - at) < 10_000 ? at / 1000 : now / 1000;
}

export class TouchControls {
  /** Asked what lies under a point on the screen; set by whoever knows where the cat is. */
  hit: ((x: number, y: number) => TouchHit) | null = null;
  /** What last went down anywhere on the page: a mouse, a finger or a pen. */
  lastPointer: string;
  readonly view: TouchView = { stick: null, coil: null, push: null };
  private readonly fingers = new Map<number, Finger>();
  private readonly pulses = new Set<PulseAction>();
  private touched = false;
  private readonly frame: TouchFrame = {
    moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, sneak: false, jump: false, scratch: false,
    swipe: false, paw: false, grab: false, meow: false, sit: false, pause: false, list: false, any: false,
  };

  constructor(private readonly element: HTMLElement, touchFirst: boolean, readonly mouseToo = false) {
    this.lastPointer = touchFirst ? "touch" : "mouse";
    element.style.touchAction = "none";
    window.addEventListener("pointerdown", (event) => this.down(event), { passive: false });
    window.addEventListener("pointermove", (event) => this.move(event), { passive: false });
    window.addEventListener("pointerup", (event) => this.up(event, false));
    window.addEventListener("pointercancel", (event) => this.up(event, true));
    window.addEventListener("blur", () => this.fingers.clear());
    // iOS opens a magnifier and a callout on a long press unless told not to.
    element.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
    // And on a prompt or a chip held down to swat or scratch: no text selection, no magnifier, no callout.
    window.addEventListener("touchstart", (event) => {
      if (event.target instanceof Element && event.target.closest("[data-touch-action]")) event.preventDefault();
    }, { passive: false });
  }

  private down(event: PointerEvent): void {
    this.lastPointer = event.pointerType || "touch";
    // A mouse on a touch screen laptop (or an iPad's trackpad) is the mouse's business, not a finger's.
    if (event.pointerType === "mouse" && !this.mouseToo) return;
    const target = event.target instanceof Element ? event.target : null;
    const chip = target?.closest<HTMLElement>("[data-touch-action]") ?? null;
    // Menus, sliders and the name field are left to the page.
    if (!chip && target !== this.element) return;
    event.preventDefault();
    this.touched = true;
    // When it happened, not when it was heard: on a busy frame the two can be a tenth of a second apart, and a tap would be lost.
    const now = stamp(event);
    const finger: Finger = {
      kind: "pending", x0: event.clientX, y0: event.clientY, x: event.clientX, y: event.clientY,
      lastX: event.clientX, lastY: event.clientY, time: now, baseX: event.clientX, baseY: event.clientY,
      creep: false, wandered: false, gait: "none", action: "",
    };
    if (chip) {
      finger.kind = "button";
      finger.action = chip.dataset.touchAction ?? "";
      if ((PULSES as readonly string[]).includes(finger.action)) this.pulses.add(finger.action as PulseAction);
      if (finger.action === "swipe") this.pulses.add("swipe");
    } else if (event.clientX < window.innerWidth * LEFT_ZONE && ![...this.fingers.values()].some((other) => other.kind === "stick")) {
      finger.kind = "stick";
    } else if (this.hit?.(event.clientX, event.clientY) === "cat") {
      finger.kind = "cat";
    }
    this.fingers.set(event.pointerId, finger);
    try {
      this.element.setPointerCapture?.(event.pointerId);
    } catch {
      // A chip's finger is not the canvas's to capture; it is followed through the window all the same.
    }
  }

  private move(event: PointerEvent): void {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    event.preventDefault();
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (Math.hypot(finger.x - finger.x0, finger.y - finger.y0) > CREEP_SLOP) finger.wandered = true;
    if (finger.kind !== "pending") return;
    const dx = finger.x - finger.x0;
    const dy = finger.y - finger.y0;
    if (Math.hypot(dx, dy) < TAP_SLOP) return;
    // A quick stroke upwards may yet be a flick: hold off turning the camera until it plainly is not.
    const age = stamp(event) - finger.time;
    if (-dy > Math.abs(dx) * 1.5 && age < 0.15) return;
    finger.kind = "look";
    finger.lastX = finger.x0;
    finger.lastY = finger.y0;
  }

  private up(event: PointerEvent, cancelled: boolean): void {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    this.fingers.delete(event.pointerId);
    if (cancelled) return;
    const seconds = stamp(event) - finger.time;
    const gesture = classifyRelease(finger.x - finger.x0, finger.y - finger.y0, seconds);
    if (finger.kind === "pending") {
      if (gesture === "tap") this.pulses.add("swipe");
      else if (gesture === "flick") {
        this.pulses.add("hop");
        buzz(12);
      }
    } else if (finger.kind === "cat") {
      if (gesture === "tap") this.pulses.add("meow");
      else if (gesture === "stroke") this.pulses.add("sit");
      else if (gesture === "flick") this.pulses.add("hop");
    } else if (finger.kind === "coil") {
      buzz(16);
    }
  }

  /** Everything the fingers have asked for since the last call. */
  poll(_dt: number): TouchFrame {
    const frame = this.frame;
    const now = performance.now() / 1000;
    frame.moveX = 0;
    frame.moveY = 0;
    frame.lookX = 0;
    frame.lookY = 0;
    frame.sprint = false;
    frame.sneak = false;
    frame.jump = false;
    frame.scratch = false;
    frame.paw = false;
    this.view.stick = null;
    this.view.coil = null;
    this.view.push = null;
    const radius = clampNumber(Math.min(window.innerWidth, window.innerHeight) * 0.13, 46, 72);
    let aimX = 0;
    let aimY = 0;

    for (const finger of this.fingers.values()) {
      const age = now - finger.time;
      const still = Math.hypot(finger.x - finger.x0, finger.y - finger.y0) < TAP_SLOP;
      switch (finger.kind) {
        case "stick": {
          if (!finger.creep && !finger.wandered && age > CREEP_TIME) {
            finger.creep = true;
            buzz(6);
          }
          let dx = finger.x - finger.baseX;
          let dy = finger.y - finger.baseY;
          let deflection = Math.hypot(dx, dy) / radius;
          if (deflection > DRAG) {
            // Pushed well out past the ring: bring the ring along, so the thumb is never left stranded.
            const pull = (deflection - DRAG) * radius;
            finger.baseX += (dx / Math.hypot(dx, dy)) * pull;
            finger.baseY += (dy / Math.hypot(dx, dy)) * pull;
            dx = finger.x - finger.baseX;
            dy = finger.y - finger.baseY;
            deflection = DRAG;
          }
          const gait = stickGait(deflection, finger.creep);
          if (gait !== finger.gait && gait !== "none" && finger.gait !== "none") buzz(gait === "run" ? 14 : 7);
          finger.gait = gait;
          if (gait !== "none") {
            const length = Math.min(1, deflection);
            const scale = (length * radius) / Math.max(1e-6, Math.hypot(dx, dy));
            // Past the dead zone the cat goes at once: there is no creeping up on a walk.
            const eased = (Math.max(0, length - DEAD) / (1 - DEAD)) / Math.max(1e-6, length);
            frame.moveX = dx * scale / radius * eased;
            frame.moveY = -dy * scale / radius * eased;
            frame.sprint = gait === "run";
            frame.sneak = gait === "creep";
          } else frame.sneak = finger.creep;
          const knob = Math.min(1.12, deflection) * radius / Math.max(1e-6, Math.hypot(dx, dy));
          this.view.stick = { x: finger.baseX, y: finger.baseY, knobX: finger.baseX + dx * knob, knobY: finger.baseY + dy * knob, radius, gait };
          break;
        }
        case "pending":
          if (still && age > HOLD_TIME) {
            if (this.hit?.(finger.x0, finger.y0) === "thing") {
              finger.kind = "push";
              this.pulses.add("swipe");
            } else {
              finger.kind = "coil";
              buzz(10);
            }
          }
          break;
        case "look":
          frame.lookX += finger.x - finger.lastX;
          frame.lookY += finger.y - finger.lastY;
          finger.lastX = finger.x;
          finger.lastY = finger.y;
          break;
        case "coil": {
          frame.jump = true;
          // Drag the same finger to aim: up is away from the camera, as on the stick. The leap only
          // takes its direction from it, the cat stays where it is while it gathers.
          const dx = finger.x - finger.x0;
          const dy = finger.y - finger.y0;
          const length = Math.hypot(dx, dy);
          const aiming = length > AIM_DEAD;
          if (aiming) {
            aimX = dx / length;
            aimY = -dy / length;
          }
          this.view.coil = { x: finger.x0, y: finger.y0, seconds: age - HOLD_TIME, aimX: aiming ? finger.x : null, aimY: aiming ? finger.y : null };
          break;
        }
        case "push":
          frame.paw = true;
          this.view.push = { x: finger.x0, y: finger.y0 };
          break;
        case "button":
          if (finger.action === "jump") frame.jump = true;
          else if (finger.action === "scratch") frame.scratch = true;
          else if (finger.action === "swipe") frame.paw = true;
          else if (finger.action === "run") frame.sprint = true;
          break;
        case "cat":
          break;
      }
    }

    // A leap being aimed by its own finger goes where that finger says, whatever the thumb is doing.
    if (aimX !== 0 || aimY !== 0) {
      frame.moveX = aimX;
      frame.moveY = aimY;
      frame.sprint = false;
      frame.sneak = false;
    }

    frame.swipe = this.pulses.has("swipe");
    if (frame.swipe) frame.paw = true;
    frame.grab = this.pulses.has("grab");
    frame.meow = this.pulses.has("meow");
    frame.sit = this.pulses.has("sit");
    frame.pause = this.pulses.has("pause");
    frame.list = this.pulses.has("list");
    // A hop is the jump button down for one frame and up the next: a tap, to the nearest thing ahead.
    if (this.pulses.has("hop")) frame.jump = true;
    frame.any = this.touched;
    this.touched = false;
    this.pulses.clear();
    return frame;
  }
}

function clampNumber(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
