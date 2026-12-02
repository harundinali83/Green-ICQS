import { localHour } from "../time";
import { formatHourWindow, hoursInWindow, isInHourWindow, offHoursWindowFor } from "./config";
import { detectRuns } from "./runs";
import type { Rule } from "./types";

// off-hours-load: lighting or whole-building load above baseline during the
// complex's low-occupancy hours (anomaly A-102 in the demo). Only hours inside
// the off-hours window count; a run carries on from one night to the next as
// long as every off-hours hour in between stays above threshold.

const EXPLANATION =
  "Lighting or equipment left on outside its schedule, or a BMS schedule override.";

export const offHoursLoad: Rule = {
  id: "off-hours-load",
  explanation: EXPLANATION,

  appliesTo: (meter) => meter.system === "lighting" || meter.system === "whole-building",

  detect: (context) => {
    const window = offHoursWindowFor(context.meter.complexId, context.config);
    return detectRuns(context, {
      ruleId: "off-hours-load",
      threshold: context.config.offHoursLoad,
      isEligible: (ms) => isInHourWindow(localHour(new Date(ms)), window),
      // The excess only applies during the off-hours window.
      activeHoursPerDay: hoursInWindow(window),
      likelyCause: EXPLANATION,
    });
  },

  condition: (meter, config) => {
    const { multiplier, minConsecutiveHours } = config.offHoursLoad;
    const window = formatHourWindow(offHoursWindowFor(meter.complexId, config));
    return `Load during off-hours (${window}) > baseline × ${multiplier.toFixed(2)} for ≥ ${minConsecutiveHours} consecutive off-hours`;
  },

  playbook: (meter) => [
    `Check the BMS lighting and equipment schedule for ${meter.name} against the agreed off-hours.`,
    "Look for a manual or temporary override left active in the BMS.",
    "Test occupancy sensors and photocells in the zone; replace any stuck on.",
    "Walk the zone during off-hours and switch off anything left running.",
    "Re-check off-hours consumption against baseline the next night.",
  ],
};
