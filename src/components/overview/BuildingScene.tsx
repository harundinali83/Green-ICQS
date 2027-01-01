"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "#i18n";
import { motionAllowed, onMotionChange } from "../motion/motion";
import { drawScene, type Beacon } from "./scene";

// The moving 3D model beside "Excess cost now" (GI-38). Decoration for
// assistive technology: the beacons repeat the Latest anomalies list. It draws
// only while it is on screen, and one still frame when motion is off.

/** The model swings between its two front corners, so the gates stay in view. */
const SWING = 0.5;
/** How far the mouse turns it, in radians from edge to edge. */
const POINTER_TURN = 0.5;

export function BuildingScene({ beacons }: { beacons: readonly Beacon[] }) {
  const { t } = useI18n();
  const ref = useRef<HTMLCanvasElement>(null);
  // The parent builds a new array on each render; redraw only when it differs.
  const key = JSON.stringify(beacons);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof ResizeObserver === "undefined" || typeof IntersectionObserver === "undefined") return;
    const ctx = canvas.getContext("2d");
    const panel = canvas.closest("section");
    if (!ctx || !panel) return;
    const shown = JSON.parse(key) as Beacon[];
    const font = getComputedStyle(document.body).fontFamily;

    let frame = 0;
    let visible = false;
    let time = 0;
    let last = 0;
    let wanted = 0;
    let turn = 0;

    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawScene(ctx, { width, height, time, angle: SWING * Math.cos(time * 0.16) + turn, beacons: shown, font });
    };
    const tick = (now: number) => {
      // A long gap (a hidden tab) must not make the model jump.
      time += Math.min((now - last) / 1000, 0.1);
      last = now;
      turn += (wanted - turn) * 0.06;
      draw();
      frame = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      if (visible && motionAllowed()) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else {
        draw();
      }
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const box = panel.getBoundingClientRect();
      wanted = ((event.clientX - box.left) / box.width - 0.5) * -POINTER_TURN;
    };
    const onPointerLeave = () => {
      wanted = 0;
    };

    const resize = new ResizeObserver(draw);
    resize.observe(canvas);
    const intersection = new IntersectionObserver((entries) => {
      // Several changes can arrive at once; the last is the current one.
      visible = entries[entries.length - 1].isIntersecting;
      update();
    });
    intersection.observe(canvas);
    const unsubscribe = onMotionChange(update);
    panel.addEventListener("pointermove", onPointerMove);
    panel.addEventListener("pointerleave", onPointerLeave);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      unsubscribe();
      panel.removeEventListener("pointermove", onPointerMove);
      panel.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [key]);

  return (
    <div className="flex flex-col bg-linear-to-b from-surface to-primary-tint print:hidden">
      {/* Out of the flow, so the canvas never sets the panel's height. */}
      <div className="relative h-72 sm:h-96 lg:h-auto lg:min-h-[440px] lg:flex-1">
        <canvas ref={ref} aria-hidden="true" className="absolute inset-0 size-full" />
      </div>
      <p className="m-0 px-6 pb-4 text-xs text-ink-soft lg:text-right">
        {t("Illustrative model, not the real building. Each beacon is an open anomaly.")}
      </p>
    </div>
  );
}
