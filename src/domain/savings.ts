import type { MeterUnit } from "./enums";
import {
  DAYS_PER_YEAR,
  DEMO_FACTORS,
  SAVINGS_TARGET,
  type Factor,
  type SavingsFactors,
  type SavingsTarget,
} from "./factors";
import type { SavingsEstimate } from "./types";

// RM, kWh, m³ and tCO₂e for anomalies, resolved work orders and the report
// (ARCHITECTURE.md section 6.3, GI-05). Pure functions: every factor comes in
// through `factors`, and every result lists the assumptions it used.
//
//   avoided units  = excess per day × duration avoided
//   RM             = kWh × electricity tariff + m³ × water tariff
//   kgCO₂e         = kWh × grid emission factor (water carries none)
//   run-rate RM/yr = daily excess avoided in RM × 365

/** An anomaly's excess over its baseline, per day, in its meter's unit. */
export interface DailyExcess {
  unit: MeterUnit;
  perDay: number;
}

/** What an ongoing anomaly costs each day. */
export interface DailyImpact {
  unit: MeterUnit;
  unitsPerDay: number;
  rmPerDay: number;
  kgCO2ePerDay: number;
  assumptions: string[];
}

export interface RunRate {
  /** Daily excess avoided across the resolved orders, in RM. */
  rmPerDay: number;
  rmPerYear: number;
  assumptions: string[];
}

export interface TargetProgress {
  runRateRMPerYear: number;
  lowerTargetRM: number;
  upperTargetRM: number;
  /** Run-rate ÷ lower target, e.g. 0.128 for 12.8%. */
  shareOfLowerTarget: number;
  /** Run-rate ÷ upper target. */
  shareOfUpperTarget: number;
  /** Where the lower target sits on a 0 → upper-target bar, 0–1. */
  lowerTargetPosition: number;
  /** How far the run-rate fills a 0 → upper-target bar, capped at 1. */
  barFill: number;
  assumptions: string[];
}

/**
 * Hourly excess → daily excess. `activeHoursPerDay` is how many hours a day
 * the rule's excess applies (24 for round-the-clock waste, fewer for a rule
 * that only fires off-hours); each rule supplies its own (GI-07, GI-08).
 */
export function excessPerDay(excessPerHour: number, activeHoursPerDay = 24): number {
  assertNonNegative(excessPerHour, "excessPerHour");
  if (!(activeHoursPerDay > 0 && activeHoursPerDay <= 24)) {
    throw new RangeError(`activeHoursPerDay must be in (0, 24], got ${activeHoursPerDay}`);
  }
  return excessPerHour * activeHoursPerDay;
}

/**
 * Resolved work orders store savings on the daily excess rounded to this many
 * units (kWh or m³), so a stored estimate does not carry the false precision
 * of a measured average (1,839.51 kWh/day is stored as 1,840; GI-14).
 */
export const STORED_EXCESS_ROUNDING = 10;

/** A daily excess rounded to the nearest `STORED_EXCESS_ROUNDING` units. */
export function roundDailyExcess(perDay: number): number {
  assertNonNegative(perDay, "perDay");
  return Math.round(perDay / STORED_EXCESS_ROUNDING) * STORED_EXCESS_ROUNDING;
}

/** kg → tonnes, for tCO₂e on screen. */
export function kgToTonnes(kg: number): number {
  return kg / 1000;
}

/** What an anomaly's excess costs per day: the figure on the anomaly screens. */
export function dailyImpact(excess: DailyExcess, factors: SavingsFactors = DEMO_FACTORS): DailyImpact {
  assertNonNegative(excess.perDay, "excess.perDay");
  const { rm, kgCO2e } = valueOf(excess.unit, excess.perDay, factors);
  return {
    unit: excess.unit,
    unitsPerDay: excess.perDay,
    rmPerDay: rm,
    kgCO2ePerDay: kgCO2e,
    assumptions: utilityAssumptions(excess.unit, factors),
  };
}

/** Savings for a resolved work order: its daily excess over the duration avoided. */
export function estimateSavings(
  input: { workOrderId: string } & DailyExcess,
  factors: SavingsFactors = DEMO_FACTORS,
): SavingsEstimate {
  assertNonNegative(input.perDay, "perDay");
  const avoided = input.perDay * factors.durationAvoided.value;
  const { rm, kgCO2e } = valueOf(input.unit, avoided, factors);
  return {
    workOrderId: input.workOrderId,
    avoidedKWh: input.unit === "kWh" ? avoided : 0,
    avoidedM3: input.unit === "m3" ? avoided : 0,
    savedRM: rm,
    avoidedKgCO2e: kgCO2e,
    assumptions: [
      ...utilityAssumptions(input.unit, factors),
      durationAssumption(factors.durationAvoided),
      `Excess avoided: ${formatFactorValue(input.perDay)} ${unitLabel(input.unit)}/day × ${factors.durationAvoided.value} days`,
    ],
  };
}

/**
 * Annualised run-rate from resolved orders: the daily excess they avoided,
 * in RM, × 365. Each stored estimate covers `durationAvoided` days of excess,
 * so its daily value is its savedRM ÷ that duration. This assumes the stored
 * estimates used the same duration as `factors`; if the duration is ever
 * corrected, store it with each resolution instead.
 */
export function annualisedRunRate(
  estimates: readonly Pick<SavingsEstimate, "savedRM">[],
  factors: SavingsFactors = DEMO_FACTORS,
): RunRate {
  const totalRM = estimates.reduce((sum, e) => sum + e.savedRM, 0);
  const rmPerDay = totalRM / factors.durationAvoided.value;
  return {
    rmPerDay,
    rmPerYear: rmPerDay * DAYS_PER_YEAR,
    assumptions: [durationAssumption(factors.durationAvoided), annualisingAssumption()],
  };
}

/** Progress of a run-rate against the RM 4.0M–5.3M a year target. */
export function targetProgress(
  runRateRMPerYear: number,
  target: SavingsTarget = SAVINGS_TARGET,
): TargetProgress {
  assertNonNegative(runRateRMPerYear, "runRateRMPerYear");
  return {
    runRateRMPerYear,
    lowerTargetRM: target.lowerRM,
    upperTargetRM: target.upperRM,
    shareOfLowerTarget: runRateRMPerYear / target.lowerRM,
    shareOfUpperTarget: runRateRMPerYear / target.upperRM,
    lowerTargetPosition: target.lowerRM / target.upperRM,
    barFill: Math.min(runRateRMPerYear / target.upperRM, 1),
    assumptions: [
      `Target: ${target.lowerPercent}–${target.upperPercent}% utility reduction = ` +
        `RM ${fmtMillions(target.lowerRM)}M – ${fmtMillions(target.upperRM)}M per year`,
      annualisingAssumption(),
    ],
  };
}

/** Every assumption behind the figures, in the order the report screen lists them. */
export function allAssumptions(factors: SavingsFactors = DEMO_FACTORS): string[] {
  return [
    factorAssumption("Electricity tariff", factors.electricityTariff),
    factorAssumption("Water tariff", factors.waterTariff),
    factorAssumption("Grid emission factor", factors.gridEmissionFactor),
    durationAssumption(factors.durationAvoided),
    annualisingAssumption(),
  ];
}

// ------------------------------------------------------------------ helpers

function valueOf(unit: MeterUnit, units: number, f: SavingsFactors): { rm: number; kgCO2e: number } {
  if (unit === "kWh") {
    return {
      rm: units * f.electricityTariff.value,
      kgCO2e: units * f.gridEmissionFactor.value,
    };
  }
  return { rm: units * f.waterTariff.value, kgCO2e: 0 };
}

function utilityAssumptions(unit: MeterUnit, f: SavingsFactors): string[] {
  if (unit === "kWh") {
    return [
      factorAssumption("Electricity tariff", f.electricityTariff),
      factorAssumption("Grid emission factor", f.gridEmissionFactor),
    ];
  }
  return [
    factorAssumption("Water tariff", f.waterTariff),
    "Emissions: electricity only; water savings count no CO₂e",
  ];
}

function factorAssumption(name: string, f: Factor): string {
  const value = f.unit.startsWith("RM/")
    ? `RM ${formatFactorValue(f.value)}/${f.unit.slice(3)}`
    : `${formatFactorValue(f.value)} ${f.unit}`;
  return `${name}: ${value}${f.demo ? ` (demo value, ${f.source})` : ` (${f.source})`}`;
}

function durationAssumption(f: Factor): string {
  return `Duration avoided: ${f.value} days of excess per resolved anomaly${f.demo ? " (demo assumption)" : ` (${f.source})`}`;
}

function annualisingAssumption(): string {
  return `Annualising: daily excess avoided × ${DAYS_PER_YEAR}`;
}

function unitLabel(unit: MeterUnit): string {
  return unit === "m3" ? "m³" : unit;
}

/** A factor value with at least two decimals, more if it has them: 0.454, 5.30, 0.739. */
export function formatFactorValue(n: number): string {
  const decimals = (String(n).split(".")[1] ?? "").length;
  return Number.isInteger(n) ? String(n) : n.toFixed(Math.max(2, decimals));
}

function fmtMillions(rm: number): string {
  return (rm / 1_000_000).toFixed(1);
}

function assertNonNegative(n: number, name: string): void {
  if (!(Number.isFinite(n) && n >= 0)) {
    throw new RangeError(`${name} must be a finite number ≥ 0, got ${n}`);
  }
}
