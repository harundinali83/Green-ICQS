import { formatShare } from "@/domain/format";
import { localHour, startOfLocalDay, toMs } from "@/domain/time";
import { EN, type I18n } from "@/i18n/translator";
import type { ChartBand, SeriesPoint, ShareSegment, TargetProgressData, TimeTicks } from "./types";

// The pure part of the charts (GI-18): what to plot, where the ticks go and
// what the aria-label says. No React, so it is unit-tested on its own and the
// table fallback and the chart read the same numbers.

const DAY_MS = 24 * 60 * 60_000;

/** One point as the line chart plots it: time in ms, and the excess as a [low, high] range. */
export interface PlotPoint {
  t: number;
  actual: number;
  expected: number | null;
  /** [expected, max(actual, expected)]: zero height where actual is at or below expected. */
  excess: [number, number] | null;
}

export function toPlotPoints(points: readonly SeriesPoint[]): PlotPoint[] {
  return points.map((p) => ({
    t: toMs(p.timestamp),
    actual: p.actual,
    expected: p.expected,
    excess: p.expected === null ? null : [p.expected, Math.max(p.actual, p.expected)],
  }));
}

/**
 * Round value-axis ticks from 0, about `count` steps of 1, 2, 2.5 or 5 × 10ⁿ:
 * a peak of 340 gives 0, 100, 200, 300, 400, as in the mockups.
 */
export function valueTicks(points: readonly SeriesPoint[], count = 4): number[] {
  return valueAxis(Math.max(0, ...points.flatMap((p) => (p.expected === null ? [p.actual] : [p.actual, p.expected]))), count);
}

/** The same ticks for a known maximum. */
export function valueAxis(max: number, count = 4): number[] {
  if (max === 0) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? 10 * magnitude;
  const steps = Math.ceil(max / step);
  return Array.from({ length: steps + 1 }, (_, i) => Number((i * step).toPrecision(12)));
}

/** The tick positions (ms) for the time axis, on the hour or on local midnight. */
export function timeTicks(points: readonly SeriesPoint[], ticks: TimeTicks = { kind: "days" }): number[] {
  if (points.length === 0) return [];
  const firstDay = startOfLocalDay(points[0].timestamp).getTime();
  return points
    .filter((p) => {
      const hour = localHour(p.timestamp);
      if (ticks.kind === "hours") return hour % (ticks.everyHours ?? 12) === 0;
      const day = Math.round((startOfLocalDay(p.timestamp).getTime() - firstDay) / DAY_MS);
      return hour === 0 && day % (ticks.everyDays ?? 1) === 0;
    })
    .map((p) => toMs(p.timestamp));
}

export function formatTick(ms: number, ticks: TimeTicks = { kind: "days" }, i18n: I18n = EN): string {
  return ticks.kind === "hours" ? i18n.formatShortDateTime(new Date(ms)) : i18n.formatDayMonth(new Date(ms));
}

/** Each band clipped to the plotted window; bands wholly outside it are dropped. */
export function bandRanges(
  bands: readonly ChartBand[],
  points: readonly SeriesPoint[],
): { id: string; label: string; x1: number; x2: number }[] {
  if (points.length === 0) return [];
  const first = toMs(points[0].timestamp);
  const last = toMs(points[points.length - 1].timestamp);
  return bands
    .map((b) => ({
      id: b.id,
      label: b.label,
      x1: Math.max(toMs(b.start), first),
      x2: b.end === null ? last : Math.min(toMs(b.end), last),
    }))
    .filter((b) => b.x2 > b.x1);
}

/** The labels of the bands an hour falls in, for the table's band column ("" when none). */
export function bandLabelAt(timestamp: string, bands: readonly ChartBand[]): string {
  const t = toMs(timestamp);
  return bands
    .filter((b) => t >= toMs(b.start) && (b.end === null || t < toMs(b.end)))
    .map((b) => b.label)
    .join("; ");
}

/**
 * How far actual runs above (+) or below (−) expected over the points from
 * `fromMs` on, as a whole percentage of expected; null without any expected.
 */
export function percentAboveExpected(points: readonly SeriesPoint[], fromMs = -Infinity): number | null {
  let actual = 0;
  let expected = 0;
  for (const p of points) {
    if (p.expected === null || toMs(p.timestamp) < fromMs) continue;
    actual += p.actual;
    expected += p.expected;
  }
  if (expected <= 0) return null;
  return Math.round((actual / expected - 1) * 100);
}

function comparison(percent: number, actualLabel: string, expectedLabel: string, { t }: I18n): string {
  const names = { actual: actualLabel.toLowerCase(), expected: expectedLabel.toLowerCase() };
  if (percent === 0) return t("{actual} tracks {expected}", names);
  const values = { ...names, percent: Math.abs(percent) };
  return percent > 0
    ? t("{actual} runs about {percent}% above {expected}", values)
    : t("{actual} runs about {percent}% below {expected}", values);
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function lineChartSummary(
  {
    title,
    points,
    bands = [],
    onset,
    actualLabel,
    expectedLabel,
    bandLabel,
  }: {
    title: string;
    points: readonly SeriesPoint[];
    bands?: readonly ChartBand[];
    onset?: { at: string; label: string };
    actualLabel: string;
    expectedLabel: string;
    bandLabel: string;
  },
  i18n: I18n = EN,
): string {
  const { t, formatDateRange, formatShortDateTime } = i18n;
  if (points.length === 0) return t("{title}: no data for this period.", { title });
  const range = formatDateRange(points[0].timestamp, points[points.length - 1].timestamp);
  const parts = [`${title}, ${range}.`];

  if (onset) {
    const percent = percentAboveExpected(points, toMs(onset.at));
    parts.push(
      percent === null
        ? t("{label} at {time}.", { label: onset.label, time: formatShortDateTime(onset.at) })
        : t("From {time} {comparison}.", {
            time: formatShortDateTime(onset.at),
            comparison: comparison(percent, actualLabel, expectedLabel, i18n),
          }),
    );
  } else {
    const percent = percentAboveExpected(points);
    if (percent !== null) {
      parts.push(
        t("{comparison} overall.", { comparison: capitalise(comparison(percent, actualLabel, expectedLabel, i18n)) }),
      );
    }
  }

  const shown = bandRanges(bands, points);
  if (shown.length > 0) {
    const list = shown
      .map((b) => {
        const band = bands.find((x) => x.id === b.id);
        return t("{label} from {from} to {to}", {
          label: b.label,
          from: formatShortDateTime(new Date(b.x1)),
          to: band?.end === null ? t("ongoing") : formatShortDateTime(new Date(b.x2)),
        });
      })
      .join("; ");
    parts.push(t("{label} shaded: {list}.", { label: bandLabel, list }));
  }
  return parts.join(" ");
}

export function shareBarSummary(title: string, segments: readonly ShareSegment[], i18n: I18n = EN): string {
  if (segments.length === 0) return i18n.t("{title}: no data.", { title });
  return `${title}: ${segments.map((s) => `${s.label} ${formatShare(s.share)}`).join(", ")}.`;
}

export function targetProgressSummary(p: TargetProgressData, { t, formatRMMillions }: I18n = EN): string {
  return t(
    "Annualised run-rate {rate} per year, {share} of the lower target, against a target band of {lower} to {upper} per year.",
    {
      rate: formatRMMillions(p.runRateRMPerYear, 2),
      share: formatShare(p.shareOfLowerTarget),
      lower: formatRMMillions(p.lowerTargetRM),
      upper: formatRMMillions(p.upperTargetRM),
    },
  );
}

/** A fraction as a CSS percentage, clamped to 0–100%. */
export function cssPercent(fraction: number): string {
  const clamped = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return `${Number((clamped * 100).toFixed(2))}%`;
}
