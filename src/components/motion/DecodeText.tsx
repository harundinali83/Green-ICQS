"use client";

import { useEffect, useRef, useState } from "react";
import { motionAllowed, onMotionChange } from "./motion";

// A figure whose digits spin and lock from left to right when it appears
// (GI-38). The server sends the real figure, and only digits ever change, so
// the width holds and the value is right without JavaScript. While it spins, a
// screen reader gets the real figure. Inside a live region it stays still, or a
// screen reader would read out every step.

const DURATION_MS = 750;
const STEP_MS = 45;

/** `text` with every digit past `locked` replaced by a spinning one. */
export function scramble(text: string, locked: number, step: number): string {
  return [...text].map((c, i) => (i < locked || !/\d/.test(c) ? c : String((step * 7 + i * 3) % 10))).join("");
}

export function DecodeText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [spinning, setSpinning] = useState<string | null>(null);

  useEffect(() => {
    if (!motionAllowed() || ref.current?.closest("[aria-live]")) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.max(0, now - start) / DURATION_MS;
      if (progress >= 1) {
        setSpinning(null);
        return;
      }
      setSpinning(scramble(text, Math.floor(progress * text.length), Math.floor(now / STEP_MS)));
      frame = requestAnimationFrame(tick);
    });
    const stop = () => {
      cancelAnimationFrame(frame);
      setSpinning(null);
    };
    // Pausing shows the real figure at once.
    const unsubscribe = onMotionChange(stop);
    return () => {
      unsubscribe();
      stop();
    };
  }, [text]);

  return (
    <span ref={ref} className={className}>
      {spinning === null ? (
        text
      ) : (
        <>
          <span className="sr-only">{text}</span>
          <span aria-hidden="true">{spinning}</span>
        </>
      )}
    </span>
  );
}
