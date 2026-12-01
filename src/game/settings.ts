import { MAX_CHONK } from "../cat/anatomy";
import type { Quality } from "./graphics";

/**
 * What the player has chosen, kept between visits. Storage may be missing
 * or full (private windows, embedded frames), so reading and writing never
 * throw: the game simply falls back to the defaults.
 */

export interface Settings {
  quality: Quality;
  coat: string;
  /** What the cat is called, if it has been called anything. */
  name: string;
  /** 0 lean .. 1 very round. */
  chonk: number;
  /** 0..1. */
  volume: number;
  /** Whether a tune plays under the game. */
  music: boolean;
  /** Camera speed, 1 = normal. */
  sensitivity: number;
  invertY: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = { quality: "high", coat: "tabby", name: "", chonk: 0.35, volume: 0.8, music: true, sensitivity: 1, invertY: false };

const KEY = "catscapades.settings.v2";
const QUALITIES: readonly Quality[] = ["low", "medium", "high"];

const between = (value: unknown, minimum: number, maximum: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;

/** The longest name there is room for at the top of the list. */
export const NAME_LENGTH = 14;

/** A name as it will be shown: no more than one space at a time, none at the ends, and not too long. */
export function tidyName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, NAME_LENGTH).trim();
}

export function loadSettings(): Settings {
  const settings: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return settings;
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== "object" || stored === null) return settings;
    const values = stored as Record<string, unknown>;
    const quality = QUALITIES.find((name) => name === values.quality);
    if (quality) settings.quality = quality;
    if (typeof values.coat === "string") settings.coat = values.coat;
    if (typeof values.name === "string") settings.name = tidyName(values.name);
    settings.chonk = between(values.chonk, 0, MAX_CHONK, settings.chonk);
    settings.volume = between(values.volume, 0, 1, settings.volume);
    if (typeof values.music === "boolean") settings.music = values.music;
    settings.sensitivity = between(values.sensitivity, 0.3, 2.5, settings.sensitivity);
    if (typeof values.invertY === "boolean") settings.invertY = values.invertY;
  } catch {
    // No storage, or nonsense in it: the defaults will do.
  }
  return settings;
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Nowhere to keep them; they last until the page is closed.
  }
}
