import { useI18n } from "#i18n";
import { formatDelta } from "@/domain/format";

// A change against baseline (GI-19), as in mockup/index.html: "▲ +9.4%" in the
// warning colour once usage is clearly above baseline, "▼ −0.6%" in green
// below it. The arrow and sign carry the direction, so colour is never the
// only cue.

/** At or above this many percent over baseline, the change shows as a warning. */
export const DELTA_WARNING_PERCENT = 5;

export type DeltaTone = "warning" | "better" | "neutral";

/** How a change in percent is shown: warning ≥ +5%, better below 0, else neutral. */
export function deltaTone(percent: number | null | undefined): DeltaTone {
  if (typeof percent !== "number" || !Number.isFinite(percent)) return "neutral";
  // Judge the printed value, so "0.0%" (e.g. −0.04) is never coloured.
  const rounded = Math.round(percent * 10) / 10;
  if (rounded >= DELTA_WARNING_PERCENT) return "warning";
  if (rounded < 0) return "better";
  return "neutral";
}

const TONE_CLASSES = {
  warning: "font-semibold text-warning",
  better: "text-success",
  neutral: "",
} as const satisfies Record<DeltaTone, string>;

/** "above baseline" for ▲, "below baseline" for ▼, nothing for 0.0% or —. */
function describe(text: string): "above baseline" | "below baseline" | null {
  if (text.startsWith("▲")) return "above baseline";
  if (text.startsWith("▼")) return "below baseline";
  return null;
}

/** "▲ +9.4%" with its colour; screen readers also hear "above/below baseline". */
export function Delta({ percent }: { percent: number | null | undefined }) {
  const { t } = useI18n();
  const tone = deltaTone(percent);
  const text = formatDelta(percent);
  const description = describe(text);
  return (
    <span className={TONE_CLASSES[tone]} data-tone={tone}>
      {text}
      {description ? <span className="sr-only"> {t(description)}</span> : null}
    </span>
  );
}
