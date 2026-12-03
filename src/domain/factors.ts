import { z } from "zod";

// Tariffs, the grid emission factor and the other named assumptions behind
// every RM, kWh, m³ and tCO₂e figure (ARCHITECTURE.md section 6.3, GI-05).
// All values are demo values until they are confirmed against published
// sources before the demo (GI-29). Pass a different `SavingsFactors` to any
// function in savings.ts to change both the figures and their assumption text.

export const FactorSchema = z.object({
  value: z.number().positive(),
  /** Unit of `value`, as shown to people, e.g. "RM/kWh". */
  unit: z.string().min(1),
  /** Where the value comes from, or what still has to confirm it. */
  source: z.string().min(1),
  /** True until the value is confirmed against a published source. */
  demo: z.boolean(),
});
export type Factor = z.infer<typeof FactorSchema>;

export const SavingsFactorsSchema = z.object({
  /** RM per kWh. */
  electricityTariff: FactorSchema,
  /** RM per m³. */
  waterTariff: FactorSchema,
  /** kgCO₂e per kWh of grid electricity. */
  gridEmissionFactor: FactorSchema,
  /** Days the waste would have continued without the intervention. */
  durationAvoided: FactorSchema.extend({ value: z.int().positive() }),
});
export type SavingsFactors = z.infer<typeof SavingsFactorsSchema>;

export const DEMO_FACTORS: SavingsFactors = {
  electricityTariff: {
    value: 0.51,
    unit: "RM/kWh",
    source: "confirm against the published TNB tariff",
    demo: true,
  },
  waterTariff: {
    value: 2.8,
    unit: "RM/m³",
    source: "confirm with the state water operator",
    demo: true,
  },
  gridEmissionFactor: {
    value: 0.76,
    unit: "kgCO₂e/kWh",
    source: "confirm against the published Malaysian grid emission factor",
    demo: true,
  },
  durationAvoided: {
    value: 30,
    unit: "days",
    source: "proposed default, configurable",
    demo: true,
  },
};

/** Days in a year, for the annualised run-rate. */
export const DAYS_PER_YEAR = 365;

/** Energy in GJ per kWh (1 kWh = 3.6 MJ), for the report's "≈ 285 GJ". */
export const GJ_PER_KWH = 0.0036;

/** EECA 2024: buildings using at least this much energy a year need a Registered Energy Manager. */
export const EECA_THRESHOLD_GJ_PER_YEAR = 21_600;

/** The portfolio savings target the run-rate is measured against (BRIEF.md). */
export const SAVINGS_TARGET = {
  lowerPercent: 15,
  upperPercent: 20,
  lowerRM: 4_000_000,
  upperRM: 5_300_000,
} as const;
export type SavingsTarget = typeof SAVINGS_TARGET;
