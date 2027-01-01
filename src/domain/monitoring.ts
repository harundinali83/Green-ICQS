import { expectedFor } from "./baseline";
import type { MeterUnit, Severity, WorkOrderStatus } from "./enums";
import { DEMO_FACTORS, type SavingsFactors } from "./factors";
import { dailyImpact, excessPerDay, kgToTonnes } from "./savings";
import { daysOngoing, isWithin, startOfLocalDay, toLocalIso, toMs, type Instant, type TimeWindow } from "./time";
import type { Baseline, DetectedAnomaly, Reading, WorkOrder } from "./types";

// Pure calculations behind the monitoring screens: overview, complex detail
// and anomaly detail (ARCHITECTURE.md section 6, GI-13). The services in
// src/server/monitoring read the data and the clock, then call these.

const DAY_MS = 24 * 60 * 60 * 1000;

// ------------------------------------------------------------ rules baseline

/**
 * How far before DEMO_NOW the rules' baseline window ends. A 4-week window
 * ending at DEMO_NOW would absorb the 9- and 12-day baseload creeps in the
 * seed (A-104, A-105) and they would no longer be found from their start
 * dates (ARCHITECTURE.md 8.1). The seed generator uses the same lag.
 */
export const RULES_BASELINE_LAG_DAYS = 14;

/** The end of the window the baseline is built from: `now` minus the lag. */
export function rulesBaselineNow(now: Instant): Date {
  return new Date(toMs(now) - RULES_BASELINE_LAG_DAYS * DAY_MS);
}

// ------------------------------------------------------- actual vs expected

/** One hour of a chart: what the meter read and what the baseline expected. */
export interface SeriesPoint {
  /** Local ISO time, "+08:00". */
  timestamp: string;
  actual: number;
  /** null when the baseline has no value for that hour of the week. */
  expected: number | null;
}

/** A meter's hourly readings in `window` beside its baseline, oldest first. */
export function hourlySeries(readings: readonly Reading[], baseline: Baseline, window: TimeWindow): SeriesPoint[] {
  return readings
    .filter((r) => r.meterId === baseline.meterId && isWithin(r.timestamp, window))
    .sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp))
    .map((r) => ({
      timestamp: toLocalIso(r.timestamp),
      actual: r.value,
      expected: expectedFor(baseline, r.timestamp),
    }));
}

/** Consumption over a period against what the baseline expected. */
export interface VsExpected {
  actual: number;
  expected: number;
  /** (actual ÷ expected − 1) × 100, or null when nothing was expected. */
  deviationPercent: number | null;
}

/** (observed ÷ expected − 1) × 100, or null when expected is 0. */
export function deviationPercent(observed: number, expected: number): number | null {
  return expected > 0 ? (observed / expected - 1) * 100 : null;
}

/**
 * Total readings in `window` against the baseline, summed over every meter
 * that has a baseline. An hour with no baseline value adds its reading but
 * nothing to expected (it is a gap in the chart, not a zero).
 */
export function totalVsExpected(
  readings: readonly Reading[],
  baselines: readonly Baseline[],
  window: TimeWindow,
): VsExpected {
  const byMeter = new Map(baselines.map((b) => [b.meterId, b]));
  let actual = 0;
  let expected = 0;
  for (const r of readings) {
    const baseline = byMeter.get(r.meterId);
    if (!baseline || !isWithin(r.timestamp, window)) continue;
    actual += r.value;
    expected += expectedFor(baseline, r.timestamp) ?? 0;
  }
  return { actual, expected, deviationPercent: deviationPercent(actual, expected) };
}

/** Several totals added together, e.g. every electricity meter of a complex. */
export function sumVsExpected(totals: readonly VsExpected[]): VsExpected {
  const actual = totals.reduce((sum, t) => sum + t.actual, 0);
  const expected = totals.reduce((sum, t) => sum + t.expected, 0);
  return { actual, expected, deviationPercent: deviationPercent(actual, expected) };
}

// ------------------------------------------------------------ anomaly impact

/** What an anomaly costs: the figures on the anomaly screens. */
export interface AnomalyImpact {
  unit: MeterUnit;
  /** observed − expected, per hour (never below 0). */
  excessPerHour: number;
  /** Hours a day the excess applies (24, or the off-hours window). */
  activeHoursPerDay: number;
  unitsPerDay: number;
  rmPerDay: number;
  kgCO2ePerDay: number;
  tCO2ePerDay: number;
  /** Whole days from the start to the end, or to `now` while ongoing. */
  daysOngoing: number;
  unitsSoFar: number;
  rmSoFar: number;
  /** observed ÷ expected, e.g. 3.8 for a night-time surge; null when nothing was expected. */
  ratio: number | null;
  deviationPercent: number | null;
  assumptions: string[];
}

export function anomalyImpact(
  anomaly: Pick<DetectedAnomaly, "start" | "end" | "observed" | "expected" | "excess">,
  unit: MeterUnit,
  activeHoursPerDay: number,
  now: Instant,
  factors: SavingsFactors = DEMO_FACTORS,
): AnomalyImpact {
  const excessPerHour = Math.max(0, anomaly.excess);
  const perDay = excessPerDay(excessPerHour, activeHoursPerDay);
  const impact = dailyImpact({ unit, perDay }, factors);
  const days = daysOngoing(anomaly.start, anomaly.end ?? now);
  return {
    unit,
    excessPerHour,
    activeHoursPerDay,
    unitsPerDay: perDay,
    rmPerDay: impact.rmPerDay,
    kgCO2ePerDay: impact.kgCO2ePerDay,
    tCO2ePerDay: kgToTonnes(impact.kgCO2ePerDay),
    daysOngoing: days,
    unitsSoFar: perDay * days,
    rmSoFar: impact.rmPerDay * days,
    ratio: anomaly.expected > 0 ? anomaly.observed / anomaly.expected : null,
    deviationPercent: deviationPercent(anomaly.observed, anomaly.expected),
    assumptions: impact.assumptions,
  };
}

/**
 * The chart window around an anomaly's onset: from the local midnight a day
 * before the onset day to the end of the day after it (three days), cut off
 * at `now`.
 */
export function onsetWindow(start: Instant, now: Instant): TimeWindow {
  const from = startOfLocalDay(start).getTime() - DAY_MS;
  const to = Math.min(from + 3 * DAY_MS, toMs(now));
  return { from: new Date(from), to: new Date(Math.max(from, to)) };
}

/**
 * The anomaly to act on first (GI-35): the costliest per day that is still
 * running and has no work order, whatever its severity. On a tie, the first
 * given. null when there is none.
 */
export function costliestUnassigned<T extends { ongoing: boolean; rmPerDay: number; workOrder: unknown }>(
  anomalies: readonly T[],
): T | null {
  return anomalies
    .filter((a) => a.ongoing && a.workOrder === null)
    .reduce<T | null>((top, a) => (top === null || a.rmPerDay > top.rmPerDay ? a : top), null);
}

// --------------------------------------------------- work orders, severity

const ACTIVE: readonly WorkOrderStatus[] = ["Open", "InProgress"];

/**
 * The work order shown against an anomaly: its active one (there is at most
 * one), else its latest. null when it has none.
 */
export function linkedWorkOrder<T extends Pick<WorkOrder, "anomalyId" | "number" | "status">>(
  anomalyId: string,
  orders: readonly T[],
): T | null {
  const own = orders.filter((o) => o.anomalyId === anomalyId);
  const active = own.find((o) => ACTIVE.includes(o.status));
  if (active) return active;
  return own.reduce<T | null>((latest, o) => (latest === null || o.number > latest.number ? o : latest), null);
}

/** An anomaly is open until a work order for it is resolved (and not reopened). */
export function isAnomalyOpen(anomalyId: string, orders: readonly Pick<WorkOrder, "anomalyId" | "number" | "status">[]): boolean {
  return linkedWorkOrder(anomalyId, orders)?.status !== "Resolved";
}

/** Most severe first. */
export const SEVERITY_ORDER: readonly Severity[] = ["critical", "high", "medium", "low"];

export type SeverityCounts = Record<Severity, number>;

export function countBySeverity(items: readonly { severity: Severity }[]): SeverityCounts {
  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const item of items) counts[item.severity] += 1;
  return counts;
}

/** Most severe first, then the most recent start first. */
export function bySeverityThenNewest(a: { severity: Severity; start: string }, b: { severity: Severity; start: string }): number {
  return SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || toMs(b.start) - toMs(a.start);
}
