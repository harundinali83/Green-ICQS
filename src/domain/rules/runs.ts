import { expectedFor } from "../baseline";
import type { RuleId } from "../enums";
import { dailyImpact, excessPerDay } from "../savings";
import { toLocalIso, toMs } from "../time";
import type { DetectedAnomaly, Reading } from "../types";
import { severityForRMPerDay, type Threshold } from "./config";
import type { RuleContext, RuleFinding } from "./types";

// The run detector the threshold rules share: find runs of consecutive
// eligible hours where observed > expected × multiplier, and turn each run
// that is long enough into an anomaly.

const HOUR_MS = 60 * 60 * 1000;

export interface RunOptions {
  ruleId: RuleId;
  threshold: Threshold;
  /** Which hours the rule looks at; other hours neither extend nor break a run. */
  isEligible: (ms: number) => boolean;
  /** Hours a day the excess applies, for the RM/day that sets severity. */
  activeHoursPerDay: number;
  likelyCause: string;
}

interface Hour {
  ms: number;
  observed: number;
  expected: number;
}

/** The anomaly id: rule id + meter id + local start time, so re-runs give the same id. */
export function anomalyId(ruleId: RuleId, meterId: string, start: string | number): string {
  return `${ruleId}:${meterId}:${toLocalIso(typeof start === "number" ? new Date(start) : start)}`;
}

/** What an hourly excess costs per day, in RM: the figure severity is banded on. */
export function excessRMPerDay(
  excessPerHour: number,
  context: Pick<RuleContext, "meter" | "factors">,
  activeHoursPerDay: number,
): number {
  const perDay = excessPerDay(Math.max(0, excessPerHour), activeHoursPerDay);
  return dailyImpact({ unit: context.meter.unit, perDay }, context.factors).rmPerDay;
}

/** The next eligible hour after `ms`, or null if there is none within a day. */
function nextEligible(ms: number, isEligible: (ms: number) => boolean): number | null {
  for (let step = 1; step <= 24; step++) {
    const next = ms + step * HOUR_MS;
    if (isEligible(next)) return next;
  }
  return null;
}

export function detectRuns(context: RuleContext, options: RunOptions): RuleFinding[] {
  const { meter, baseline } = context;
  const { threshold, isEligible } = options;

  const readings: Reading[] = context.readings
    .filter((r) => r.meterId === meter.id)
    .sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp));

  const anomalies: RuleFinding[] = [];
  let run: Hour[] = [];
  let lastEligibleMs: number | null = null;

  const close = (ongoing: boolean) => {
    if (run.length >= threshold.minConsecutiveHours) {
      anomalies.push(toAnomaly(run, ongoing, context, options));
    }
    run = [];
  };

  for (const reading of readings) {
    const ms = toMs(reading.timestamp);
    if (!isEligible(ms)) continue;
    // Readings are hourly, one per meter per hour; a duplicate hour is ignored, not counted twice.
    if (ms === lastEligibleMs) continue;

    // A missing eligible hour breaks the run: it cannot be called consecutive.
    if (lastEligibleMs !== null && nextEligible(lastEligibleMs, isEligible) !== ms) {
      close(false);
    }
    lastEligibleMs = ms;

    const expected = expectedFor(baseline, reading.timestamp);
    // No baseline for this hour of the week: the rule cannot judge it, so any run stops here.
    if (expected === null) {
      close(false);
      continue;
    }

    if (reading.value > expected * threshold.multiplier) {
      run.push({ ms, observed: reading.value, expected });
    } else {
      close(false);
    }
  }
  // A run still above threshold at the last reading is ongoing.
  close(true);

  return anomalies;
}

function toAnomaly(run: Hour[], ongoing: boolean, context: RuleContext, options: RunOptions): RuleFinding {
  const first = run[0];
  const last = run[run.length - 1];
  return buildFinding(context, {
    ruleId: options.ruleId,
    startMs: first.ms,
    // Ended: at the end of the last hour above threshold.
    endMs: ongoing ? null : last.ms + HOUR_MS,
    observed: mean(run.map((h) => h.observed)),
    expected: mean(run.map((h) => h.expected)),
    activeHoursPerDay: options.activeHoursPerDay,
    likelyCause: options.likelyCause,
  });
}

/** What a rule found, before it becomes an anomaly. */
export interface AnomalySpan {
  ruleId: RuleId;
  startMs: number;
  /** null while ongoing. */
  endMs: number | null;
  /** Average observed rate over the span, per hour. */
  observed: number;
  /** Average expected rate over the span, per hour. */
  expected: number;
  /** Hours a day the excess applies, for the RM/day that sets severity. */
  activeHoursPerDay: number;
  likelyCause: string;
}

/** An anomaly from what a rule found: its id, severity and local start and end times. */
export function buildAnomaly(context: RuleContext, span: AnomalySpan): DetectedAnomaly {
  const excess = span.observed - span.expected;
  const rmPerDay = excessRMPerDay(excess, context, span.activeHoursPerDay);
  return {
    id: anomalyId(span.ruleId, context.meter.id, span.startMs),
    meterId: context.meter.id,
    complexId: context.meter.complexId,
    ruleId: span.ruleId,
    severity: severityForRMPerDay(rmPerDay, context.config),
    start: toLocalIso(new Date(span.startMs)),
    end: span.endMs === null ? null : toLocalIso(new Date(span.endMs)),
    observed: span.observed,
    expected: span.expected,
    excess,
    likelyCause: span.likelyCause,
  };
}

/** An anomaly from what a rule found, with the hours a day its excess applies. */
export function buildFinding(context: RuleContext, span: AnomalySpan): RuleFinding {
  return { anomaly: buildAnomaly(context, span), activeHoursPerDay: span.activeHoursPerDay };
}

export function mean(values: readonly number[]): number {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}
