"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useI18n } from "#i18n";
import { isPaused, onMotionChange, setPaused } from "./motion";

// Pauses every animation in the app (GI-38, WCAG 2.2.2). In the header, so it
// is on every page.

export function MotionToggle() {
  const { t } = useI18n();
  const paused = useSyncExternalStore(onMotionChange, isPaused, () => false);

  useEffect(() => {
    document.documentElement.dataset.motion = paused ? "off" : "on";
  }, [paused]);

  const label = paused ? t("Play animation") : t("Pause animation");
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setPaused(!paused)}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-control border border-header-border text-white transition-colors hover:bg-header"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {paused ? <path d="M7 4v16l13-8z" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" />}
      </svg>
    </button>
  );
}
