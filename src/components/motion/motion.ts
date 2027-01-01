// Whether things on screen may move (GI-38). Two switches, either of which
// stops all motion: the system's "reduce motion" setting, and the pause button
// in the header, whose choice this browser remembers.

const STORAGE_KEY = "icqs-motion";
const CHANGED = "icqs-motion-changed";
const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * Runs in the page before the first paint (layout.tsx), so a visitor who paused
 * the animation never sees it start. React only takes over after that.
 */
export const MOTION_SCRIPT = `try{if(localStorage.getItem("${STORAGE_KEY}")==="off")document.documentElement.dataset.motion="off"}catch{}`;

/** False on the server and in tests, where there is no matchMedia. */
function canMove(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function";
}

/** The pause button's state. Storage can be blocked; then nothing is paused. */
export function isPaused(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "off";
  } catch {
    return document.documentElement.dataset.motion === "off";
  }
}

export function setPaused(paused: boolean): void {
  document.documentElement.dataset.motion = paused ? "off" : "on";
  try {
    window.localStorage.setItem(STORAGE_KEY, paused ? "off" : "on");
  } catch {
    // Kept on <html> for this page only.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function motionAllowed(): boolean {
  return canMove() && !isPaused() && !window.matchMedia(REDUCED).matches;
}

/** Calls back when either switch changes, in this tab or another. */
export function onMotionChange(callback: () => void): () => void {
  if (!canMove()) return () => {};
  const media = window.matchMedia(REDUCED);
  media.addEventListener("change", callback);
  window.addEventListener(CHANGED, callback);
  window.addEventListener("storage", callback);
  return () => {
    media.removeEventListener("change", callback);
    window.removeEventListener(CHANGED, callback);
    window.removeEventListener("storage", callback);
  };
}
