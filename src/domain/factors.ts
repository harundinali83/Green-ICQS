import { z } from "zod";

// Tariffs, the grid emission factor and the other named assumptions behind
// every RM, kWh, m³ and tCO₂e figure (ARCHITECTURE.md section 6.3, GI-05).
// The tariffs and the emission factor are published values, and the duration
// avoided is a stated assumption, all confirmed on GI-29 (4 Dec 2026). Pass a
// different `SavingsFactors` to any function in savings.ts to change both the
// figures and their assumption text.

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
  // Energy Commission, RP4 base tariff for Peninsular Malaysia, 1 Jul 2025 –
  // 31 Dec 2027: 45.4 sen/kWh (The Malaysian Reserve, 30 Jun 2025). It is the
  // average tariff, so it includes capacity and network costs, which suits a
  // flat per-kWh saving; the Medium Voltage energy charge alone (29.83 sen)
  // would understate it.
  electricityTariff: {
    value: 0.454,
    unit: "RM/kWh",
    source: "Energy Commission RP4 base tariff, Peninsular Malaysia, Jul 2025–Dec 2027",
    demo: false,
  },
  // Ranhill SAJ (Johor), non-domestic above 35 m³ a month, from 1 Aug 2025
  // (ranhillsaj.com.my/water-tariff). A border complex uses far more than 35 m³.
  waterTariff: {
    value: 5.3,
    unit: "RM/m³",
    source: "Ranhill SAJ non-domestic tariff above 35 m³, from Aug 2025",
    demo: false,
  },
  // Energy Commission, "Grid Emission Factor (GEF) in Malaysia, 2022-2024
  // (Provisional)", published 23 Feb 2026: Peninsular 2024 = 0.740 Gg CO₂e/GWh
  // (= kgCO₂e/kWh). Provisional until endorsed by the Government of Malaysia.
  gridEmissionFactor: {
    value: 0.74,
    unit: "kgCO₂e/kWh",
    source: "Energy Commission grid emission factor, Peninsular Malaysia 2024, provisional",
    demo: false,
  },
  // A stated modelling assumption, not a published figure: without the alert,
  // a fault runs about a month before routine inspection finds it.
  durationAvoided: {
    value: 30,
    unit: "days",
    source: "modelling assumption, configurable",
    demo: false,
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
