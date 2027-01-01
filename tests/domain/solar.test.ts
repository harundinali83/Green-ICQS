import { describe, expect, it } from "vitest";
import { SOLAR_FACTORS, SolarFactorsSchema } from "@/domain/factors";
import { projectSolar, SolarIrradianceSchema, solarValue, sunshineShares, targetStatus } from "@/domain/solar";
import { getEnergyOverview } from "@/server/energy";
import { getSolarOverview } from "@/server/solar";

// GI-36: projected solar at the pilot site.

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const solar = getSolarOverview();
const [low, mid, high] = solar.scenarios;

describe("the solar scenarios", () => {
  it("covers the 25–35% target", () => {
    expect(solar.scenarios.map((s) => s.coveragePercent)).toEqual([25, 30, 35]);
  });
  it("avoids the emissions in the Carbon Literacy form", () => {
    expect(Math.round(low.avoidedTCO2e * 1000)).toBe(5_658_456);
    expect(Math.round(high.avoidedTCO2e * 1000)).toBe(7_921_839);
  });
  it("gives kWh, RM and system size at 30%", () => {
    expect(mid.generatedKWh).toBeCloseTo(9_188_292, 3);
    expect(mid.gridKWh).toBeCloseTo(30_627_640 - 9_188_292, 3);
    expect(mid.gridBillAvoidedRM).toBeCloseTo(9_188_292 * 0.454, 3);
    expect(mid.netSavingRM).toBeCloseTo(9_188_292 * 0.454 * (1 - 0.43 / 0.509), 3);
    expect(Math.round(mid.netSavingRM)).toBe(647_441);
    expect(Math.round(mid.months[0].generatedKWh)).toBe(766_203);
    expect(mid.capacityMWp).toBeCloseTo(6.74, 2);
  });
  it("has 12 months that add up to the year", () => {
    for (const s of solar.scenarios) {
      expect(s.months).toHaveLength(12);
      expect(sum(s.months.map((m) => m.generatedKWh))).toBeCloseTo(s.generatedKWh, 3);
      expect(sum(s.months.map((m) => m.netSavingRM))).toBeCloseTo(s.netSavingRM, 3);
      expect(sum(s.months.map((m) => m.avoidedTCO2e))).toBeCloseTo(s.avoidedTCO2e, 6);
    }
  });
});

describe("targetStatus", () => {
  it.each([
    [24.94, "below"],
    [24.96, "within"],
    [25, "within"],
    [35, "within"],
    [35.04, "within"],
    [35.1, "above"],
  ])("%s%% is %s", (percent, expected) => {
    expect(targetStatus(percent)).toBe(expected);
  });
});

describe("sunshineShares", () => {
  it("weighs each month by its days, leap years included", () => {
    const even = Array<number>(12).fill(4);
    expect(sunshineShares(2026, even)[1]).toBeCloseTo(28 / 365, 10);
    expect(sunshineShares(2028, even)[1]).toBeCloseTo(29 / 366, 10);
    expect(sum(sunshineShares(2026, even))).toBeCloseTo(1, 10);
  });
});

describe("projectSolar", () => {
  const irradiance = { location: "x", source: "x", unit: "kWh/m²/day" as const, monthlyDailyAverage: Array<number>(12).fill(4) };
  it("rejects a share outside 0–100", () => {
    for (const bad of [-1, 101, Number.NaN]) expect(() => projectSolar(getEnergyOverview(), irradiance, bad)).toThrow(RangeError);
  });
  it("is worth nothing at zero", () => {
    expect(solarValue(0)).toEqual({ generatedKWh: 0, gridBillAvoidedRM: 0, netSavingRM: 0, avoidedTCO2e: 0 });
  });
  it("validates its data and factors", () => {
    expect(SolarIrradianceSchema.safeParse({ ...irradiance, monthlyDailyAverage: [1] }).success).toBe(false);
    expect(SolarFactorsSchema.safeParse(SOLAR_FACTORS).success).toBe(true);
  });
});
