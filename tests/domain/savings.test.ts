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
  it("are the GI-05 demo values, each with a source and a demo flag", () => {
    expect(SavingsFactorsSchema.parse(DEMO_FACTORS)).toEqual(DEMO_FACTORS);
    expect(DEMO_FACTORS.electricityTariff.value).toBe(0.51);
    expect(DEMO_FACTORS.waterTariff.value).toBe(2.8);
    expect(DEMO_FACTORS.gridEmissionFactor.value).toBe(0.76);
    expect(DEMO_FACTORS.durationAvoided.value).toBe(30);
    for (const f of Object.values(DEMO_FACTORS)) {
      expect(f.demo).toBe(true);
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

  it("gives 55,200 kWh, RM 28,152 and 42.0 tCO₂e", () => {
    expect(s.avoidedKWh).toBe(55_200);
    expect(s.avoidedM3).toBe(0);
    expect(s.savedRM).toBeCloseTo(28_152, 6);
    expect(s.avoidedKgCO2e).toBeCloseTo(41_952, 6);
    expect(kgToTonnes(s.avoidedKgCO2e).toFixed(1)).toBe("42.0");
  });

  it("is a valid SavingsEstimate that lists its assumptions", () => {
    expect(SavingsEstimateSchema.parse(s)).toEqual(s);
    expect(s.assumptions).toEqual([
      "Electricity tariff: RM 0.51/kWh (demo value, confirm against the published TNB tariff)",
      "Grid emission factor: 0.76 kgCO₂e/kWh (demo value, confirm against the published Malaysian grid emission factor)",
      "Duration avoided: 30 days of excess per resolved anomaly (demo assumption)",
      "Excess avoided: 1840 kWh/day × 30 days",
    ]);
  });
});

describe("A-101: 1,840 kWh/day excess", () => {
  const d = dailyImpact({ unit: "kWh", perDay: 1840 });

  it("costs about RM 940/day and 1.40 tCO₂e/day", () => {
    expect(d.rmPerDay).toBeCloseTo(938.4, 6);
    expect(Math.round(d.rmPerDay / 10) * 10).toBe(940);
    expect(kgToTonnes(d.kgCO2ePerDay).toFixed(2)).toBe("1.40");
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
    expect(s.savedRM).toBeCloseTo(1_848, 6);
    expect(s.avoidedKgCO2e).toBe(0);
    expect(s.assumptions).toContain("Water tariff: RM 2.80/m³ (demo value, confirm with the state water operator)");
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
    expect(s.avoidedKgCO2e).toBeCloseTo(41_952, 6);
    expect(s.assumptions[0]).toBe(
      "Electricity tariff: RM 0.60/kWh (demo value, confirm against the published TNB tariff)",
    );
    expect(dailyImpact(input, f).rmPerDay).toBeCloseTo(1_104, 6);
    expect(allAssumptions(f)[0]).toContain("RM 0.60/kWh");
  });

  it("changes CO₂e when the grid factor changes, and shows extra decimals", () => {
    const f = withFactor({ gridEmissionFactor: { ...DEMO_FACTORS.gridEmissionFactor, value: 0.774 } });
    const s = estimateSavings(input, f);
    expect(s.savedRM).toBeCloseTo(28_152, 6);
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
    expect(s.savedRM).toBeCloseTo(56_304, 6);
    expect(s.avoidedKgCO2e).toBeCloseTo(83_904, 6);
    expect(s.assumptions).toContain("Duration avoided: 60 days of excess per resolved anomaly (demo assumption)");
    // Daily value is unchanged: 60 days of savings ÷ 60 days.
    expect(annualisedRunRate([s], f).rmPerDay).toBeCloseTo(938.4, 6);
  });

  it("drops the demo note once a factor is confirmed", () => {
    const f = withFactor({
      electricityTariff: { value: 0.51, unit: "RM/kWh", source: "TNB tariff schedule", demo: false },
    });
    expect(allAssumptions(f)[0]).toBe("Electricity tariff: RM 0.51/kWh (TNB tariff schedule)");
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
    expect(sum("savedRM")).toBeCloseTo(42_240, 6);
    expect(kgToTonnes(sum("avoidedKgCO2e")).toFixed(1)).toBe("60.2");
    expect(resolved.map((s) => Math.round(s.savedRM))).toEqual([28_152, 3_978, 8_262, 1_848]);
  });

  it("annualises the daily excess avoided × 365: RM 0.51M a year", () => {
    const r = annualisedRunRate(resolved);
    expect(r.rmPerDay).toBeCloseTo(1_408, 6);
    expect(r.rmPerYear).toBeCloseTo(513_920, 6);
    expect(r.assumptions).toContain("Annualising: daily excess avoided × 365");
    expect(annualisedRunRate([]).rmPerYear).toBe(0);
  });

  it("is 12.8% of the RM 4.0M lower target", () => {
    const p = targetProgress(annualisedRunRate(resolved).rmPerYear);
    expect((p.shareOfLowerTarget * 100).toFixed(1)).toBe("12.8");
    expect(p.shareOfUpperTarget).toBeCloseTo(513_920 / 5_300_000, 9);
    expect((p.lowerTargetPosition * 100).toFixed(1)).toBe("75.5");
    expect(p.barFill).toBeCloseTo(513_920 / 5_300_000, 9);
    expect(p.assumptions[0]).toBe("Target: 15–20% utility reduction = RM 4.0M – 5.3M per year");
  });

  it("caps the bar at full once the upper target is passed", () => {
    expect(targetProgress(6_000_000).barFill).toBe(1);
    expect(() => targetProgress(-1)).toThrow(RangeError);
  });

  it("lists the report screen's assumptions", () => {
    expect(allAssumptions()).toEqual([
      "Electricity tariff: RM 0.51/kWh (demo value, confirm against the published TNB tariff)",
      "Water tariff: RM 2.80/m³ (demo value, confirm with the state water operator)",
      "Grid emission factor: 0.76 kgCO₂e/kWh (demo value, confirm against the published Malaysian grid emission factor)",
      "Duration avoided: 30 days of excess per resolved anomaly (demo assumption)",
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
    expect(roundDailyExcess(1839.5086)).toBe(1840); // A-101 → RM 28,152 over 30 days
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
