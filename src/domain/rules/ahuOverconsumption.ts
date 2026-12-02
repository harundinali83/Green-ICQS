import { detectRuns } from "./runs";
import type { Rule } from "./types";

// ahu-overconsumption: an AHU or chiller drawing well above its hour-of-week
// baseline for hours on end (anomaly A-101 in the demo).

const EXPLANATION =
  "Clogged filters, a faulty variable-speed drive (VSD), a stuck damper, or a wrong supply-air set-point.";

export const ahuOverconsumption: Rule = {
  id: "ahu-overconsumption",
  explanation: EXPLANATION,

  appliesTo: (meter) => meter.system === "AHU" || meter.system === "chiller",

  detect: (context) =>
    detectRuns(context, {
      ruleId: "ahu-overconsumption",
      threshold: context.config.ahuOverconsumption,
      isEligible: () => true,
      // The unit runs round the clock, so the excess applies all day.
      activeHoursPerDay: 24,
      likelyCause: EXPLANATION,
    }),

  condition: (_meter, config) => {
    const { multiplier, minConsecutiveHours } = config.ahuOverconsumption;
    return `Consumption > baseline × ${multiplier.toFixed(2)} for ≥ ${minConsecutiveHours} consecutive hours`;
  },

  playbook: (meter) => [
    `Inspect and replace clogged pre-filters and bag filters on ${meter.name}.`,
    "Compare VSD speed with the BMS command; recalibrate if drifting.",
    "Check outdoor-air and return dampers for a stuck-open position.",
    "Confirm the supply-air set-point matches the design value.",
    "Re-check consumption against baseline 24 h after the fix.",
  ],
};
