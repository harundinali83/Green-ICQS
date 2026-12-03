import { expectedFor } from "../baseline";
import { startOfLocalDay, toMs } from "../time";
import type { RuleContext } from "./types";

// Whole local days of readings, for the rules that judge a meter day by day
// (continuous-baseload-creep and the daily-jump half of water-surge, GI-08).

const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;
export const HOURS_PER_DAY = 24;

/** One complete local day of a meter's readings (Asia/Kuala_Lumpur). */
export interface Day {
  /** Local midnight at the start of the day, in ms since the epoch. */
  startMs: number;
  /** The day's 24 hourly readings, 00:00 first. */
  observed: number[];
  /** The baseline for each of those hours; null when the baseline has no value for one of them. */
  expected: number[] | null;
}

/** A run of consecutive days that all met a rule's condition. */
export interface DayRun {
  days: Day[];
  /** True when the run reaches the last complete day of data. */
  ongoing: boolean;
}

/**
 * The meter's complete local days, oldest first: days with a reading for each
 * of their 24 hours. A day with a missing hour is left out, so it breaks any
 * run of days; a duplicate reading for an hour is ignored.
 */
export function completeDays(context: Pick<RuleContext, "meter" | "readings" | "baseline">): Day[] {
  const byDay = new Map<number, Map<number, number>>();
  for (const reading of context.readings) {
    if (reading.meterId !== context.meter.id) continue;
    const ms = toMs(reading.timestamp);
    const dayStart = startOfLocalDay(new Date(ms)).getTime();
    let hours = byDay.get(dayStart);
    if (!hours) {
      hours = new Map();
      byDay.set(dayStart, hours);
    }
    if (!hours.has(ms)) hours.set(ms, reading.value);
  }

  const days: Day[] = [];
  for (const [startMs, hours] of [...byDay].sort(([a], [b]) => a - b)) {
    const slots = Array.from({ length: HOURS_PER_DAY }, (_, h) => startMs + h * HOUR_MS);
    if (!slots.every((ms) => hours.has(ms))) continue;
    const expected = slots.map((ms) => expectedFor(context.baseline, new Date(ms)));
    days.push({
      startMs,
      observed: slots.map((ms) => hours.get(ms) as number),
      expected: expected.every((v) => v !== null) ? (expected as number[]) : null,
    });
  }
  return days;
}

/**
 * Runs of consecutive days for which `matches` is true. A day that does not
 * match, or a missing day, ends the run. A run that includes the last complete
 * day is ongoing.
 */
export function dayRuns(days: readonly Day[], matches: (day: Day) => boolean): DayRun[] {
  const runs: DayRun[] = [];
  let run: Day[] = [];
  const close = () => {
    if (run.length > 0) runs.push({ days: run, ongoing: false });
    run = [];
  };

  for (const day of days) {
    const previous = run[run.length - 1];
    if (previous && day.startMs !== previous.startMs + DAY_MS) close();
    if (matches(day)) run.push(day);
    else close();
  }
  if (run.length > 0) runs.push({ days: run, ongoing: run[run.length - 1] === days[days.length - 1] });
  return runs;
}

/**
 * The least-squares slope of `values` against their index, times a positive
 * constant: only its sign is meaningful. > 0 when the values rise overall.
 */
export function trend(values: readonly number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((sum, v) => sum + v, 0) / n;
  return values.reduce((sum, y, x) => sum + (x - meanX) * (y - meanY), 0);
}
