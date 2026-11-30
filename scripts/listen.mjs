#!/usr/bin/env node
/**
 * A meter for the game's sounds, for when there are no ears to hand: plays
 * one in a headless browser and prints how loud it was and where its energy
 * sat, every twentieth of a second.
 *
 *   node scripts/listen.mjs meow:1
 *   node scripts/listen.mjs leisure:yawn 3
 *   node scripts/listen.mjs purr 5
 *   node scripts/listen.mjs buzz:3 4
 *   node scripts/listen.mjs nudge:ceramic
 *   node scripts/listen.mjs impact:glass,4
 *   node scripts/listen.mjs music 30
 *   node scripts/listen.mjs meow:1 1.5 --wav meow.wav
 *
 * A sound is the name of one of the simulation's events (see `listener` in
 * src/audio/audio.ts) and what it is called with, after a colon. `purr`,
 * `buzz` and `music` are the odd ones out: they are held on. The purr is
 * breathed through as a resting cat breathes; the buzz is a fly hanging in
 * the air as many metres off as it is given (one, if it is given none); the
 * music is the tune from its first bar. Events that
 * are handed a prop (impact, shatter, bat, nudge) are given a stand-in made
 * of whatever is named first: ceramic, glass, wood, soft, metal, plastic or
 * paper. The source of everything is a metre in front of the listener.
 *
 * This says whether a sound is there, how long it lasts, how it compares
 * with the others and roughly what pitch it is. It does not say whether it
 * sounds like a cat: for that, `--wav <file>` saves what was played, to be
 * listened to or looked at in a spectrogram.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";

const given = process.argv.slice(2);
const wavAt = given.indexOf("--wav");
const wavPath = wavAt >= 0 ? given[wavAt + 1] : null;
if (wavAt >= 0) given.splice(wavAt, 2);
const [sound = "meow:1", length = "1.5"] = given;
const seconds = Number(length);
const [name, handed = ""] = sound.split(":");
const args = handed === "" ? [] : handed.split(",").map((value) => (Number.isNaN(Number(value)) ? value : Number(value)));

const executablePath = process.env.CATSCAPADES_CHROMIUM
  ?? (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

let base = process.env.CATSCAPADES_URL ?? "http://127.0.0.1:5173";
let server = null;
if (!(await reachable(base))) {
  const { createServer } = await import("vite");
  server = await createServer({ server: { port: 0, host: "127.0.0.1" }, logLevel: "error" });
  await server.listen();
  base = `http://127.0.0.1:${server.httpServer.address().port}`;
}

const browser = await chromium.launch({
  ...(executablePath ? { executablePath } : {}),
  // Sound without a click first, which a browser does not otherwise allow.
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
const problems = [];
page.on("pageerror", (error) => problems.push(String(error.stack ?? error)));
// An empty page on the dev server, so that the game's modules can be asked for by name.
await page.route("**/__listen.html", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>listen</title>" }));
await page.goto(`${base}/__listen.html`);

const heard = await page.evaluate(async ({ name, args, seconds, record }) => {
  const { GameAudio } = await import("/src/audio/audio.ts");
  const audio = new GameAudio();
  audio.start();
  const output = audio.output;
  if (!output) return { error: "this browser has no sound" };
  const context = output.context;
  await context.resume();
  const meter = context.createAnalyser();
  meter.fftSize = 2048;
  output.connect(meter);
  // Every sample that goes by, if it is to be saved: taken on the sound's own thread, where none is dropped
  // however busy the page is.
  const taken = [];
  if (record) {
    const tap = `registerProcessor("tap", class extends AudioWorkletProcessor {
      process(inputs) {
        const channel = inputs[0][0];
        if (channel) this.port.postMessage(channel.slice());
        return true;
      }
    });`;
    await context.audioWorklet.addModule(URL.createObjectURL(new Blob([tap], { type: "application/javascript" })));
    const node = new AudioWorkletNode(context, "tap", { numberOfOutputs: 0 });
    node.port.onmessage = (event) => taken.push(event.data);
    output.connect(node);
  }
  const here = { x: 0, y: 0, z: -1 };
  const events = audio.listener({ cat: () => here, human: () => here });
  const held = name === "purr" || name === "buzz" || name === "music";
  if (!held && typeof events[name] !== "function") return { error: `no such sound: ${name}. Known: purr, buzz, music, ${Object.keys(events).join(", ")}` };

  const wave = new Float32Array(meter.fftSize);
  const spectrum = new Float32Array(meter.frequencyBinCount);
  const smooth = (from, to, value) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const rows = [];
  // A knock in the first instant of the clock is taken for one of a tumble and left out: let the clock get going.
  await new Promise((resolve) => setTimeout(resolve, 80));
  const started = context.currentTime;
  // Something to stand in for a prop, for the events that are handed one.
  const things = ["impact", "shatter", "bat", "nudge"];
  const given = things.includes(name) ? [{ spec: { sound: args[0] ?? "ceramic", loudness: 0.5 }, position: here }, ...args.slice(1)] : args;
  if (!held) events[name](...given);
  if (name === "music") audio.setMusic(true);
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      const time = context.currentTime - started;
      if (name === "purr") {
        // In for a third of the breath, out for rather more, then a pause: as in Cat.updateBreath.
        const phase = (time * 0.42) % 1;
        const filled = phase < 0.36 ? smooth(0, 0.36, phase) : 1 - smooth(0.36, 0.8, phase);
        audio.setPurr(typeof args[0] === "number" ? args[0] : 0.85, 0.5 * (filled - 0.35));
      }
      // Weaving a little about a spot straight ahead, at the pace it flies.
      if (name === "buzz") audio.setBuzz({ x: Math.sin(time * 3) * 0.2, y: 0, z: -(typeof args[0] === "number" ? args[0] : 1) }, 1.5);
      meter.getFloatTimeDomainData(wave);
      meter.getFloatFrequencyData(spectrum);
      let squares = 0;
      let peak = 0;
      for (const value of wave) {
        squares += value * value;
        peak = Math.max(peak, Math.abs(value));
      }
      let power = 0;
      let weighted = 0;
      let loudest = -Infinity;
      let loudestAt = 0;
      for (let bin = 2; bin < spectrum.length; bin += 1) {
        const share = 10 ** (spectrum[bin] / 10);
        const hertz = (bin * context.sampleRate) / meter.fftSize;
        power += share;
        weighted += share * hertz;
        if (spectrum[bin] > loudest) {
          loudest = spectrum[bin];
          loudestAt = hertz;
        }
      }
      rows.push([time, Math.sqrt(squares / wave.length), peak, power > 0 ? weighted / power : 0, loudestAt]);
      if (time >= seconds) {
        clearInterval(timer);
        resolve();
      }
    }, 50);
  });
  let samples = null;
  if (record) {
    // Sixteen bits to a sample, packed up as text to get it out of the page.
    const pcm = new Int16Array(taken.reduce((total, chunk) => total + chunk.length, 0));
    let at = 0;
    for (const chunk of taken) for (const value of chunk) pcm[at++] = Math.max(-1, Math.min(1, value)) * 32767;
    const bytes = new Uint8Array(pcm.buffer);
    let text = "";
    for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192));
    samples = btoa(text);
  }
  return { state: context.state, rows, samples, rate: context.sampleRate };
}, { name, args, seconds, record: wavPath !== null });

await browser.close();
if (server) await server.close();

if (wavPath && heard.samples) {
  const data = Buffer.from(heard.samples, "base64");
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(heard.rate, 24);
  header.writeUInt32LE(heard.rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  await writeFile(wavPath, Buffer.concat([header, data]));
}

if (heard.error) {
  console.error(heard.error);
  process.exitCode = 1;
} else {
  console.log(`${sound}, sound ${heard.state}. The room's own hush is about 0.001.`);
  console.log(" time     level    peak   middle   loudest");
  for (const [time, level, peak, middle, loudest] of heard.rows) {
    const bar = "#".repeat(Math.min(60, Math.round(level * 400)));
    console.log(`${time.toFixed(2).padStart(5)}s  ${level.toFixed(4)}  ${peak.toFixed(3)}  ${String(Math.round(middle)).padStart(5)} Hz  ${String(Math.round(loudest)).padStart(5)} Hz  ${bar}`);
  }
}
if (problems.length > 0) {
  console.error(`${problems.length} page problem(s):`);
  for (const problem of [...new Set(problems)].slice(0, 12)) console.error(`  ${problem}`);
  process.exitCode = 1;
}
