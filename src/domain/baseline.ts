import { hourOfWeek, toMs, type Instant } from "./time";
import { HOURS_PER_WEEK, type Baseline, type Reading } from "./types";

// Hour-of-week median baseline: the dashed "expected" line on the complex and
// anomaly charts, and the reference the rules compare against (ARCHITECTURE.md
// section 6.1, GI-06).
//
// For each of the 168 local hours of the week (0 = Monday 00:00, Asia/Kuala_Lumpur)
// the expected value is the median of that hour's readings in the window
// [now − windowWeeks, now). A median, not a mean, so the spikes the rules look
// for do not pull the line up.
//
// The window ends at `now`, which the caller passes in (DEMO_NOW); the baseline
// never reads the clock. To keep a recent period out of the baseline, pass an
// earlier `now`.

export const DEFAULT_WINDOW_WEEKS = 4;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface BaselineOptions {
  /** End of the window (exclusive), normally DEMO_NOW. */
  now: Instant;
  /** Length of the window in whole weeks. Defaults to 4. */
  windowWeeks?: number;
}

/** The median of a non-empty list; the mean of the two middle values when the count is even. */
export function median(values: readonly number[]): number {
  if (values.length === 0) {
    throw new RangeError("median of an empty list");
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Builds one meter's hour-of-week median baseline from its readings.
 *
 * - Readings outside [now − windowWeeks, now) are ignored.
 * - `weeksOfData` is the time from the earliest reading in the window to `now`,
 *   in weeks (two decimals). It is less than `windowWeeks` when there is less
 *   data than asked for; the baseline is then built from what exists. Gaps
 *   after the earliest reading count as covered: a missing hour shows up as a
 *   null in `expected`, not as a smaller `weeksOfData`.
 * - An hour of the week with no reading in the window is `null`.
 *
 * Throws when `readings` is empty (there is no meter to name) or mixes meters.
 */
export function computeBaseline(readings: readonly Reading[], options: BaselineOptions): Baseline {
  const windowWeeks = options.windowWeeks ?? DEFAULT_WINDOW_WEEKS;
  if (!Number.isInteger(windowWeeks) || windowWeeks < 1) {
    throw new RangeError(`windowWeeks must be a positive integer, got ${windowWeeks}`);
  }
  if (readings.length === 0) {
    throw new RangeError("computeBaseline needs at least one reading");
  }
  const meterId = readings[0].meterId;
  if (readings.some((r) => r.meterId !== meterId)) {
    throw new RangeError("computeBaseline takes the readings of one meter only");
  }

  const to = toMs(options.now);
  const from = to - windowWeeks * WEEK_MS;

  const byHour: number[][] = Array.from({ length: HOURS_PER_WEEK }, () => []);
  let earliest = Number.POSITIVE_INFINITY;
  for (const reading of readings) {
    const ms = toMs(reading.timestamp);
    if (ms < from || ms >= to) continue;
    byHour[hourOfWeek(reading.timestamp)].push(reading.value);
    earliest = Math.min(earliest, ms);
  }

  const weeksOfData = Number.isFinite(earliest)
    ? Math.min(windowWeeks, Math.round(((to - earliest) / WEEK_MS) * 100) / 100)
    : 0;

  return {
    meterId,
    method: "hour-of-week-median",
    windowWeeks,
    weeksOfData,
    expected: byHour.map((values) => (values.length > 0 ? median(values) : null)),
  };
}

/** The expected value at `timestamp`: the baseline for its local hour of the week, or null if that hour had no data. */
export function expectedFor(baseline: Baseline, timestamp: Instant): number | null {
  return baseline.expected[hourOfWeek(timestamp)] ?? null;
}

/** True when the baseline was built from less data than its window asked for. */
export function isPartialBaseline(baseline: Baseline): boolean {
  return baseline.weeksOfData < baseline.windowWeeks;
}
