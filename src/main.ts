import * as THREE from "three";
import { GameAudio } from "./audio/audio";
import { MAX_CHONK } from "./cat/anatomy";
import { coatById, COATS } from "./cat/coat";
import { createCommand } from "./cat/controller";
import { Game } from "./game/game";
import { createInputState, detectTouch, Input } from "./game/input";
import { Script } from "./game/script";
import { finished } from "./game/progress";
import { beginPlace, emptyRecord, settleChoices } from "./game/record";
import { currentBasket, loadSaves, storeSaves } from "./game/saves";
import { loadSettings, saveSettings } from "./game/settings";
import { STORY } from "./game/story";
import { Hud, preferTouch, type Prompt } from "./ui/hud";
import { TouchOverlay } from "./ui/touch-view";
import { isLevelId, type LevelId } from "./world/levels";

/**
 * Start-up, and the loop that runs the game.
 *
 *   index.html                     the game, wherever the player had got to
 *   index.html?level=<place>       tutorial, flat, garden, street, market, rooftops, night, pound, campsite, high or home,
 *                                  whether or not it has been reached
 *   index.html?choose=<line:way,…> as if earlier places had gone that way: warden:keys|torch|net, pound:dog|parrot|rabbits,
 *                                  fox:shut|fed, keepsake:cone|feather|glove|ribbon|nothing (see game/record.ts)
 *   index.html?shot=1&...          one frame, for automated screenshots:
 *     skip=<seconds>               let this much of the day go by first, cat asleep where it lay
 *     at=x,y,z,yaw°                where the cat starts
 *     fly=x,y,z                    where the fly is sitting, and stays
 *     put=kind:x,y,z,yaw°          one of those things, somewhere else: as often as wanted
 *     drive=<script>               what it does first (see game/script.ts)
 *     t=<seconds>                  how long to let things settle afterwards
 *     cam=x,y,z&look=x,y,z&fov=    a fixed camera instead of the one that follows
 *     orbit=yaw°,pitch°,distance   where the following camera sits
 *     hud=play|title|pause|end     draw the heads-up display as well
 *     list=0                       with the to-do list folded away, as Tab leaves it
 *     level=<place>                which place: the flat, if left out
 *     q=low|medium|high  coat=  chonk=  shells=
 *   index.html?touch=1|0           touch controls forced on or off (docs/TOUCH.md); they are on by themselves on a touch screen
 */

declare global {
  interface Window {
    __ready?: boolean;
    __info?: unknown;
    __game?: Game;
    /** After a `shot=1` picture: plays on for this long, by the script if one is given, and draws the picture again. */
    __film?: (seconds: number, drive?: string) => void;
    /** The sound, for a meter to be hung on. */
    __audio?: GameAudio;
  }
}

const params = new URLSearchParams(location.search);
/** Whether fingers are listened for, and whether they are the main way in; set before any menu is drawn. */
const touchy = detectTouch(params.get("touch"));
preferTouch(touchy.touchFirst);
const number = (name: string, fallback: number): number => {
  const raw = params.get(name);
  return raw === null || raw === "" || Number.isNaN(Number(raw)) ? fallback : Number(raw);
};
const numbers = (name: string): number[] | null => {
  const raw = params.get(name);
  if (raw === null) return null;
  const values = raw.split(",").map(Number);
  return values.every((value) => Number.isFinite(value)) ? values : null;
};

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const loading = document.querySelector<HTMLElement>("#loading")!;
const loadingLabel = document.querySelector<HTMLElement>("#loading-label")!;
const capture = params.get("shot") === "1";
const coats = COATS.map((coat) => ({ id: coat.id, label: coat.label }));

function fail(error: unknown): void {
  console.error(error);
  loading.hidden = false;
  loadingLabel.textContent = `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
  window.__info = { error: String(error) };
  window.__ready = true;
}

async function boot(): Promise<void> {
  const settings = loadSettings();
  // Each basket has its own cat: what it is called and what it looks like go with it.
  const saves = loadSaves();
  let basket = currentBasket(saves);
  Object.assign(settings, basket.cat);
  // The address bar wins over what was saved, so that a link can show a particular cat.
  settings.quality = (["low", "medium", "high"] as const).find((name) => name === params.get("q")) ?? settings.quality;
  settings.coat = coatById(params.get("coat") ?? settings.coat).id;
  settings.chonk = Math.min(MAX_CHONK, Math.max(0, number("chonk", settings.chonk)));
  // A picture is of the flat unless it says otherwise; a game picks up where the player left off.
  const asked = params.get("level");
  let level: LevelId = isLevelId(asked) ? asked : capture ? "flat" : basket.level;
  // A place started from the top is started clean: only one carried on from a tick remembers which way its line went.
  if (!capture && !basket.checkpoints[level]) beginPlace(basket.record, level);
  // A link can say how the places before this one went, to try one way through it and then another.
  const chosen = params.get("choose");
  const shotRecord = emptyRecord();
  if (chosen) {
    settleChoices(basket.record, chosen);
    settleChoices(shotRecord, chosen);
  }
  const say = async (label: string): Promise<void> => {
    loadingLabel.textContent = label;
    // Let the page paint before the next slow thing.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  };
  let game = await Game.create(canvas, {
    record: capture ? shotRecord : basket.record,
    quality: settings.quality,
    coat: settings.coat,
    chonk: settings.chonk,
    level,
    shells: params.has("shells") ? number("shells", 24) : undefined,
    onProgress: say,
  });
  window.__game = game;
  loading.hidden = true;

  if (capture) {
    game.resize(window.innerWidth, window.innerHeight, 1);
    runCapture(game, level);
    return;
  }

  // The address is not to go on asking for the place that was asked for this time: from here the player goes where they like.
  if (asked !== null || chosen !== null) {
    const url = new URL(location.href);
    url.searchParams.delete("level");
    url.searchParams.delete("choose");
    history.replaceState(null, "", url);
  }

  // ---- the picture: as sharp as the machine can manage at a decent rate -------------------
  const ceiling = (): number => Math.min(window.devicePixelRatio, settings.quality === "low" ? 1 : 1.75);
  let sharpness = 1;
  const resize = (): void => game.resize(window.innerWidth, window.innerHeight, ceiling() * sharpness);
  window.addEventListener("resize", resize);

  /*
   * What lasts from one place to the next: the settings, the baskets, the
   * sound, the controls and the loop. What belongs to one place (the game,
   * its list on the screen, what is listened for) is set up by `enter`, and
   * `goTo` swaps one place for another without loading the page again.
   */
  let hud: Hud | null = null;
  /** Writes the baskets down; if the browser will not keep them, says so once and plays on. */
  let warned = false;
  const keep = (): boolean => {
    const kept = storeSaves(saves);
    if (!kept && !warned) {
      warned = true;
      hud?.notice("This browser is not keeping anything", "Play on: it lasts till the tab shuts");
    }
    return kept;
  };
  const audio = new GameAudio();
  window.__audio = audio;
  audio.setVolume(settings.volume);
  const input = new Input(canvas, touchy);
  const overlay = input.touch ? new TouchOverlay(document.body) : null;
  const BASE_SENSITIVITY = input.sensitivity;
  type Mode = "title" | "play" | "pause" | "end";
  let mode: Mode = "title";
  /** True while one place is being swapped for the next: nothing is moved or drawn meanwhile. */
  let entering = false;
  const applySettings = (): void => {
    input.sensitivity = BASE_SENSITIVITY * settings.sensitivity;
    input.invertY = settings.invertY;
    audio.setVolume(settings.volume);
    audio.setMusic(settings.music && mode !== "end");
  };
  applySettings();

  const catPoint = new THREE.Vector3();
  const humanPoint = new THREE.Vector3();
  // A cat that has a name is called by it when something has gone wrong, though not every time.
  let outbursts = 0;
  let ending = -1;
  let ended = false;
  let usingPad = false;

  const play = (): void => {
    if (mode === "title") game.followCat();
    mode = "play";
    hud?.showPlay();
    audio.start();
    audio.resume();
    // Back from the end of the day, the tune starts again; back from a pause, it was never stopped.
    audio.setMusic(settings.music);
    if (!usingPad) input.lock();
    canvas.focus();
  };
  const pause = (): void => {
    if (mode !== "play") return;
    mode = "pause";
    hud?.showPause();
    audio.suspend();
    input.unlock();
  };
  const finish = (): void => {
    mode = "end";
    ended = true;
    hud?.showEnd(game.day);
    // The day's last notes are the fanfare's, in a key of its own.
    audio.setMusic(false);
    audio.fanfare();
    input.unlock();
  };

  /** Sets up everything that belongs to the place `game` is of, and puts the title card up. */
  const enter = (): void => {
    window.__game = game;
    resize();
    // Carry on from the last tick here, if there was one: the room is tidy again, and the list as it was.
    const checkpoint = basket.checkpoints[level];
    if (checkpoint) game.resume(checkpoint);
    hud?.dispose();
    const here = new Hud(document.body, game.tasks.list, settings, coats, { level, reached: basket.reached }, {
      resumed: checkpoint ? game.tasks.tally : null,
      baskets: saves.baskets.map((cat) => (cat ? `${cat.cat.name || "No name yet"} · ${STORY[cat.level].title}` : null)),
      current: saves.current,
    });
    hud = here;
    keep();

    const simulation = game.simulation;
    simulation.listen(
      audio.listener({
        cat: () => simulation.cat.centre(catPoint),
        human: () => (simulation.human ? humanPoint.copy(simulation.human.position).setY(1.5) : null),
      }),
    );
    simulation.listen({
      says: (text, mood, where) => {
        // Only its own person knows what it is called.
        const named = !where && settings.name !== "" && (mood === "cross" || mood === "alarmed") && (outbursts++) % 2 === 0;
        here.speak(named ? `${settings.name}! ${text}` : text, mood);
      },
      rescue: () => here.blink(),
    });

    ending = -1;
    ended = false;
    const tasks = game.tasks;
    const place = level;
    tasks.onProgress = (task) => {
      here.progress(task);
      if (!task.done) return;
      audio.tick();
      // Every tick is a checkpoint.
      basket.checkpoints[place] = game.checkpoint();
      if (keep()) here.kept();
    };
    // What was already on the back of the page, carrying on.
    for (const find of tasks.finds) if (find.found) here.found(find, true);
    tasks.onFind = (find) => {
      here.found(find);
      audio.tick();
      const finds = (basket.record.finds[place] ??= []);
      if (!finds.includes(find.id)) finds.push(find.id);
      basket.checkpoints[place] = game.checkpoint();
      keep();
    };
    tasks.onFinished = () => {
      // Done is done, whatever happens next: the place after this one is open from now on, and there is no last tick to go back to.
      finished(basket, place);
      delete basket.checkpoints[place];
      keep();
      // Let the nap settle in before the curtain.
      ending = 3.2;
    };

    here.onStart = play;
    here.onResume = play;
    here.onRestart = () => {
      delete basket.checkpoints[place];
      keep();
      void goTo(place);
    };
    // The tick is already kept: building the place again from it is all there is to do.
    here.onLastTick = () => void goTo(place);
    here.onLevel = (to) => {
      basket.level = to;
      keep();
      void goTo(to);
    };
    here.onBasket = (index, empty) => {
      if (empty) saves.baskets[index] = null;
      else saves.current = index;
      // Another basket is another cat: its name, its coat and its build, and the place it had got to.
      basket = currentBasket(saves);
      Object.assign(settings, basket.cat);
      saveSettings(settings);
      game.setCoat(settings.coat);
      game.setChonk(settings.chonk);
      keep();
      void goTo(basket.level);
    };
    here.onSettings = (_settings, changed, settled) => {
      if (settled) {
        saveSettings(settings);
        basket.cat = { name: settings.name, coat: settings.coat, chonk: settings.chonk };
        keep();
      }
      // The cat is changed where it stands, and the picture as it is being drawn: nothing is started again.
      if (changed === "coat") game.setCoat(settings.coat);
      else if (changed === "chonk") game.setChonk(settings.chonk);
      else if (changed === "quality") {
        game.setQuality(settings.quality);
        resize();
      } else applySettings();
    };
    mode = "title";
    applySettings();
    here.showTitle();
    game.faceCat();
  };

  /** Leaves this place for `to` (or for this same place, from the top or from its last tick), without loading the page again. */
  const goTo = async (to: LevelId): Promise<void> => {
    if (entering) return;
    entering = true;
    input.unlock();
    audio.setPurr(0, 0);
    audio.setBuzz(null);
    loadingLabel.textContent = STORY[to].title;
    loading.hidden = false;
    hud?.dispose();
    hud = null;
    if (!basket.checkpoints[to]) beginPlace(basket.record, to);
    try {
      game = await game.goTo({ level: to, record: basket.record, onProgress: say });
    } catch (error) {
      fail(error);
      return;
    }
    level = to;
    enter();
    loading.hidden = true;
    entering = false;
  };

  enter();

  canvas.addEventListener("click", () => {
    if (mode === "play") input.lock();
  });
  document.addEventListener("pointerlockchange", () => {
    // Escape takes the pointer back before the page hears about the key: treat that as pause.
    if (!input.locked && mode === "play" && !usingPad) pause();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  });
  window.addEventListener("keydown", (event) => {
    // Not while a name is being typed: a cat may have a space in its name.
    if (event.target instanceof HTMLInputElement) return;
    if (mode === "title" && !entering && (event.code === "Enter" || event.code === "Space")) play();
  });

  // What lies under a finger: the cat (tap it to meow, stroke it to sit) or the thing it could push.
  const under = { x: 0, y: 0, ahead: false };
  const probe = new THREE.Vector3();
  if (input.touch) {
    input.touch.hit = (x, y) => {
      const size = Math.min(window.innerWidth, window.innerHeight);
      const near = (point: THREE.Vector3, radius: number): boolean => {
        game.project(point, window.innerWidth, window.innerHeight, under);
        return under.ahead && Math.hypot(under.x - x, under.y - y) < radius * size;
      };
      const thing = game.simulation.pushable;
      if (thing && near(thing.position, 0.09)) return "thing";
      return near(game.simulation.cat.centre(probe), 0.12) ? "cat" : null;
    };
  }

  const still = createInputState();
  const prompts: Prompt[] = [];
  const place = { x: 0, y: 0, ahead: false };
  const head = new THREE.Vector3();
  let last = performance.now();
  let average = 1 / 60;
  let slow = 0;
  let fast = 0;
  let settled = 0;

  const frame = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    const state = input.poll(dt);
    usingPad = state.gamepad;
    const shown = hud;
    if (entering || !shown) {
      requestAnimationFrame(frame);
      return;
    }

    // Give up sharpness before giving up smoothness, and take it back only when there is plenty to
    // spare. This comes before drawing: changing the size of the picture wipes it.
    if (mode === "play") {
      average += (dt - average) * 0.06;
      settled += dt;
      slow = average > 1 / 42 ? slow + dt : 0;
      fast = average < 1 / 57 ? fast + dt : 0;
      if (slow > 1.5 && sharpness > 0.5) {
        sharpness = Math.max(0.5, sharpness * 0.84);
        slow = 0;
        settled = 0;
        resize();
      } else if (fast > 8 && settled > 40 && sharpness < 1) {
        sharpness = Math.min(1, sharpness / 0.9);
        fast = 0;
        settled = 0;
        resize();
      }
    }

    if (mode === "title") {
      if (state.gamepad && (state.jump || state.pause)) play();
      else {
        game.drift(dt);
        game.update(dt, still);
      }
    } else if (mode === "play") {
      if (state.pause) pause();
      else {
        if (state.list) shown.toggleList();
        game.update(dt, state);
        if (ending > 0 && !ended) {
          ending -= dt;
          if (ending <= 0) finish();
        }
      }
    } else if (state.pause || (state.gamepad && state.jump)) {
      play();
    }

    if (mode === "play") {
      shown.setPrompts(game.prompts(prompts), state.gamepad ? "pad" : state.touch ? "touch" : "key");
      const simulation = game.simulation;
      const controller = simulation.controller;
      // Dozing off, the purr dies away to almost nothing; a yawn or a wash stops it.
      const settled = controller.leisure.asleep ? 0.2
        : controller.posture === "lie" ? 0.85
        : controller.eating > 0 ? 0.7
        : controller.posture === "sit" && controller.idle > 2 ? 0.45 : 0;
      // A hand on it brings it on at once, asleep or not.
      const content = controller.leisure.act !== "none" ? 0 : Math.max(settled, controller.bliss);
      audio.setPurr(controller.spooked > 0 ? 0 : content, simulation.cat.rig.pose.breath);
      const fly = simulation.fly;
      // Only a fly buzzes.
      audio.setBuzz(fly && fly.kind === "fly" && fly.state === "flying" ? fly.position : null, fly ? fly.velocity.length() : 0);
    } else {
      // Nothing is moving while a card is up, and a fly that hangs in one place is not a fly.
      audio.setBuzz(null);
    }
    if (game.speechPoint(head)) {
      game.project(head, window.innerWidth, window.innerHeight, place);
      shown.placeSpeech(place.x, place.y, place.ahead);
    }
    shown.update(dt);
    // The stick and the corner chips only while fingers are what is being used: not over a laptop's mouse.
    if (overlay && input.touch) overlay.update(input.touch.view, mode === "play" && state.touch);
    audio.listen(game.graphics.camera);
    game.render();

    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__ready = true;
}

function runCapture(game: Game, level: LevelId): void {
  const simulation = game.simulation;
  const cat = simulation.cat;
  // The human's day goes by at its own pace: this is how to get a picture of the middle of it.
  const idle = createCommand();
  for (let skip = number("skip", 0); skip > 0; skip -= 1 / 60) simulation.step(1 / 60, idle);
  const at = numbers("at");
  if (at && at.length >= 3) simulation.teleport(new THREE.Vector3(at[0], at[1], at[2]), ((at[3] ?? 0) * Math.PI) / 180);
  const sat = numbers("fly");
  if (sat && sat.length >= 3) simulation.fly?.perchAt(new THREE.Vector3(sat[0], sat[1], sat[2]), 3600);
  for (const entry of params.getAll("put")) {
    // The first of that kind that has not been moved already.
    const [kind, where] = entry.split(":");
    const place = (where ?? "").split(",").map(Number);
    const prop = simulation.props.all.find((candidate) => candidate.kind === kind && !candidate.disturbed);
    if (!prop || place.length < 3 || !place.every((value) => Number.isFinite(value))) throw new Error(`Cannot put "${entry}".`);
    simulation.props.place(prop, new THREE.Vector3(place[0], place[1], place[2]), ((place[3] ?? 0) * Math.PI) / 180);
    prop.disturbed = true;
  }
  const centre = cat.centre(new THREE.Vector3());
  const orbit = numbers("orbit");
  game.camera.snap(centre, cat.locomotion.yaw);
  if (orbit) {
    game.camera.yaw = ((orbit[0] ?? 0) * Math.PI) / 180;
    game.camera.pitch = ((orbit[1] ?? 17) * Math.PI) / 180;
    game.camera.distance = orbit[2] ?? 1.55;
    game.camera.snap(centre, game.camera.yaw);
    game.camera.hands = orbit.length > 3 ? 10 : 0;
  }

  const screen = params.get("hud");
  const hud = screen ? new Hud(document.body, game.tasks.list, loadSettings(), coats, { level, reached: number("reached", 3) }) : null;
  if (hud) {
    simulation.listen({ says: (text, mood) => hud.speak(text, mood) });
    game.tasks.onProgress = (task) => hud.progress(task);
    game.tasks.onFind = (find) => hud.found(find);
    hud.freeze();
    hud.showPlay();
    if (params.get("list") === "0") hud.toggleList();
  }

  const STEP = 1 / 60;
  const script = new Script(params.get("drive") ?? "");
  const settle = number("t", 0.5);
  let remaining = script.duration + settle;
  while (remaining > 0) {
    cat.centre(centre);
    const command = script.advance(STEP, { x: centre.x, z: centre.z, yaw: cat.locomotion.yaw });
    if (orbit && orbit.length <= 3) game.camera.hands = 0;
    game.advance(STEP, command);
    hud?.update(STEP);
    remaining -= STEP;
  }
  const cam = numbers("cam");
  const look = numbers("look");
  if (cam && cam.length === 3) {
    const camera = game.graphics.camera;
    camera.position.set(cam[0]!, cam[1]!, cam[2]!);
    if (look && look.length === 3) camera.lookAt(look[0]!, look[1]!, look[2]!);
    else camera.lookAt(cat.centre(centre));
    camera.fov = number("fov", camera.fov);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  if (hud) {
    hud.setPrompts(game.prompts([]), params.get("pad") === "1" ? "pad" : touchy.touchFirst ? "touch" : "key");
    const head = new THREE.Vector3();
    const place = { x: 0, y: 0, ahead: false };
    if (game.speechPoint(head)) {
      game.project(head, window.innerWidth, window.innerHeight, place);
      hud.placeSpeech(place.x, place.y, place.ahead);
    }
    if (screen === "title") {
      hud.showTitle();
      game.faceCat();
      game.present(0);
    } else if (screen === "pause") hud.showPause();
    else if (screen === "end") hud.showEnd(game.day);
  }
  game.render();
  const round = (value: number): number => Number(value.toFixed(3));
  cat.centre(centre);
  const human = simulation.human;
  window.__info = {
    cat: centre.toArray().map(round),
    yaw: round((cat.locomotion.yaw * 180) / Math.PI),
    gait: cat.locomotion.gait,
    posture: simulation.controller.posture,
    carrying: simulation.carried?.kind ?? null,
    focus: simulation.focus?.kind ?? null,
    human: human ? { at: [round(human.position.x), round(human.position.z)], doing: human.activity.kind, mood: human.mood } : null,
    fly: simulation.fly ? { at: simulation.fly.position.toArray().map(round), state: simulation.fly.state } : null,
    dot: simulation.dot.on ? { at: simulation.dot.position.toArray().map(round), pounced: simulation.dot.pounced } : null,
    tasks: game.tasks.list.filter((task) => task.done).map((task) => task.id),
    time: round(simulation.time),
    drawCalls: game.graphics.renderer.info.render.calls,
    triangles: game.graphics.renderer.info.render.triangles,
  };
  // For filming what comes next, a stretch at a time, with the cat doing whatever the script given says.
  let reel = new Script("");
  window.__film = (seconds, drive) => {
    if (drive !== undefined) reel = new Script(drive);
    const { position, quaternion } = game.graphics.camera;
    const from = position.clone();
    const turned = quaternion.clone();
    for (let left = seconds; left > 1e-6; left -= STEP) {
      cat.centre(centre);
      game.advance(STEP, reel.advance(STEP, { x: centre.x, z: centre.z, yaw: cat.locomotion.yaw }));
    }
    if (cam && cam.length === 3) {
      position.copy(from);
      quaternion.copy(turned);
      game.graphics.camera.fov = number("fov", 40);
      game.graphics.camera.updateProjectionMatrix();
      game.graphics.camera.updateMatrixWorld();
    }
    game.render();
  };
  window.__ready = true;
}

boot().catch(fail);
