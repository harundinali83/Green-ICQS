import { z } from "zod";

// Tariffs, the grid emission factor and the other named assumptions behind
// every RM, kWh, m³ and tCO₂e figure (ARCHITECTURE.md section 6.3, GI-05).
// The tariffs are published values and the duration avoided is a stated
// assumption, both confirmed on GI-29 (4 Dec 2026). The emission factor is
// derived from a published figure and was set on GI-33. Pass a different
// `SavingsFactors` to any function in savings.ts to change both the figures and
// their assumption text.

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
  // The JKR solar benchmark (GI-33, replaces 0.74 from GI-29), so the app and
  // the owner's Carbon Literacy commitment use one factor. It is derived from
  // the Ministry of Works (KKR) press release on JKR's 2026 government-building
  // solar projects: 791 tCO₂e avoided ÷ 1,070 MWh = 0.739. The Energy
  // Commission's provisional Peninsular 2024 grid factor, 0.740, is within 0.2%.
  gridEmissionFactor: {
    value: 0.739,
    unit: "kgCO₂e/kWh",
    source: "JKR solar benchmark, derived from 791 tCO₂e per 1,070 MWh in the KKR press release, 2026",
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

/** The solar target at the pilot site: this much of its yearly kWh (GI-36). */
export const SOLAR_TARGET = { lowerPercent: 25, upperPercent: 35 } as const;

export const SolarFactorsSchema = z.object({
  /** How much cheaper a solar kWh is than a grid kWh under SARE, 0–1. */
  sareDiscount: FactorSchema.extend({ value: z.number().positive().max(1) }),
  /** kWh a year from each kWp of panels. */
  specificYield: FactorSchema,
});
export type SolarFactors = z.infer<typeof SolarFactorsSchema>;

export const SOLAR_FACTORS: SolarFactors = {
  // Under SARE the provider pays for the system and MOHA buys its output. JKR's
  // worked example (21 Mar 2019) has solar at RM 0.43 and grid at RM 0.509 a
  // kWh. Only the ratio is used, because both prices are older than the tariff
  // above. The real rate comes from a provider's offer, so this is a demo value.
  sareDiscount: {
    value: 1 - 0.43 / 0.509,
    unit: "of the grid tariff",
    source: "JKR Solar Energy Purchasing example, 2019: solar RM 0.43 against grid RM 0.509 per kWh",
    demo: true,
  },
  // 13,200 MWh a year ÷ 9.68 MWp, across 46 federal premises.
  specificYield: {
    value: 13_200 / 9.68,
    unit: "kWh/kWp a year",
    source: "KKR press release, 14 Oct 2026: 13,200 MWh a year from 9.68 MWp",
    demo: false,
  },
};
