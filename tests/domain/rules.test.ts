import { describe, expect, it } from "vitest";
import {
  DEFAULT_RULES_CONFIG,
  RULES,
  RulesConfigSchema,
  ahuOverconsumption,
  anomalyId,
  excessRMPerDay,
  formatHourWindow,
  hoursInWindow,
  isInHourWindow,
  offHoursLoad,
  offHoursWindowFor,
  runRules,
  severityForRMPerDay,
  severityReason,
  type RulesConfig,
} from "@/domain/rules";
import { DEMO_FACTORS } from "@/domain/factors";
import { hourOfWeek, localHour, toLocalIso } from "@/domain/time";
import {
  DetectedAnomalySchema,
  HOURS_PER_WEEK,
  type Baseline,
  type Meter,
  type Reading,
} from "@/domain/types";

// GI-07: rule engine, ahu-overconsumption and off-hours-load.

const HOUR_MS = 60 * 60 * 1000;
/** Thursday 26 November 2026, local midnight. */
const T0 = Date.parse("2026-11-26T00:00:00+08:00");

const ahu: Meter = {
  id: "bsi-ahu-3",
  complexId: "bsi-johor",
  name: "AHU-3",
  location: "Zone A",
  utility: "electricity",
  system: "AHU",
  unit: "kWh",
};
const lighting: Meter = {
  id: "bsi-light-1",
  complexId: "bsi-johor",
  name: "Lighting-1",
  location: "Zone B",
  utility: "electricity",
  system: "lighting",
  unit: "kWh",
};

function flatBaseline(meterId: string, value: number | null): Baseline {
  return {
    meterId,
    method: "hour-of-week-median",
    windowWeeks: 4,
    weeksOfData: 4,
    expected: Array.from({ length: HOURS_PER_WEEK }, () => value),
  };
}

/** Hourly readings from T0 for `hours` hours; `value(i, localHour)` gives each one. */
function hourly(meterId: string, hours: number, value: (i: number, hour: number) => number): Reading[] {
  return Array.from({ length: hours }, (_, i) => {
    const timestamp = toLocalIso(new Date(T0 + i * HOUR_MS));
    return { meterId, timestamp, value: value(i, localHour(timestamp)) };
  });
}

const at = (i: number) => toLocalIso(new Date(T0 + i * HOUR_MS));

function run(meter: Meter, readings: Reading[], baseline: Baseline, config?: RulesConfig) {
  return runRules({ meters: [meter], readings, baselines: [baseline], config });
}

// ------------------------------------------------------------------- config

describe("rules/config", () => {
  it("the default config is valid and holds the decided thresholds", () => {
    expect(RulesConfigSchema.parse(DEFAULT_RULES_CONFIG)).toEqual(DEFAULT_RULES_CONFIG);
    expect(DEFAULT_RULES_CONFIG.ahuOverconsumption).toEqual({ multiplier: 1.25, minConsecutiveHours: 6 });
    expect(DEFAULT_RULES_CONFIG.offHoursLoad).toEqual({ multiplier: 1.2, minConsecutiveHours: 3 });
    for (const id of ["bsi-johor", "ksab", "bkh", "unknown-complex"]) {
      expect(offHoursWindowFor(id, DEFAULT_RULES_CONFIG)).toEqual({ startHour: 22, endHour: 6 });
    }
  });

  it("rejects severity bands that are not in falling order", () => {
    const bad = {
      ...DEFAULT_RULES_CONFIG,
      severityBands: [
        { severity: "high", aboveRMPerDay: 200 },
        { severity: "critical", aboveRMPerDay: 500 },
      ],
    };
    expect(RulesConfigSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a multiplier of 1 or less and an empty window", () => {
    expect(
      RulesConfigSchema.safeParse({ ...DEFAULT_RULES_CONFIG, offHoursLoad: { multiplier: 1, minConsecutiveHours: 3 } })
        .success,
    ).toBe(false);
    expect(
      RulesConfigSchema.safeParse({ ...DEFAULT_RULES_CONFIG, defaultOffHoursWindow: { startHour: 6, endHour: 6 } })
        .success,
    ).toBe(false);
  });

  it("bands severity on RM per day: above 500 critical, above 200 high, above 50 medium", () => {
    expect(severityForRMPerDay(940, DEFAULT_RULES_CONFIG)).toBe("critical");
    expect(severityForRMPerDay(500.01, DEFAULT_RULES_CONFIG)).toBe("critical");
    expect(severityForRMPerDay(500, DEFAULT_RULES_CONFIG)).toBe("high");
    expect(severityForRMPerDay(201, DEFAULT_RULES_CONFIG)).toBe("high");
    expect(severityForRMPerDay(200, DEFAULT_RULES_CONFIG)).toBe("medium");
    expect(severityForRMPerDay(160, DEFAULT_RULES_CONFIG)).toBe("medium");
    expect(severityForRMPerDay(50, DEFAULT_RULES_CONFIG)).toBe("low");
    expect(severityForRMPerDay(0, DEFAULT_RULES_CONFIG)).toBe("low");
  });

  it("explains severity in the words of the anomaly screen", () => {
    expect(severityReason("critical", DEFAULT_RULES_CONFIG)).toBe("Critical — excess cost above RM 500/day");
    expect(severityReason("medium", DEFAULT_RULES_CONFIG)).toBe("Medium — excess cost above RM 50/day");
    expect(severityReason("low", DEFAULT_RULES_CONFIG)).toBe("Low — excess cost at or below RM 50/day");
  });

  it("handles windows that wrap past midnight", () => {
    const night = { startHour: 22, endHour: 6 };
    expect([21, 22, 23, 0, 5, 6].map((h) => isInHourWindow(h, night))).toEqual([
      false, true, true, true, true, false,
    ]);
    expect(hoursInWindow(night)).toBe(8);
    expect(isInHourWindow(12, { startHour: 9, endHour: 17 })).toBe(true);
    expect(isInHourWindow(17, { startHour: 9, endHour: 17 })).toBe(false);
    expect(hoursInWindow({ startHour: 9, endHour: 17 })).toBe(8);
    expect(formatHourWindow(night)).toBe("22:00–06:00");
  });
});

// ------------------------------------------------------- ahu-overconsumption

describe("ahu-overconsumption", () => {
  const baseline = flatBaseline(ahu.id, 202);

  it("applies to AHU and chiller meters only", () => {
    expect(ahuOverconsumption.appliesTo(ahu)).toBe(true);
    expect(ahuOverconsumption.appliesTo({ ...ahu, system: "chiller" })).toBe(true);
    expect(ahuOverconsumption.appliesTo(lighting)).toBe(false);
  });

  it("fires after 6 consecutive hours above baseline × 1.25 (A-101)", () => {
    // Normal for 14 hours, then 278 kWh/h from 14:00 to the end of the data.
    const readings = hourly(ahu.id, 48, (i) => (i >= 14 ? 278 : 202));
    const [flagged, ...rest] = run(ahu, readings, baseline);
    expect(rest).toEqual([]);
    const a = flagged.anomaly;
    expect(DetectedAnomalySchema.parse(a)).toEqual(a);
    expect(a).toMatchObject({
      id: `ahu-overconsumption:bsi-ahu-3:2026-11-26T14:00:00+08:00`,
      ruleId: "ahu-overconsumption",
      meterId: "bsi-ahu-3",
      complexId: "bsi-johor",
      start: "2026-11-26T14:00:00+08:00",
      end: null,
      observed: 278,
      expected: 202,
      excess: 76,
      severity: "critical",
    });
    expect(a.likelyCause).toBe(ahuOverconsumption.explanation);
    expect(flagged.condition).toBe("Consumption > baseline × 1.25 for ≥ 6 consecutive hours");
    expect(flagged.playbook).toHaveLength(5);
    expect(flagged.playbook[0]).toBe("Inspect and replace clogged pre-filters and bag filters on AHU-3.");
  });

  it("does not fire for 5 hours above threshold", () => {
    const readings = hourly(ahu.id, 24, (i) => (i >= 10 && i < 15 ? 278 : 202));
    expect(run(ahu, readings, baseline)).toEqual([]);
  });

  it("does not fire at exactly baseline × 1.25", () => {
    const readings = hourly(ahu.id, 24, () => 202 * 1.25);
    expect(run(ahu, readings, baseline)).toEqual([]);
  });

  it("marks an anomaly that returned under threshold as ended, at the end of its last hour above", () => {
    const readings = hourly(ahu.id, 24, (i) => (i >= 8 && i < 16 ? 278 : 202));
    const [{ anomaly }] = run(ahu, readings, baseline);
    expect(anomaly.start).toBe(at(8));
    expect(anomaly.end).toBe(at(16));
  });

  it("treats a missing hour as a break in the run", () => {
    const readings = hourly(ahu.id, 24, () => 278).filter((_, i) => i !== 4);
    // 0–3 (4 hours) and 5–23 (19 hours): only the second run is long enough.
    const flagged = run(ahu, readings, baseline);
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([[at(5), null]]);
  });

  it("skips hours with no baseline", () => {
    const readings = hourly(ahu.id, 24, () => 278);
    expect(run(ahu, readings, flatBaseline(ahu.id, null))).toEqual([]);
  });

  it("finds two separate runs on the same meter", () => {
    const readings = hourly(ahu.id, 48, (i) => ((i >= 2 && i < 10) || i >= 30 ? 278 : 202));
    const flagged = run(ahu, readings, baseline);
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([
      [at(2), at(10)],
      [at(30), null],
    ]);
  });
});

// ------------------------------------------------------------ off-hours-load

describe("off-hours-load", () => {
  const baseline = flatBaseline(lighting.id, 178);
  const night = (hour: number) => hour >= 22 || hour < 6;

  it("applies to lighting and whole-building meters only", () => {
    expect(offHoursLoad.appliesTo(lighting)).toBe(true);
    expect(offHoursLoad.appliesTo({ ...lighting, system: "whole-building" })).toBe(true);
    expect(offHoursLoad.appliesTo(ahu)).toBe(false);
  });

  it("fires when off-hours load stays above baseline × 1.20 for 3 hours (A-102)", () => {
    // 22% above baseline from 22:00 on the first night onwards, normal by day.
    const readings = hourly(lighting.id, 72, (i, hour) => (i >= 22 && night(hour) ? 178 * 1.22 : 178));
    const flagged = run(lighting, readings, baseline);
    expect(flagged).toHaveLength(1);
    const { anomaly, condition } = flagged[0];
    expect(DetectedAnomalySchema.parse(anomaly)).toEqual(anomaly);
    expect(anomaly).toMatchObject({
      id: "off-hours-load:bsi-light-1:2026-11-26T22:00:00+08:00",
      ruleId: "off-hours-load",
      start: "2026-11-26T22:00:00+08:00",
      // Daytime hours are ignored, so the run spans every night since.
      end: null,
      severity: "medium",
    });
    expect(anomaly.observed).toBeCloseTo(178 * 1.22);
    expect(anomaly.expected).toBe(178);
    expect(condition).toBe(
      "Load during off-hours (22:00–06:00) > baseline × 1.20 for ≥ 3 consecutive off-hours",
    );
  });

  it("does not fire for a daytime spike, however large", () => {
    const readings = hourly(lighting.id, 48, (_i, hour) => (hour >= 8 && hour < 18 ? 178 * 3 : 178));
    expect(run(lighting, readings, baseline)).toEqual([]);
  });

  it("does not fire for 2 off-hours above threshold", () => {
    const readings = hourly(lighting.id, 48, (i) => (i === 22 || i === 23 ? 178 * 1.5 : 178));
    expect(run(lighting, readings, baseline)).toEqual([]);
  });

  it("does not fire at +15%", () => {
    const readings = hourly(lighting.id, 48, (_i, hour) => (night(hour) ? 178 * 1.15 : 178));
    expect(run(lighting, readings, baseline)).toEqual([]);
  });

  it("is ended once an off-hours hour is back under threshold", () => {
    // Above from 22:00 on night one until 02:00; normal from 02:00.
    const readings = hourly(lighting.id, 48, (i) => (i >= 22 && i < 26 ? 178 * 1.5 : 178));
    const [{ anomaly }] = run(lighting, readings, baseline);
    expect(anomaly.start).toBe(at(22));
    expect(anomaly.end).toBe(at(26));
  });

  it("counts its excess over the off-hours window only when banding severity", () => {
    // Same hourly excess: 8 off-hours a day cost a third of 24 hours.
    expect(excessRMPerDay(39, { meter: lighting, factors: DEMO_FACTORS }, 8)).toBeCloseTo(39 * 8 * 0.454);
    expect(excessRMPerDay(39, { meter: lighting, factors: DEMO_FACTORS }, 24)).toBeCloseTo(39 * 24 * 0.454);
  });

  it("uses each complex's own window", () => {
    const config: RulesConfig = {
      ...DEFAULT_RULES_CONFIG,
      offHoursWindows: { "bsi-johor": { startHour: 0, endHour: 4 } },
    };
    // High from 00:00 to 03:59 each night: 4 hours inside BSI's 00:00–04:00 window here.
    const early = hourly(lighting.id, 48, (_i, hour) => (hour < 4 ? 178 * 1.5 : 178));
    const flagged = run(lighting, early, baseline, config);
    expect(flagged.map((f) => f.anomaly.start)).toEqual([at(0)]);
    expect(flagged[0].condition).toContain("(00:00–04:00)");
    // High from 22:00 to 23:59 only: outside that window, so nothing fires.
    const late = hourly(lighting.id, 48, (_i, hour) => (hour >= 22 ? 178 * 1.5 : 178));
    expect(run(lighting, late, baseline, config)).toEqual([]);
  });

  it("works with a window that does not wrap past midnight", () => {
    const config: RulesConfig = {
      ...DEFAULT_RULES_CONFIG,
      offHoursWindows: { "bsi-johor": { startHour: 12, endHour: 16 } },
    };
    const readings = hourly(lighting.id, 24, (_i, hour) => (hour >= 12 && hour < 15 ? 178 * 1.5 : 178));
    const [{ anomaly }] = run(lighting, readings, baseline, config);
    expect([anomaly.start, anomaly.end]).toEqual([at(12), at(15)]);
  });

  it("treats a missing off-hours hour as a break, but not the daytime gap", () => {
    // Above every night; the 23:00 reading on night two (i = 47) is missing.
    const readings = hourly(lighting.id, 72, (_i, hour) => (night(hour) ? 178 * 1.5 : 178)).filter(
      (_, i) => i !== 47,
    );
    const flagged = run(lighting, readings, baseline);
    // Night one (00:00–05:59) carries over the day into 22:00 on night two, then breaks at 23:00.
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([
      [at(0), at(47)],
      [at(48), null],
    ]);
  });
});

describe("run edge cases", () => {
  it("ends a run, rather than leaving it ongoing, when the next hour has no baseline", () => {
    const readings = hourly(ahu.id, 24, () => 278);
    // A baseline that has no value for the hour of week of reading i = 10.
    const baseline = flatBaseline(ahu.id, 202);
    baseline.expected[hourOfWeek(at(10))] = null;
    const flagged = run(ahu, readings, baseline);
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([
      [at(0), at(10)],
      [at(11), null],
    ]);
  });

  it("ignores a duplicate reading for the same hour", () => {
    const readings = hourly(ahu.id, 24, (i) => (i >= 10 ? 278 : 202));
    const withDuplicate = [...readings, { ...readings[15] }];
    expect(run(ahu, withDuplicate, flatBaseline(ahu.id, 202))).toEqual(
      run(ahu, readings, flatBaseline(ahu.id, 202)),
    );
  });
});

// -------------------------------------------------------------------- engine

describe("runRules", () => {
  const meters = [ahu, lighting];
  const baselines = [flatBaseline(ahu.id, 202), flatBaseline(lighting.id, 178)];
  const readings = [
    ...hourly(ahu.id, 72, (i) => (i >= 14 ? 278 : 202)),
    ...hourly(lighting.id, 72, (i, hour) => (i >= 22 && (hour >= 22 || hour < 6) ? 178 * 1.22 : 178)),
  ];

  it("runs every rule that applies to each meter", () => {
    const flagged = runRules({ meters, readings, baselines });
    expect(flagged.map((f) => f.anomaly.ruleId)).toEqual(["ahu-overconsumption", "off-hours-load"]);
    expect(RULES.map((r) => r.id)).toEqual([
      "ahu-overconsumption",
      "off-hours-load",
      "continuous-baseload-creep",
      "water-surge",
    ]);
  });

  it("gives the same anomaly ids when run twice, whatever the reading order", () => {
    const first = runRules({ meters, readings, baselines });
    const second = runRules({ meters, readings, baselines });
    const shuffled = runRules({ meters: [...meters].reverse(), readings: [...readings].reverse(), baselines });
    expect(second).toEqual(first);
    expect(shuffled).toEqual(first);
    expect(first.map((f) => f.anomaly.id)).toEqual([
      "ahu-overconsumption:bsi-ahu-3:2026-11-26T14:00:00+08:00",
      "off-hours-load:bsi-light-1:2026-11-26T22:00:00+08:00",
    ]);
  });

  it("writes ids in local time whatever offset the readings use", () => {
    const utc = readings.map((r) => ({ ...r, timestamp: new Date(Date.parse(r.timestamp)).toISOString() }));
    const a = runRules({ meters, readings, baselines }).map((f) => f.anomaly.id);
    const b = runRules({ meters, readings: utc, baselines }).map((f) => f.anomaly.id);
    expect(b).toEqual(a);
    expect(anomalyId("off-hours-load", "m", "2026-11-26T14:00:00Z")).toBe(
      "off-hours-load:m:2026-11-26T22:00:00+08:00",
    );
  });

  it("skips a meter without a baseline", () => {
    expect(runRules({ meters, readings, baselines: [] })).toEqual([]);
  });

  it("sets severity from RM impact, not percentage", () => {
    // The same +38% on a large AHU and on a small one.
    const small: Meter = { ...ahu, id: "small-ahu", name: "AHU-9" };
    const flagged = runRules({
      meters: [ahu, small],
      readings: [
        ...hourly(ahu.id, 24, () => 202 * 1.38),
        ...hourly(small.id, 24, () => 20 * 1.38),
      ],
      baselines: [flatBaseline(ahu.id, 202), flatBaseline(small.id, 20)],
    });
    const severity = Object.fromEntries(flagged.map((f) => [f.anomaly.meterId, f.anomaly.severity]));
    // 76.76 kWh/h × 24 h × RM 0.454 ≈ RM 836/day; 7.6 kWh/h × 24 × 0.454 ≈ RM 83/day.
    expect(severity).toEqual({ "bsi-ahu-3": "critical", "small-ahu": "medium" });

    // And a higher tariff (RM 2/kWh: ≈ RM 365/day) raises severity with the percentage unchanged.
    const pricey = { ...DEMO_FACTORS, electricityTariff: { ...DEMO_FACTORS.electricityTariff, value: 2 } };
    const again = runRules({
      meters: [small],
      readings: hourly(small.id, 24, () => 20 * 1.38),
      baselines: [flatBaseline(small.id, 20)],
      factors: pricey,
    });
    expect(again[0].anomaly.severity).toBe("high");
  });
});
