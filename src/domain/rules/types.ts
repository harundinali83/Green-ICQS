import type { RuleId } from "../enums";
import type { SavingsFactors } from "../factors";
import type { Baseline, DetectedAnomaly, Meter, Reading } from "../types";
import type { RulesConfig } from "./config";

// The shape every anomaly rule shares (ARCHITECTURE.md section 6.2, GI-07), so
// a new rule plugs into `runRules` without touching the engine.

/** What a rule gets to look at: one meter, its readings and its baseline. */
export interface RuleContext {
  meter: Meter;
  /** This meter's readings, in any order. */
  readings: readonly Reading[];
  baseline: Baseline;
  config: RulesConfig;
  factors: SavingsFactors;
}

export interface Rule {
  id: RuleId;
  appliesTo: (meter: Meter) => boolean;
  detect: (context: RuleContext) => RuleFinding[];
  /** The "Condition" line of the "Why it was flagged" panel. */
  condition: (meter: Meter, config: RulesConfig) => string;
  /** Likely cause, shown to users and stored as the anomaly's `likelyCause`. */
  explanation: string;
  /** Recommended steps, copied into the work order's checklist. */
  playbook: (meter: Meter) => string[];
}

/**
 * What a rule found: the anomaly, and how many hours a day its excess applies
 * (24 for round-the-clock waste, the off-hours window's length for night-time
 * waste). The services need the hours to turn the hourly excess into a daily
 * one; the anomaly itself does not record them.
 */
export interface RuleFinding {
  anomaly: DetectedAnomaly;
  activeHoursPerDay: number;
}

/** An anomaly as `runRules` returns it: what the rule found, plus how to explain and fix it. */
export interface FlaggedAnomaly extends RuleFinding {
  condition: string;
  playbook: string[];
}
