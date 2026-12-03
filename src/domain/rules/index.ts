import { DEMO_FACTORS, type SavingsFactors } from "../factors";
import { toMs } from "../time";
import type { Baseline, Meter, Reading } from "../types";
import { ahuOverconsumption } from "./ahuOverconsumption";
import { baseloadCreep } from "./baseloadCreep";
import { DEFAULT_RULES_CONFIG, type RulesConfig } from "./config";
import { offHoursLoad } from "./offHoursLoad";
import { waterSurge } from "./waterSurge";
import type { FlaggedAnomaly, Rule } from "./types";

// The rule engine (ARCHITECTURE.md section 6.2, GI-07 and GI-08): run every rule that
// applies to each meter and collect what they flag. Pure and deterministic:
// the same inputs give the same anomalies, ids and order.

export * from "./config";
export type { FlaggedAnomaly, Rule, RuleContext, RuleFinding } from "./types";
export { anomalyId, excessRMPerDay } from "./runs";
export { ahuOverconsumption, baseloadCreep, offHoursLoad, waterSurge };

/** Every anomaly rule (ARCHITECTURE.md section 6.2), in the order they run. */
export const RULES: readonly Rule[] = [ahuOverconsumption, offHoursLoad, baseloadCreep, waterSurge];

export interface RunRulesInput {
  meters: readonly Meter[];
  /** Readings of any of the meters, in any order. */
  readings: readonly Reading[];
  /** One baseline per meter; a meter without one is skipped. */
  baselines: readonly Baseline[];
  config?: RulesConfig;
  factors?: SavingsFactors;
  rules?: readonly Rule[];
}

/** Runs every applicable rule on every meter. Sorted by start time, then id. */
export function runRules(input: RunRulesInput): FlaggedAnomaly[] {
  const config = input.config ?? DEFAULT_RULES_CONFIG;
  const factors = input.factors ?? DEMO_FACTORS;
  const rules = input.rules ?? RULES;

  const readingsByMeter = new Map<string, Reading[]>();
  for (const reading of input.readings) {
    const list = readingsByMeter.get(reading.meterId);
    if (list) list.push(reading);
    else readingsByMeter.set(reading.meterId, [reading]);
  }
  const baselineByMeter = new Map(input.baselines.map((b) => [b.meterId, b]));

  const flagged: FlaggedAnomaly[] = [];
  for (const meter of input.meters) {
    const baseline = baselineByMeter.get(meter.id);
    if (!baseline) continue;
    const readings = readingsByMeter.get(meter.id) ?? [];
    for (const rule of rules) {
      if (!rule.appliesTo(meter)) continue;
      for (const { anomaly, activeHoursPerDay } of rule.detect({ meter, readings, baseline, config, factors })) {
        flagged.push({
          anomaly,
          activeHoursPerDay,
          condition: rule.condition(meter, config),
          playbook: rule.playbook(meter),
        });
      }
    }
  }

  return flagged.sort(
    (a, b) =>
      toMs(a.anomaly.start) - toMs(b.anomaly.start) ||
      (a.anomaly.id < b.anomaly.id ? -1 : a.anomaly.id > b.anomaly.id ? 1 : 0),
  );
}
