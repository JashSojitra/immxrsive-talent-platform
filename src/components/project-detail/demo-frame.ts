"use client";
import { useSyncExternalStore } from "react";

const SMALL = "(max-width: 650px)";
const subscribe = (notify: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(SMALL); query.addEventListener?.("change", notify);
  return () => query.removeEventListener?.("change", notify);
};
/** Small screens get external launch first. Server render assumes a large screen. */
export function useSmallScreen() {
  return useSyncExternalStore(subscribe, () => Boolean(window.matchMedia?.(SMALL).matches), () => false);
}

/**
 * The parent page makes the frame element itself fullscreen, so this works in every
 * tier without granting the framed site any fullscreen permission of its own.
 */
export async function requestFrameFullscreen(frame: HTMLIFrameElement | null): Promise<boolean> {
  const element = frame as (HTMLIFrameElement & { webkitRequestFullscreen?: () => void }) | null;
  try {
    if (element?.requestFullscreen) { await element.requestFullscreen(); return true; }
    if (element?.webkitRequestFullscreen) { element.webkitRequestFullscreen(); return true; }
  } catch { /* Refused by the browser or device; the caller explains the alternative. */ }
  return false;
}
