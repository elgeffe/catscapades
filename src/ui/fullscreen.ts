/**
 * Going full screen, wherever the browser allows it.
 *
 * Most browsers will put the page full screen when asked from a tap or a
 * click (the Fullscreen API). Safari on an iPhone will not: it only does that
 * for a video. What it does do is run a page added to the Home Screen as an
 * app of its own, with no address bar or tabs, and `index.html` carries the
 * web-app manifest and Apple's meta tags for that. So on an iPhone the
 * button explains how, instead of doing it.
 */

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };

/** How this browser can go full screen: by asking, by the Home Screen, not at all, or it already is. */
export type FullscreenWay = "api" | "home-screen" | "already" | "none";

/** Running from the Home Screen (or as an installed app), with no browser around it. */
export function standalone(): boolean {
  const media = (query: string): boolean => typeof matchMedia === "function" && matchMedia(query).matches;
  return media("(display-mode: fullscreen)") || media("(display-mode: standalone)") || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function appleTouch(): boolean {
  const ua = navigator.userAgent;
  // An iPad asks for the desktop site and says it is a Mac; only the touch points give it away.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
}

export function fullscreenWay(): FullscreenWay {
  if (standalone()) return "already";
  const doc = document as WebkitDocument;
  if (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) return "api";
  return appleTouch() ? "home-screen" : "none";
}

export function isFullscreen(): boolean {
  const doc = document as WebkitDocument;
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

/** Goes full screen, or comes out of it. Must be called from a tap or a click. */
export function toggleFullscreen(): void {
  const doc = document as WebkitDocument;
  try {
    if (isFullscreen()) {
      if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => undefined);
      else doc.webkitExitFullscreen?.();
      return;
    }
    const root = document.documentElement as WebkitElement;
    if (root.requestFullscreen) void root.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
    else root.webkitRequestFullscreen?.();
  } catch {
    // Refused (not from a gesture, or inside a frame): the game plays on in the window it has.
  }
}

/** Calls `listener` whenever the page goes into or out of full screen. */
export function onFullscreenChange(listener: () => void): void {
  document.addEventListener("fullscreenchange", listener);
  document.addEventListener("webkitfullscreenchange", listener);
}
