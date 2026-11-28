import * as THREE from "three";
import { Game } from "./game/game";
import type { Quality } from "./game/graphics";
import { Input } from "./game/input";
import { Script } from "./game/script";

/**
 * Start-up.
 *
 *   index.html                     the game
 *   index.html?shot=1&...          one frame, for automated screenshots:
 *     at=x,y,z,yaw°                where the cat starts
 *     drive=<script>               what it does first (see game/script.ts)
 *     t=<seconds>                  how long to let things settle afterwards
 *     cam=x,y,z&look=x,y,z&fov=    a fixed camera instead of the one that follows
 *     orbit=yaw°,pitch°,distance   where the following camera sits
 *     q=low|medium|high  coat=  chonk=  shells=
 */

declare global {
  interface Window {
    __ready?: boolean;
    __info?: unknown;
    __game?: Game;
  }
}

const params = new URLSearchParams(location.search);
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

function fail(error: unknown): void {
  console.error(error);
  loading.hidden = false;
  loadingLabel.textContent = `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
  window.__info = { error: String(error) };
  window.__ready = true;
}

async function boot(): Promise<void> {
  const quality = (["low", "medium", "high"] as const).find((name) => name === params.get("q")) ?? ("high" satisfies Quality);
  const game = await Game.create(canvas, {
    quality,
    coat: params.get("coat") ?? "tabby",
    chonk: number("chonk", 0.35),
    shells: params.has("shells") ? number("shells", 24) : undefined,
    onProgress: async (label) => {
      loadingLabel.textContent = label;
      // Let the page paint before the next slow thing.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    },
  });
  window.__game = game;
  const resize = (): void => game.resize(window.innerWidth, window.innerHeight, capture ? 1 : Math.min(window.devicePixelRatio, quality === "low" ? 1 : 1.75));
  resize();
  window.addEventListener("resize", resize);
  loading.hidden = true;

  if (capture) {
    runCapture(game);
    return;
  }

  const input = new Input(canvas);
  canvas.addEventListener("click", () => input.lock());
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
    last = now;
    game.update(dt, input.poll(dt));
    game.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__ready = true;
}

function runCapture(game: Game): void {
  const simulation = game.simulation;
  const cat = simulation.cat;
  const at = numbers("at");
  if (at && at.length >= 3) simulation.teleport(new THREE.Vector3(at[0], at[1], at[2]), ((at[3] ?? 0) * Math.PI) / 180);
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
  const STEP = 1 / 60;
  const script = new Script(params.get("drive") ?? "");
  const settle = number("t", 0.5);
  let remaining = script.duration + settle;
  while (remaining > 0) {
    cat.centre(centre);
    const command = script.advance(STEP, { x: centre.x, z: centre.z, yaw: cat.locomotion.yaw });
    if (orbit && orbit.length <= 3) game.camera.hands = 0;
    game.advance(STEP, command);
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
  }
  game.render();
  const round = (value: number): number => Number(value.toFixed(3));
  cat.centre(centre);
  window.__info = {
    cat: centre.toArray().map(round),
    yaw: round((cat.locomotion.yaw * 180) / Math.PI),
    gait: cat.locomotion.gait,
    posture: simulation.controller.posture,
    carrying: simulation.carried?.kind ?? null,
    focus: simulation.focus?.kind ?? null,
    time: round(simulation.time),
    drawCalls: game.graphics.renderer.info.render.calls,
    triangles: game.graphics.renderer.info.render.triangles,
  };
  window.__ready = true;
}

boot().catch(fail);
