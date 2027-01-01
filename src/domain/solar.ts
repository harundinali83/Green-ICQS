import { z } from "zod";
import { MONTHS_PER_YEAR, type EnergyOverview } from "./energy";
import { DEMO_FACTORS, SOLAR_FACTORS, SOLAR_TARGET, type SavingsFactors, type SolarFactors } from "./factors";
import { kgToTonnes } from "./savings";

// The planned solar system at the pilot site (GI-36). Nothing is installed yet:
// every figure is a projection. Pure functions: the electricity use, the
// sunshine and the factors come in, nothing is read here.
//
//   generated kWh/yr  = yearly use × coverage
//   generated kWh/mo  = generated kWh/yr × that month's share of the year's sunshine
//   grid bill avoided = kWh × electricity tariff
//   net saving        = grid bill avoided × SARE discount (MOHA still pays for solar kWh)
//   kgCO₂e avoided    = kWh × grid emission factor
//
// All generation is taken as used on site; exports to the grid are not modelled.

/** `data/solar-irradiance.json`: average kWh/m² a day for each month, January first. */
export const SolarIrradianceSchema = z.object({
  location: z.string().min(1),
  source: z.string().min(1),
  unit: z.literal("kWh/m²/day"),
  monthlyDailyAverage: z.array(z.number().positive()).length(MONTHS_PER_YEAR),
});
export type SolarIrradiance = z.infer<typeof SolarIrradianceSchema>;

/** The coverages the page offers: both ends of the target and its middle. */
export const SOLAR_SCENARIOS = [
  SOLAR_TARGET.lowerPercent,
  (SOLAR_TARGET.lowerPercent + SOLAR_TARGET.upperPercent) / 2,
  SOLAR_TARGET.upperPercent,
] as const;

export type TargetStatus = "below" | "within" | "above";

/** An amount of solar electricity and what it is worth. */
export interface SolarValue {
  generatedKWh: number;
  /** What the same kWh would have cost from the grid. */
  gridBillAvoidedRM: number;
  /** What is left after paying the SARE provider for the solar kWh. */
  netSavingRM: number;
  avoidedTCO2e: number;
}

export interface SolarMonth extends SolarValue {
  /** 0 = January. */
  month: number;
  consumptionKWh: number;
  /** Generated ÷ consumption, in percent. */
  coveragePercent: number;
  status: TargetStatus;
}

export interface SolarProjection extends SolarValue {
  coveragePercent: number;
  /** Electricity still bought from the grid. */
  gridKWh: number;
  /** Panel capacity needed to generate this much. */
  capacityMWp: number;
  months: SolarMonth[];
}

export function solarValue(
  generatedKWh: number,
  factors: SavingsFactors = DEMO_FACTORS,
  solar: SolarFactors = SOLAR_FACTORS,
): SolarValue {
  const gridBillAvoidedRM = generatedKWh * factors.electricityTariff.value;
  return {
    generatedKWh,
    gridBillAvoidedRM,
    netSavingRM: gridBillAvoidedRM * solar.sareDiscount.value,
    avoidedTCO2e: kgToTonnes(generatedKWh * factors.gridEmissionFactor.value),
  };
}

/** Where a coverage sits against the target; both ends count as within it. */
export function targetStatus(coveragePercent: number): TargetStatus {
  // Compared at the one decimal the screen shows, so the two never disagree.
  const shown = Math.round(coveragePercent * 10) / 10;
  if (shown < SOLAR_TARGET.lowerPercent) return "below";
  return shown > SOLAR_TARGET.upperPercent ? "above" : "within";
}

/** Each month's share of the year's sunshine; the shares add up to 1. */
export function sunshineShares(year: number, dailyAverages: readonly number[]): number[] {
  const totals = dailyAverages.map((perDay, month) => perDay * new Date(Date.UTC(year, month + 1, 0)).getUTCDate());
  const sum = totals.reduce((a, b) => a + b, 0);
  return totals.map((t) => t / sum);
}

export function projectSolar(
  energy: Pick<EnergyOverview, "year" | "pilot" | "months">,
  irradiance: SolarIrradiance,
  coveragePercent: number,
  factors: SavingsFactors = DEMO_FACTORS,
  solar: SolarFactors = SOLAR_FACTORS,
): SolarProjection {
  if (!(coveragePercent >= 0 && coveragePercent <= 100)) {
    throw new RangeError(`coveragePercent must be 0–100, got ${coveragePercent}`);
  }
  const generatedKWh = (energy.pilot.kWh * coveragePercent) / 100;
  const shares = sunshineShares(energy.year, irradiance.monthlyDailyAverage);
  return {
    coveragePercent,
    ...solarValue(generatedKWh, factors, solar),
    gridKWh: energy.pilot.kWh - generatedKWh,
    capacityMWp: generatedKWh / solar.specificYield.value / 1000,
    months: energy.months.map(({ month, kWh }) => {
      const monthKWh = generatedKWh * shares[month];
      const coverage = kWh > 0 ? (monthKWh / kWh) * 100 : 0;
      return {
        month,
        consumptionKWh: kWh,
        ...solarValue(monthKWh, factors, solar),
        coveragePercent: coverage,
        status: targetStatus(coverage),
      };
    }),
  };
}
