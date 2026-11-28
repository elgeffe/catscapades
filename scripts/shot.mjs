#!/usr/bin/env node
/**
 * Headless screenshot of any page served by the dev server.
 *
 *   node scripts/shot.mjs "lab.html?views=side,front" out.png [--width 1600] [--height 900] [--eval "js"] [--wait ms]
 *
 * The page signals readiness by setting `window.__ready = true`. If a dev
 * server is already listening on CATSCAPADES_URL (default
 * http://127.0.0.1:5173) it is reused; otherwise one is started for the shot.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const argv = process.argv.slice(2);
const positional = [];
const flags = new Map();
for (let index = 0; index < argv.length; index += 1) {
  const value = argv[index];
  if (value.startsWith("--")) {
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(value.slice(2), next);
      index += 1;
    } else flags.set(value.slice(2), "true");
  } else positional.push(value);
}
const [target = "lab.html", output = "shot.png"] = positional;
const width = Number(flags.get("width") ?? 1600);
const height = Number(flags.get("height") ?? 900);
const scale = Number(flags.get("scale") ?? 1);
const timeout = Number(flags.get("timeout") ?? 180000);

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
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--no-sandbox", "--disable-dev-shm-usage", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
const problems = [];
page.on("console", (message) => {
  if (message.type() === "error") problems.push(message.text());
  else if (flags.has("verbose")) console.log(`[page] ${message.text()}`);
});
page.on("pageerror", (error) => problems.push(String(error.stack ?? error)));

await page.goto(`${base}/${target}`, { waitUntil: "load" });
try {
  await page.waitForFunction(() => window.__ready === true, null, { timeout });
} catch (error) {
  problems.push(`Timed out waiting for window.__ready: ${error.message}`);
}
if (flags.has("eval")) {
  const result = await page.evaluate(flags.get("eval"));
  if (result !== undefined) console.log(typeof result === "string" ? result : JSON.stringify(result, null, 2));
}
if (flags.has("wait")) await page.waitForTimeout(Number(flags.get("wait")));
await mkdir(path.dirname(path.resolve(output)), { recursive: true });
await page.screenshot({ path: output });
const info = await page.evaluate(() => window.__info ?? null);
await browser.close();
if (server) await server.close();

if (info) console.log(typeof info === "string" ? info : JSON.stringify(info));
console.log(`wrote ${output}`);
if (problems.length > 0) {
  console.error(`${problems.length} page problem(s):`);
  for (const problem of [...new Set(problems)].slice(0, 12)) console.error(`  ${problem}`);
  process.exitCode = 1;
}
