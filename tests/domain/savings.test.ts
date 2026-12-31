import { describe, expect, it } from "vitest";
import { DEMO_FACTORS, SavingsFactorsSchema, type SavingsFactors } from "@/domain/factors";
import {
  roundDailyExcess,
  allAssumptions,
  annualisedRunRate,
  dailyImpact,
  estimateSavings,
  excessPerDay,
  kgToTonnes,
  targetProgress,
} from "@/domain/savings";
import { SavingsEstimateSchema } from "@/domain/types";

// Worked examples from ticket GI-05 and the mockups (work-order, resolve,
// anomaly and report screens).

const WO_031 = "00000000-0000-4000-8000-000000000031";
const WO_027 = "00000000-0000-4000-8000-000000000027";
const WO_025 = "00000000-0000-4000-8000-000000000025";
const WO_022 = "00000000-0000-4000-8000-000000000022";

function withFactor(patch: Partial<SavingsFactors>): SavingsFactors {
  return { ...DEMO_FACTORS, ...patch };
}

describe("factors", () => {
  it("are the values set on GI-29 and GI-33, each with a source", () => {
    expect(SavingsFactorsSchema.parse(DEMO_FACTORS)).toEqual(DEMO_FACTORS);
    expect(DEMO_FACTORS.electricityTariff.value).toBe(0.454);
    expect(DEMO_FACTORS.waterTariff.value).toBe(5.3);
    expect(DEMO_FACTORS.gridEmissionFactor.value).toBe(0.739);
    expect(DEMO_FACTORS.durationAvoided.value).toBe(30);
    for (const f of Object.values(DEMO_FACTORS)) {
      expect(f.demo).toBe(false);
      expect(f.source.length).toBeGreaterThan(0);
    }
  });

  it("reject a zero or negative factor", () => {
    const bad = withFactor({ electricityTariff: { ...DEMO_FACTORS.electricityTariff, value: 0 } });
    expect(SavingsFactorsSchema.safeParse(bad).success).toBe(false);
  });
});

describe("WO-031: 1,840 kWh/day × 30 days", () => {
  const s = estimateSavings({ workOrderId: WO_031, unit: "kWh", perDay: 1840 });

  it("gives 55,200 kWh, RM 25,061 and 40.8 tCO₂e", () => {
    expect(s.avoidedKWh).toBe(55_200);
    expect(s.avoidedM3).toBe(0);
    expect(s.savedRM).toBeCloseTo(25_060.8, 6);
    expect(s.avoidedKgCO2e).toBeCloseTo(40_792.8, 6);
    expect(kgToTonnes(s.avoidedKgCO2e).toFixed(1)).toBe("40.8");
  });

  it("is a valid SavingsEstimate that lists its assumptions", () => {
    expect(SavingsEstimateSchema.parse(s)).toEqual(s);
    expect(s.assumptions).toEqual([
      "Electricity tariff: RM 0.454/kWh (Energy Commission RP4 base tariff, Peninsular Malaysia, Jul 2025–Dec 2027)",
      "Grid emission factor: 0.739 kgCO₂e/kWh (JKR solar benchmark, derived from 791 tCO₂e per 1,070 MWh in the KKR press release, 2026)",
      "Duration avoided: 30 days of excess per resolved anomaly (modelling assumption, configurable)",
      "Excess avoided: 1840 kWh/day × 30 days",
    ]);
  });
});

describe("A-101: 1,840 kWh/day excess", () => {
  const d = dailyImpact({ unit: "kWh", perDay: 1840 });

  it("costs about RM 840/day and 1.36 tCO₂e/day", () => {
    expect(d.rmPerDay).toBeCloseTo(835.36, 6);
    expect(Math.round(d.rmPerDay / 10) * 10).toBe(840);
    expect(kgToTonnes(d.kgCO2ePerDay).toFixed(2)).toBe("1.36");
    expect(d.assumptions).toHaveLength(2);
  });

  it("comes from hourly excess × the hours a day the rule applies", () => {
    expect(excessPerDay(1840 / 24)).toBeCloseTo(1840, 9);
    expect(excessPerDay(160, 11.5)).toBe(1840);
    expect(() => excessPerDay(10, 0)).toThrow(RangeError);
    expect(() => excessPerDay(10, 25)).toThrow(RangeError);
    expect(() => excessPerDay(-1)).toThrow(RangeError);
  });
});

describe("WO-022: a water-only order (22 m³/day)", () => {
  const s = estimateSavings({ workOrderId: WO_022, unit: "m3", perDay: 22 });

  it("gives RM and m³ but zero tCO₂e", () => {
    expect(s.avoidedM3).toBe(660);
    expect(s.avoidedKWh).toBe(0);
    expect(s.savedRM).toBeCloseTo(3_498, 6);
    expect(s.avoidedKgCO2e).toBe(0);
    expect(s.assumptions).toContain("Water tariff: RM 5.30/m³ (Ranhill SAJ non-domestic tariff above 35 m³, from Aug 2025)");
    expect(s.assumptions).toContain("Emissions: electricity only; water savings count no CO₂e");
    expect(s.assumptions.join(" ")).not.toMatch(/Grid emission factor|Electricity tariff/);
  });
});

describe("changing a factor", () => {
  const input = { workOrderId: WO_031, unit: "kWh", perDay: 1840 } as const;

  it("changes every figure that uses the tariff, and its assumption text", () => {
    const f = withFactor({ electricityTariff: { ...DEMO_FACTORS.electricityTariff, value: 0.6 } });
    const s = estimateSavings(input, f);
    expect(s.savedRM).toBeCloseTo(33_120, 6);
    expect(s.avoidedKgCO2e).toBeCloseTo(40_792.8, 6);
    expect(s.assumptions[0]).toBe(
      "Electricity tariff: RM 0.60/kWh (Energy Commission RP4 base tariff, Peninsular Malaysia, Jul 2025–Dec 2027)",
    );
    expect(dailyImpact(input, f).rmPerDay).toBeCloseTo(1_104, 6);
    expect(allAssumptions(f)[0]).toContain("RM 0.60/kWh");
  });

  it("changes CO₂e when the grid factor changes, and shows extra decimals", () => {
    const f = withFactor({ gridEmissionFactor: { ...DEMO_FACTORS.gridEmissionFactor, value: 0.774 } });
    const s = estimateSavings(input, f);
    expect(s.savedRM).toBeCloseTo(25_060.8, 6);
    expect(s.avoidedKgCO2e).toBeCloseTo(42_724.8, 6);
    expect(s.assumptions[1]).toContain("0.774 kgCO₂e/kWh");
  });

  it("changes the water figures when the water tariff changes", () => {
    const f = withFactor({ waterTariff: { ...DEMO_FACTORS.waterTariff, value: 3 } });
    const s = estimateSavings({ workOrderId: WO_022, unit: "m3", perDay: 22 }, f);
    expect(s.savedRM).toBeCloseTo(1_980, 6);
    expect(s.assumptions[0]).toContain("RM 3/m³");
  });

  it("changes avoided units, RM, CO₂e and the run-rate when the duration changes", () => {
    const f = withFactor({ durationAvoided: { ...DEMO_FACTORS.durationAvoided, value: 60 } });
    const s = estimateSavings(input, f);
    expect(s.avoidedKWh).toBe(110_400);
    expect(s.savedRM).toBeCloseTo(50_121.6, 6);
    expect(s.avoidedKgCO2e).toBeCloseTo(81_585.6, 6);
    expect(s.assumptions).toContain("Duration avoided: 60 days of excess per resolved anomaly (modelling assumption, configurable)");
    // Daily value is unchanged: 60 days of savings ÷ 60 days.
    expect(annualisedRunRate([s], f).rmPerDay).toBeCloseTo(835.36, 6);
  });

  it("adds a demo note to a factor that is not confirmed", () => {
    const f = withFactor({
      electricityTariff: { value: 0.51, unit: "RM/kWh", source: "confirm against the TNB tariff", demo: true },
      durationAvoided: { ...DEMO_FACTORS.durationAvoided, demo: true },
    });
    expect(allAssumptions(f)[0]).toBe("Electricity tariff: RM 0.51/kWh (demo value, confirm against the TNB tariff)");
    expect(allAssumptions(f)[3]).toBe("Duration avoided: 30 days of excess per resolved anomaly (demo assumption)");
  });
});

describe("report: run-rate and progress to target", () => {
  const resolved = [
    estimateSavings({ workOrderId: WO_031, unit: "kWh", perDay: 1840 }),
    estimateSavings({ workOrderId: WO_027, unit: "kWh", perDay: 260 }),
    estimateSavings({ workOrderId: WO_025, unit: "kWh", perDay: 540 }),
    estimateSavings({ workOrderId: WO_022, unit: "m3", perDay: 22 }),
  ];

  it("matches the report table totals", () => {
    const sum = (k: "avoidedKWh" | "avoidedM3" | "savedRM" | "avoidedKgCO2e") =>
      resolved.reduce((t, s) => t + s[k], 0);
    expect(sum("avoidedKWh")).toBe(79_200);
    expect(sum("avoidedM3")).toBe(660);
    expect(sum("savedRM")).toBeCloseTo(39_454.8, 6);
    expect(kgToTonnes(sum("avoidedKgCO2e")).toFixed(1)).toBe("58.5");
    expect(resolved.map((s) => Math.round(s.savedRM))).toEqual([25_061, 3_541, 7_355, 3_498]);
  });

  it("annualises the daily excess avoided × 365: RM 0.48M a year", () => {
    const r = annualisedRunRate(resolved);
    expect(r.rmPerDay).toBeCloseTo(1_315.16, 6);
    expect(r.rmPerYear).toBeCloseTo(480_033.4, 6);
    expect(r.assumptions).toContain("Annualising: daily excess avoided × 365");
    expect(annualisedRunRate([]).rmPerYear).toBe(0);
  });

  it("is 12.0% of the RM 4.0M lower target", () => {
    const p = targetProgress(annualisedRunRate(resolved).rmPerYear);
    expect((p.shareOfLowerTarget * 100).toFixed(1)).toBe("12.0");
    expect(p.shareOfUpperTarget).toBeCloseTo(480_033.4 / 5_300_000, 9);
    expect((p.lowerTargetPosition * 100).toFixed(1)).toBe("75.5");
    expect(p.barFill).toBeCloseTo(480_033.4 / 5_300_000, 9);
    expect(p.assumptions[0]).toBe("Target: 15–20% utility reduction = RM 4.0M – 5.3M per year");
  });

  it("caps the bar at full once the upper target is passed", () => {
    expect(targetProgress(6_000_000).barFill).toBe(1);
    expect(() => targetProgress(-1)).toThrow(RangeError);
  });

  it("lists the report screen's assumptions", () => {
    expect(allAssumptions()).toEqual([
      "Electricity tariff: RM 0.454/kWh (Energy Commission RP4 base tariff, Peninsular Malaysia, Jul 2025–Dec 2027)",
      "Water tariff: RM 5.30/m³ (Ranhill SAJ non-domestic tariff above 35 m³, from Aug 2025)",
      "Grid emission factor: 0.739 kgCO₂e/kWh (JKR solar benchmark, derived from 791 tCO₂e per 1,070 MWh in the KKR press release, 2026)",
      "Duration avoided: 30 days of excess per resolved anomaly (modelling assumption, configurable)",
      "Annualising: daily excess avoided × 365",
    ]);
  });
});

describe("invalid input", () => {
  it("rejects negative or non-finite excess", () => {
    expect(() => dailyImpact({ unit: "kWh", perDay: -5 })).toThrow(RangeError);
    expect(() => estimateSavings({ workOrderId: WO_031, unit: "kWh", perDay: Number.NaN })).toThrow(RangeError);
  });
});

describe("roundDailyExcess (GI-14: stored savings use the rounded daily excess)", () => {
  it("rounds to the nearest 10 units", () => {
    expect(roundDailyExcess(1839.5086)).toBe(1840); // A-101 → RM 25,061 over 30 days
    expect(roundDailyExcess(316.35)).toBe(320);
    expect(roundDailyExcess(100.68)).toBe(100);
    expect(roundDailyExcess(73.97)).toBe(70);
    expect(roundDailyExcess(0)).toBe(0);
  });

  it("rounds a half up", () => {
    expect(roundDailyExcess(1835)).toBe(1840);
  });

  it("rejects a negative or non-finite excess", () => {
    expect(() => roundDailyExcess(-1)).toThrow(RangeError);
    expect(() => roundDailyExcess(Number.NaN)).toThrow(RangeError);
  });
});
