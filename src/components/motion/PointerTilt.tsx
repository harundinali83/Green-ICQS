"use client";

import { useEffect } from "react";
import { motionAllowed } from "./motion";

// Leans the card under the mouse toward it (GI-38). One listener for the whole
// page, so the cards stay Server Components: any element with `data-tilt`
// takes part. Touch and pen are left alone.

const MAX_DEGREES = 7;

export function PointerTilt() {
  useEffect(() => {
    let card: HTMLElement | null = null;
    const release = () => {
      if (card) card.dataset.tilt = "";
      card = null;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tilt]") : null;
      if (target !== card) release();
      if (!target || !motionAllowed()) return;
      card = target;
      const box = target.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      target.dataset.tilt = "on";
      target.style.setProperty("--tilt-x", `${((0.5 - y) * MAX_DEGREES).toFixed(2)}deg`);
      target.style.setProperty("--tilt-y", `${((x - 0.5) * MAX_DEGREES).toFixed(2)}deg`);
      target.style.setProperty("--glow-x", `${(x * 100).toFixed(1)}%`);
      target.style.setProperty("--glow-y", `${(y * 100).toFixed(1)}%`);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", release);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", release);
      release();
    };
  }, []);
  return null;
}
