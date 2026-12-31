import {
  formatDateRange,
  formatDayMonth,
  formatRMMillions,
  formatShare,
  formatShortDateTime,
} from "@/domain/format";
import { localHour, startOfLocalDay, toMs } from "@/domain/time";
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

export function formatTick(ms: number, ticks: TimeTicks = { kind: "days" }): string {
  return ticks.kind === "hours" ? formatShortDateTime(new Date(ms)) : formatDayMonth(new Date(ms));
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

function comparison(percent: number, actualLabel: string, expectedLabel: string): string {
  const a = actualLabel.toLowerCase();
  const e = expectedLabel.toLowerCase();
  if (percent === 0) return `${a} tracks ${e}`;
  return `${a} runs about ${Math.abs(percent)}% ${percent > 0 ? "above" : "below"} ${e}`;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function lineChartSummary({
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
}): string {
  if (points.length === 0) return `${title}: no data for this period.`;
  const range = formatDateRange(points[0].timestamp, points[points.length - 1].timestamp);
  const parts = [`${title}, ${range}.`];

  if (onset) {
    const percent = percentAboveExpected(points, toMs(onset.at));
    parts.push(
      percent === null
        ? `${onset.label} at ${formatShortDateTime(onset.at)}.`
        : `From ${formatShortDateTime(onset.at)} ${comparison(percent, actualLabel, expectedLabel)}.`,
    );
  } else {
    const percent = percentAboveExpected(points);
    if (percent !== null) parts.push(`${capitalise(comparison(percent, actualLabel, expectedLabel))} overall.`);
  }

  const shown = bandRanges(bands, points);
  if (shown.length > 0) {
    const list = shown
      .map((b) => {
        const band = bands.find((x) => x.id === b.id);
        const to = band?.end === null ? "ongoing" : formatShortDateTime(new Date(b.x2));
        return `${b.label} from ${formatShortDateTime(new Date(b.x1))} to ${to}`;
      })
      .join("; ");
    parts.push(`${bandLabel} shaded: ${list}.`);
  }
  return parts.join(" ");
}

export function shareBarSummary(title: string, segments: readonly ShareSegment[]): string {
  if (segments.length === 0) return `${title}: no data.`;
  return `${title}: ${segments.map((s) => `${s.label} ${formatShare(s.share)}`).join(", ")}.`;
}

export function targetProgressSummary(p: TargetProgressData): string {
  return (
    `Annualised run-rate ${formatRMMillions(p.runRateRMPerYear, 2)} per year, ` +
    `${formatShare(p.shareOfLowerTarget)} of the lower target, ` +
    `against a target band of ${formatRMMillions(p.lowerTargetRM)} to ${formatRMMillions(p.upperTargetRM)} per year.`
  );
}

/** A fraction as a CSS percentage, clamped to 0–100%. */
export function cssPercent(fraction: number): string {
  const clamped = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return `${Number((clamped * 100).toFixed(2))}%`;
}
