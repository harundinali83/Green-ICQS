import { DAY_MS, HOURS_PER_DAY, completeDays, dayRuns, trend, type Day } from "./days";
import { buildFinding, mean } from "./runs";
import type { Rule } from "./types";

// continuous-baseload-creep: the load a meter never drops below (its daily
// minimum) creeping up day after day, e.g. a chiller that no longer cycles off
// or a cold-chain store losing its door seals (the KSAB Chiller-1 and BKH
// cold-chain anomalies in the demo).
//
// A day counts when its lowest hourly reading is above the lowest baseline
// value for that day's 24 hours × the multiplier. A run of such days, long
// enough and with the daily minimum rising over it, is flagged. Only complete
// days count: a day with a missing hour, or with no baseline for one of its
// hours, breaks the run. `observed` and `expected` are the run's average daily
// minimum and baseline minimum, per hour.

const EXPLANATION =
  "Equipment no longer cycling off at low load, or cold-chain door seals failing, so the load never drops back to its usual floor.";

const minimum = (values: readonly number[]) => Math.min(...values);

export const baseloadCreep: Rule = {
  id: "continuous-baseload-creep",
  explanation: EXPLANATION,

  appliesTo: (meter) =>
    meter.system === "whole-building" || meter.system === "chiller" || meter.system === "cold-chain",

  detect: (context) => {
    const { multiplier, minConsecutiveDays } = context.config.baseloadCreep;
    const isAbove = (day: Day) =>
      day.expected !== null && minimum(day.observed) > minimum(day.expected) * multiplier;

    return dayRuns(completeDays(context), isAbove)
      .filter(({ days }) => days.length >= minConsecutiveDays)
      .filter(({ days }) => trend(days.map((d) => minimum(d.observed))) > 0)
      .map(({ days, ongoing }) =>
        buildFinding(context, {
          ruleId: "continuous-baseload-creep",
          startMs: days[0].startMs,
          // Ended: at the end of the last day above threshold.
          endMs: ongoing ? null : days[days.length - 1].startMs + DAY_MS,
          observed: mean(days.map((d) => minimum(d.observed))),
          expected: mean(days.map((d) => minimum(d.expected as number[]))),
          // The raised floor is drawn round the clock.
          activeHoursPerDay: HOURS_PER_DAY,
          likelyCause: EXPLANATION,
        }),
      );
  },

  condition: (_meter, config) => {
    const { multiplier, minConsecutiveDays } = config.baseloadCreep;
    return `Daily minimum load > baseline minimum × ${multiplier.toFixed(2)} and rising, for ≥ ${minConsecutiveDays} consecutive days`;
  },

  playbook: (meter) => [
    `Chart the daily minimum load of ${meter.name} for the last two weeks and note the day the rise began.`,
    "Check the BMS for equipment held on or no longer cycling off at low load: compressors, pumps and fans.",
    "Inspect cold-room door seals, gaskets and strip curtains; check defrost cycles and door-ajar alarms.",
    "Look for equipment or load added to this meter since the rise began.",
    "Re-check the daily minimum against baseline for three days after the fix.",
  ],
};
