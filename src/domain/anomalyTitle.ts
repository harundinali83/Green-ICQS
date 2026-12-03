import type { RuleId } from "./enums";
import { formatNumber } from "./format";

// The one-line headline of an anomaly (GI-19), as the mockups print it:
// "AHU-3 drawing 38% above baseline", "Night-time water flow 3.8× expected".
// Built from the rule and its numbers, so the overview, complex and anomaly
// screens all say the same thing.

export interface AnomalyTitleInput {
  ruleId: RuleId;
  meterName: string;
  /** +38 for "38% above baseline". */
  deviationPercent: number | null;
  /** 3.8 for "3.8× expected". */
  ratio: number | null;
}

/** 38.2 → "38%"; null → null. */
function wholePercent(value: number | null): string | null {
  return value === null || !Number.isFinite(value) ? null : `${formatNumber(Math.abs(value))}%`;
}

export function anomalyTitle({ ruleId, meterName, deviationPercent, ratio }: AnomalyTitleInput): string {
  const pct = wholePercent(deviationPercent);
  const sign = deviationPercent !== null && deviationPercent < 0 ? "−" : "+";
  switch (ruleId) {
    case "ahu-overconsumption":
      return pct ? `${meterName} drawing ${pct} above baseline` : `${meterName} drawing above baseline`;
    case "off-hours-load":
      return `${meterName} on outside schedule`;
    case "continuous-baseload-creep":
      return pct ? `${meterName} minimum load creeping up (${sign}${pct})` : `${meterName} minimum load creeping up`;
    case "water-surge":
      return ratio !== null && Number.isFinite(ratio)
        ? `Night-time water flow ${formatNumber(ratio, 1)}× expected`
        : "Night-time water flow above expected";
  }
}
