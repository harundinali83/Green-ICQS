import { z } from "zod";
import { DEMO_FACTORS, type SavingsFactors } from "./factors";
import { kgToTonnes } from "./savings";

// Monthly electricity use and its carbon (GI-33). Pure functions: the data and
// the factors come in, nothing is read here.
//
//   kgCO₂e = kWh × grid emission factor

export const MONTHS_PER_YEAR = 12;

const YearSchema = z.array(z.number().nonnegative()).length(MONTHS_PER_YEAR);

/** `data/monthly-electricity.json`: kWh for each month of the year, January first. */
export const MonthlyElectricitySchema = z
  .object({
    year: z.int(),
    /** The pilot site. */
    pilot: z.object({ complexId: z.string().min(1), monthlyKWh: YearSchema }),
    /** Every ICQS complex together, the pilot site included. */
    portfolio: z.object({ complexCount: z.int().positive(), monthlyKWh: YearSchema }),
  })
  .refine((e) => e.portfolio.monthlyKWh.every((total, i) => e.pilot.monthlyKWh[i] <= total), {
    error: "The pilot site cannot use more than the portfolio in any month",
  });
export type MonthlyElectricity = z.infer<typeof MonthlyElectricitySchema>;

/** An amount of electricity and the emissions it causes. */
export interface EnergyCarbon {
  kWh: number;
  tCO2e: number;
}

export interface PilotEnergy extends EnergyCarbon {
  id: string;
  name: string;
  shortName: string;
  /** The pilot site's year ÷ the portfolio's year, 0–1. */
  shareOfPortfolio: number;
}

export interface EnergyMonth extends EnergyCarbon {
  /** 0 = January. */
  month: number;
}

export interface EnergyOverview {
  year: number;
  pilot: PilotEnergy;
  portfolio: EnergyCarbon & { complexCount: number };
  /** The pilot site, month by month. */
  months: EnergyMonth[];
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

export function toEnergyCarbon(kWh: number, factors: SavingsFactors = DEMO_FACTORS): EnergyCarbon {
  return { kWh, tCO2e: kgToTonnes(kWh * factors.gridEmissionFactor.value) };
}

export function buildEnergyOverview(
  electricity: MonthlyElectricity,
  names: readonly { id: string; name: string; shortName: string }[],
  factors: SavingsFactors = DEMO_FACTORS,
): EnergyOverview {
  const { pilot, portfolio, year } = electricity;
  const named = names.find((n) => n.id === pilot.complexId);
  if (!named) throw new Error(`The electricity data names an unknown complex: ${pilot.complexId}`);

  const pilotKWh = sum(pilot.monthlyKWh);
  const portfolioKWh = sum(portfolio.monthlyKWh);
  return {
    year,
    pilot: {
      id: named.id,
      name: named.name,
      shortName: named.shortName,
      ...toEnergyCarbon(pilotKWh, factors),
      shareOfPortfolio: pilotKWh / portfolioKWh,
    },
    portfolio: { ...toEnergyCarbon(portfolioKWh, factors), complexCount: portfolio.complexCount },
    months: pilot.monthlyKWh.map((kWh, month) => ({ month, ...toEnergyCarbon(kWh, factors) })),
  };
}

// --------------------------------------------------------------- calculator

export const CarbonInputSchema = z.object({
  kWh: z
    .number({ error: "Enter the electricity use in kWh, e.g. 1,000,000" })
    .nonnegative({ error: "Electricity use cannot be negative" })
    .max(1_000_000_000, { error: "Enter 1,000,000,000 kWh or less" }),
  savingPercent: z
    .number({ error: "Enter a saving between 0 and 100%, e.g. 7.5" })
    .min(0, { error: "Enter a saving between 0 and 100%" })
    .max(100, { error: "Enter a saving between 0 and 100%" }),
});
export type CarbonInput = z.infer<typeof CarbonInputSchema>;

export interface CarbonResult {
  /** Emissions of the whole use, before any saving. */
  baselineKgCO2e: number;
  savedKWh: number;
  savedKgCO2e: number;
  savedRM: number;
}

export function calculateCarbon(input: CarbonInput, factors: SavingsFactors = DEMO_FACTORS): CarbonResult {
  const { kWh, savingPercent } = CarbonInputSchema.parse(input);
  const savedKWh = (kWh * savingPercent) / 100;
  return {
    baselineKgCO2e: kWh * factors.gridEmissionFactor.value,
    savedKWh,
    savedKgCO2e: savedKWh * factors.gridEmissionFactor.value,
    savedRM: savedKWh * factors.electricityTariff.value,
  };
}
