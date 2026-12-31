import { describe, expect, it } from "vitest";
import {
  buildEnergyOverview,
  calculateCarbon,
  CarbonInputSchema,
  MonthlyElectricitySchema,
} from "@/domain/energy";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatGwh, formatMonth } from "@/domain/format";
import { getEnergyOverview } from "@/server/energy";

// GI-33: monthly electricity and its carbon.

const names = [{ id: "a", name: "Complex A", shortName: "A" }];
const year = (kWh: number) => Array<number>(12).fill(kWh);
const data = (a: number[], all: number[]) => ({
  year: 2026,
  pilot: { complexId: "a", monthlyKWh: a },
  portfolio: { complexCount: 2, monthlyKWh: all },
});

describe("the electricity data", () => {
  const energy = getEnergyOverview();

  // Yearly totals as printed in the ICQS electricity consumption report, 2026.
  it("has Bangunan Sultan Iskandar as the pilot site, at the report's yearly total", () => {
    expect(energy.pilot).toMatchObject({ id: "bsi-johor", name: "Bangunan Sultan Iskandar", kWh: 30_627_640 });
  });
  it("matches the report's total for all 19 complexes", () => {
    expect(energy.portfolio).toMatchObject({ complexCount: 19, kWh: 52_017_089 });
  });
  it("gives the pilot 22,634 tCO₂e a year and 58.9% of ICQS electricity", () => {
    expect(energy.pilot.tCO2e).toBeCloseTo(22_633.8, 1);
    expect(energy.pilot.shareOfPortfolio).toBeCloseTo(0.5888, 4);
  });
  it("has 12 months that add up to the year", () => {
    expect(energy.months).toHaveLength(12);
    expect(energy.months.reduce((s, m) => s + m.kWh, 0)).toBe(energy.pilot.kWh);
  });
});

describe("buildEnergyOverview", () => {
  it("uses the factor it is given", () => {
    const factors = { ...DEMO_FACTORS, gridEmissionFactor: { ...DEMO_FACTORS.gridEmissionFactor, value: 0.5 } };
    expect(buildEnergyOverview(data(year(10), year(20)), names, factors).pilot).toEqual({
      ...names[0],
      kWh: 120,
      tCO2e: 0.06,
      shareOfPortfolio: 0.5,
    });
  });
  it("rejects data for an unknown complex", () => {
    expect(() => buildEnergyOverview(data(year(1), year(1)), [])).toThrow(/unknown complex: a/);
  });
});

describe("MonthlyElectricitySchema", () => {
  const valid = (input: unknown) => MonthlyElectricitySchema.safeParse(input).success;
  it("needs 12 non-negative months, within the portfolio", () => {
    expect(valid(data(year(1), year(1)))).toBe(true);
    expect(valid(data(year(2), year(1)))).toBe(false);
    expect(valid(data(year(1).slice(1), year(1)))).toBe(false);
    expect(valid(data([-1, ...year(1).slice(1)], year(1)))).toBe(false);
  });
});

describe("calculateCarbon", () => {
  it("gives BSI's 15% and 20% savings as in the Carbon Literacy form", () => {
    const at = (savingPercent: number) => calculateCarbon({ kWh: 30_627_640, savingPercent });
    expect(Math.round(at(15).savedKgCO2e)).toBe(3_395_074);
    expect(Math.round(at(20).savedKgCO2e)).toBe(4_526_765);
    expect(at(15).savedKWh).toBeCloseTo(4_594_146, 3);
    expect(at(15).savedRM).toBeCloseTo(4_594_146 * 0.454, 3);
    expect(at(0)).toMatchObject({ savedKWh: 0, savedKgCO2e: 0, savedRM: 0 });
  });
  it.each([
    [{ kWh: -1, savingPercent: 1 }],
    [{ kWh: Number.NaN, savingPercent: 1 }],
    [{ kWh: 2e9, savingPercent: 1 }],
    [{ kWh: 1, savingPercent: 101 }],
    [{ kWh: 1, savingPercent: -1 }],
  ])("rejects %o", (input) => {
    expect(CarbonInputSchema.safeParse(input).success).toBe(false);
  });
});

describe("formats", () => {
  it("prints GWh and month names", () => {
    expect(formatGwh(30_627_640)).toBe("30.63 GWh");
    expect(formatGwh(null)).toBe("—");
    expect([formatMonth(0), formatMonth(11), formatMonth(12)]).toEqual(["Jan", "Dec", "—"]);
  });
});
