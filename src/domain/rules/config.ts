import { z } from "zod";
import { SeveritySchema, type Severity } from "../enums";
import { ComplexIdSchema, type ComplexId } from "../types";

// Every threshold the anomaly rules use, in one place so they can be tuned and
// shown to reviewers (ARCHITECTURE.md section 6.2, GI-07). The rules never
// hold a number of their own: pass a different `RulesConfig` to `runRules` to
// change what fires.
//
// Decided 2026-12-03 for GI-07 (to record on GI-29): severity bands
// 500 / 200 / 50 RM per day, off-hours 22:00–06:00 at every complex, and the
// off-hours trigger baseline × 1.20 for ≥ 3 consecutive off-hours.
//
// Decided 2026-12-03 for GI-08 (to record on GI-29): baseload creep fires when
// the daily minimum stays above the baseline's daily minimum × 1.05 for ≥ 5
// consecutive days and is rising over them; water surge fires on night flow
// (the off-hours window) above baseline × 2.0 for ≥ 3 consecutive night hours,
// or on a day's total above the baseline's daily total × 1.5.

/** A run of hours above `baseline × multiplier` long enough to flag. */
export const ThresholdSchema = z.object({
  /** Flag an hour when observed > expected × multiplier. */
  multiplier: z.number().gt(1),
  /** The run must last at least this many consecutive (eligible) hours. */
  minConsecutiveHours: z.int().positive(),
});
export type Threshold = z.infer<typeof ThresholdSchema>;

/** A daily local-time window [startHour, endHour); it may wrap past midnight. */
export const HourWindowSchema = z
  .object({
    startHour: z.int().min(0).max(23),
    endHour: z.int().min(0).max(23),
  })
  .refine((w) => w.startHour !== w.endHour, {
    error: "startHour and endHour must differ",
    path: ["endHour"],
  });
export type HourWindow = z.infer<typeof HourWindowSchema>;

/** Severity when the excess costs more than `aboveRMPerDay`. */
export const SeverityBandSchema = z.object({
  severity: SeveritySchema.exclude(["low"]),
  aboveRMPerDay: z.number().positive(),
});
export type SeverityBand = z.infer<typeof SeverityBandSchema>;

/** Daily minimum load above the baseline's daily minimum, day after day. */
export const BaseloadCreepSchema = z.object({
  /** Flag a day when its minimum > the baseline's minimum for that day × multiplier. */
  multiplier: z.number().gt(1),
  /** The run must last at least this many consecutive complete days. */
  minConsecutiveDays: z.int().min(2),
});
export type BaseloadCreep = z.infer<typeof BaseloadCreepSchema>;

export const WaterSurgeSchema = z.object({
  /** Night flow (the complex's off-hours window) above baseline. */
  night: ThresholdSchema,
  /** Flag a day when its total > the baseline's total for that day × this. */
  dailyJumpMultiplier: z.number().gt(1),
});
export type WaterSurge = z.infer<typeof WaterSurgeSchema>;

export const RulesConfigSchema = z.object({
  ahuOverconsumption: ThresholdSchema,
  offHoursLoad: ThresholdSchema,
  baseloadCreep: BaseloadCreepSchema,
  waterSurge: WaterSurgeSchema,
  /** Low-occupancy hours for the off-hours and water night-flow rules, per complex. */
  offHoursWindows: z.record(ComplexIdSchema, HourWindowSchema),
  /** Used for a complex with no entry in `offHoursWindows`. */
  defaultOffHoursWindow: HourWindowSchema,
  /** Highest first; below the last band the severity is "low". */
  severityBands: z
    .array(SeverityBandSchema)
    .min(1)
    .refine((bands) => bands.every((b, i) => i === 0 || b.aboveRMPerDay < bands[i - 1].aboveRMPerDay), {
      error: "severity bands must be in strictly falling order of RM per day",
    }),
});
export type RulesConfig = z.infer<typeof RulesConfigSchema>;

const NIGHT: HourWindow = { startHour: 22, endHour: 6 };

export const DEFAULT_RULES_CONFIG: RulesConfig = {
  ahuOverconsumption: { multiplier: 1.25, minConsecutiveHours: 6 },
  offHoursLoad: { multiplier: 1.2, minConsecutiveHours: 3 },
  baseloadCreep: { multiplier: 1.05, minConsecutiveDays: 5 },
  waterSurge: {
    night: { multiplier: 2, minConsecutiveHours: 3 },
    dailyJumpMultiplier: 1.5,
  },
  offHoursWindows: {
    "bsi-johor": NIGHT,
    ksab: NIGHT,
    bkh: NIGHT,
  },
  defaultOffHoursWindow: NIGHT,
  severityBands: [
    { severity: "critical", aboveRMPerDay: 500 },
    { severity: "high", aboveRMPerDay: 200 },
    { severity: "medium", aboveRMPerDay: 50 },
  ],
};

/** The off-hours window of a complex. */
export function offHoursWindowFor(complexId: ComplexId, config: RulesConfig): HourWindow {
  return config.offHoursWindows[complexId] ?? config.defaultOffHoursWindow;
}

/** True when the local hour `hour` (0–23) is inside the window. */
export function isInHourWindow(hour: number, window: HourWindow): boolean {
  const { startHour, endHour } = window;
  return startHour < endHour
    ? hour >= startHour && hour < endHour
    : hour >= startHour || hour < endHour;
}

/** How many hours a day the window covers, 1–23. */
export function hoursInWindow(window: HourWindow): number {
  return (window.endHour - window.startHour + 24) % 24;
}

/**
 * Severity from what the excess costs per day, not from the percentage over
 * baseline: the same 30% spike is critical on a large AHU and low on a small one.
 */
export function severityForRMPerDay(rmPerDay: number, config: RulesConfig): Severity {
  return config.severityBands.find((band) => rmPerDay > band.aboveRMPerDay)?.severity ?? "low";
}

const SEVERITY_LABEL: Record<Severity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

/** The severity line of the "Why it was flagged" panel, e.g. "Critical — excess cost above RM 500/day". */
export function severityReason(severity: Severity, config: RulesConfig): string {
  const bands = config.severityBands;
  const band = bands.find((b) => b.severity === severity);
  if (band) return `${SEVERITY_LABEL[severity]} — excess cost above RM ${band.aboveRMPerDay}/day`;
  const lowest = bands[bands.length - 1];
  return `${SEVERITY_LABEL[severity]} — excess cost at or below RM ${lowest.aboveRMPerDay}/day`;
}

/** "22:00–06:00" */
export function formatHourWindow(window: HourWindow): string {
  const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return `${hh(window.startHour)}–${hh(window.endHour)}`;
}
