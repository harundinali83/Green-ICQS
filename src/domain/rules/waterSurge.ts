import { localHour, toMs } from "../time";
import { formatHourWindow, hoursInWindow, isInHourWindow, offHoursWindowFor } from "./config";
import { DAY_MS, HOURS_PER_DAY, completeDays, dayRuns, type Day } from "./days";
import { buildFinding, detectRuns, mean } from "./runs";
import type { Rule } from "./types";

// water-surge: water flowing when it should not (the KSAB night-time surge in
// the demo). Two triggers:
//
// - Night flow: during the complex's off-hours window (22:00–06:00), flow above
//   baseline × multiplier for enough consecutive night hours. Runs carry across
//   nights, as for off-hours-load.
// - Daily jump: a complete day whose total is above the baseline's total for
//   that day × the daily-jump multiplier. Consecutive such days make one
//   anomaly.
//
// One surge can set off both. A day that a night-flow anomaly overlaps never
// counts as a daily jump, so the same event gives one anomaly (and one work
// order), the more specific one. It also keeps ids unique: a jump starts at a
// midnight no night-flow anomaly touches.

const EXPLANATION = "A leak, a running cistern, or a cooling-tower overflow.";

const total = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0);

export const waterSurge: Rule = {
  id: "water-surge",
  explanation: EXPLANATION,

  appliesTo: (meter) => meter.utility === "water",

  detect: (context) => {
    const { night, dailyJumpMultiplier } = context.config.waterSurge;
    const window = offHoursWindowFor(context.meter.complexId, context.config);

    const nightFlow = detectRuns(context, {
      ruleId: "water-surge",
      threshold: night,
      isEligible: (ms) => isInHourWindow(localHour(new Date(ms)), window),
      // The excess only applies during the night window.
      activeHoursPerDay: hoursInWindow(window),
      likelyCause: EXPLANATION,
    });

    // A day a night-flow anomaly already covers is not a jump of its own: the
    // same leak would otherwise give two anomalies. Dropping the day, not the
    // whole run of days, keeps jump days before and after it.
    const coveredByNightFlow = (day: Day) =>
      nightFlow.some(({ anomaly: n }) => toMs(n.start) < day.startMs + DAY_MS && (n.end === null || toMs(n.end) > day.startMs));
    const isJump = (day: Day) =>
      day.expected !== null &&
      total(day.observed) > total(day.expected) * dailyJumpMultiplier &&
      !coveredByNightFlow(day);
    const dailyJumps = dayRuns(completeDays(context), isJump)
      .map(({ days, ongoing }) =>
        buildFinding(context, {
          ruleId: "water-surge",
          startMs: days[0].startMs,
          endMs: ongoing ? null : days[days.length - 1].startMs + DAY_MS,
          // Average hourly flow over the days.
          observed: mean(days.flatMap((d) => d.observed)),
          expected: mean(days.flatMap((d) => d.expected as number[])),
          activeHoursPerDay: HOURS_PER_DAY,
          likelyCause: EXPLANATION,
        }),
      );

    return [...nightFlow, ...dailyJumps];
  },

  condition: (meter, config) => {
    const { night, dailyJumpMultiplier } = config.waterSurge;
    const window = formatHourWindow(offHoursWindowFor(meter.complexId, config));
    return (
      `Night flow (${window}) > baseline × ${night.multiplier.toFixed(2)} for ≥ ${night.minConsecutiveHours} consecutive night hours, ` +
      `or daily use > baseline × ${dailyJumpMultiplier.toFixed(2)}`
    );
  },

  playbook: (meter) => [
    `Read ${meter.name} at night with all known use shut off, and record the flow rate.`,
    "Check cooling-tower make-up valves and overflows for water running to drain.",
    "Walk the washrooms for running cisterns and stuck urinal flush valves.",
    "Isolate zones one at a time to locate a leak; call in leak detection if none is found.",
    "Re-check night flow against baseline the next night.",
  ],
};
