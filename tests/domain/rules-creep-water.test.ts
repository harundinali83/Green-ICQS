import { describe, expect, it } from "vitest";
import { computeBaseline } from "@/domain/baseline";
import {
  DEFAULT_RULES_CONFIG,
  RulesConfigSchema,
  baseloadCreep,
  runRules,
  waterSurge,
  type RulesConfig,
} from "@/domain/rules";
import { localDate, localHour, toLocalIso } from "@/domain/time";
import { completeDays, dayRuns, trend, type Day } from "@/domain/rules/days";
import { DetectedAnomalySchema, HOURS_PER_WEEK, type Baseline, type Meter, type Reading } from "@/domain/types";

// GI-08: continuous-baseload-creep and water-surge.
//
// The meters get realistic hourly profiles with seeded noise and a day-to-day
// weather swing. Each baseline is the hour-of-week median of four normal weeks
// before the period the rules look at, as GI-13 will build it.

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** The rules look at 18 Nov – 2 Dec 2026; the baseline is the four weeks before. */
const WATCH_FROM = Date.parse("2026-11-18T00:00:00+08:00");
const HISTORY_FROM = WATCH_FROM - 28 * DAY_MS;
const WATCH_TO = Date.parse("2026-12-03T00:00:00+08:00");
const day = (date: string) => Date.parse(`${date}T00:00:00+08:00`);

const chiller: Meter = {
  id: "ksab-chiller-1",
  complexId: "ksab",
  name: "Chiller-1",
  location: "Plant room",
  utility: "electricity",
  system: "chiller",
  unit: "kWh",
};
const coldChain: Meter = {
  id: "bkh-cold-chain",
  complexId: "bkh",
  name: "Cold-chain store",
  location: "Zone C",
  utility: "electricity",
  system: "cold-chain",
  unit: "kWh",
};
const waterMain: Meter = {
  id: "ksab-water-main",
  complexId: "ksab",
  name: "Water main",
  location: "Zone A",
  utility: "water",
  system: "water-main",
  unit: "m3",
};

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32). */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Simulation {
  seed: number;
  /** Normal value at a local hour of the day. */
  profile: (hour: number) => number;
  /** Hour-to-hour noise, as a fraction: 0.03 is ±3%. */
  noise: number;
  /** Day-to-day swing of the whole day (weather, traffic), as a fraction. */
  dailySwing: number;
  /** Added to the normal value at `ms` (the fault being simulated). */
  fault?: (ms: number, hour: number) => number;
}

/** Hourly readings from HISTORY_FROM to WATCH_TO. */
function simulate(meter: Meter, sim: Simulation): Reading[] {
  const next = random(sim.seed);
  const readings: Reading[] = [];
  let swing = 1;
  for (let ms = HISTORY_FROM; ms < WATCH_TO; ms += HOUR_MS) {
    const timestamp = toLocalIso(new Date(ms));
    const hour = localHour(timestamp);
    if (hour === 0) swing = 1 + sim.dailySwing * (2 * next() - 1);
    const normal = sim.profile(hour) * swing;
    const value = (normal + (sim.fault?.(ms, hour) ?? 0)) * (1 + sim.noise * (2 * next() - 1));
    readings.push({ meterId: meter.id, timestamp, value });
  }
  return readings;
}

/** Runs the rules on one meter, with its baseline from the four weeks before WATCH_FROM. */
function detect(meter: Meter, readings: Reading[], config?: RulesConfig) {
  const history = readings.filter((r) => Date.parse(r.timestamp) < WATCH_FROM);
  const baseline = computeBaseline(history, { now: new Date(WATCH_FROM) });
  return runRules({ meters: [meter], readings, baselines: [baseline], config });
}

const ruleIds = (flagged: ReturnType<typeof detect>) => flagged.map((f) => f.anomaly.ruleId);
const ratio = (a: { observed: number; expected: number }) => a.observed / a.expected;

// Chiller-1: 300 kWh/h at 03:00, 520 kWh/h at 15:00; ±3% noise, ±3% weather.
const CHILLER_MIN = 300;
const chillerProfile = (hour: number) => CHILLER_MIN + 220 * (1 - Math.cos((2 * Math.PI * (hour - 3)) / 24)) / 2;
// Cold-chain store: a flat 80 kWh/h, 10% more from 08:00 to 18:00 (door openings); ±2% noise.
const COLD_MIN = 80;
const coldProfile = (hour: number) => (hour >= 8 && hour < 18 ? COLD_MIN * 1.1 : COLD_MIN);
// Water main: 2 m³/h at night (22:00–06:00), 12 m³/h by day; ±5% noise, ±5% day to day.
const NIGHT_FLOW = 2;
const waterProfile = (hour: number) => (hour >= 22 || hour < 6 ? NIGHT_FLOW : 12);

/** A raised floor that grows by `perDay` × `base` each day from `from`, on every hour. */
const creep = (from: number, perDay: number, base: number, startLevel = 0) => (ms: number) =>
  ms < from ? 0 : base * (startLevel + perDay * Math.floor((ms - from) / DAY_MS));

const chillerSim: Simulation = { seed: 11, profile: chillerProfile, noise: 0.03, dailySwing: 0.03 };
const coldSim: Simulation = { seed: 23, profile: coldProfile, noise: 0.02, dailySwing: 0.02 };
const waterSim: Simulation = { seed: 37, profile: waterProfile, noise: 0.05, dailySwing: 0.05 };

// ------------------------------------------------------------------- config

describe("GI-08 config", () => {
  it("holds the decided thresholds and rejects bad ones", () => {
    expect(DEFAULT_RULES_CONFIG.baseloadCreep).toEqual({ multiplier: 1.05, minConsecutiveDays: 5 });
    expect(DEFAULT_RULES_CONFIG.waterSurge).toEqual({
      night: { multiplier: 2, minConsecutiveHours: 3 },
      dailyJumpMultiplier: 1.5,
    });
    const bad = (patch: Partial<RulesConfig>) =>
      RulesConfigSchema.safeParse({ ...DEFAULT_RULES_CONFIG, ...patch }).success;
    expect(bad({ baseloadCreep: { multiplier: 1, minConsecutiveDays: 5 } })).toBe(false);
    expect(bad({ baseloadCreep: { multiplier: 1.05, minConsecutiveDays: 1 } })).toBe(false);
    expect(bad({ waterSurge: { night: { multiplier: 2, minConsecutiveHours: 3 }, dailyJumpMultiplier: 0.9 } })).toBe(
      false,
    );
  });
});

// ----------------------------------------------------- continuous-baseload-creep

describe("continuous-baseload-creep", () => {
  it("applies to whole-building, chiller and cold-chain meters only", () => {
    expect(baseloadCreep.appliesTo(chiller)).toBe(true);
    expect(baseloadCreep.appliesTo(coldChain)).toBe(true);
    expect(baseloadCreep.appliesTo({ ...chiller, system: "whole-building" })).toBe(true);
    expect(baseloadCreep.appliesTo({ ...chiller, system: "AHU" })).toBe(false);
    expect(baseloadCreep.appliesTo({ ...chiller, system: "lighting" })).toBe(false);
    expect(baseloadCreep.appliesTo(waterMain)).toBe(false);
  });

  it("fires on Chiller-1 creeping up to +14% since 24 Nov", () => {
    // The floor rises 1.75% of the minimum a day from 7% on 24 Nov: +14% on average over the run.
    const fault = creep(day("2026-11-24"), 0.0175, CHILLER_MIN, 0.07);
    const flagged = detect(chiller, simulate(chiller, { ...chillerSim, fault }));
    expect(ruleIds(flagged)).toEqual(["continuous-baseload-creep"]);
    const { anomaly, condition, playbook } = flagged[0];
    expect(DetectedAnomalySchema.parse(anomaly)).toEqual(anomaly);
    expect(anomaly).toMatchObject({
      id: "continuous-baseload-creep:ksab-chiller-1:2026-11-24T00:00:00+08:00",
      meterId: "ksab-chiller-1",
      complexId: "ksab",
      start: "2026-11-24T00:00:00+08:00",
      end: null,
      likelyCause: baseloadCreep.explanation,
    });
    expect(ratio(anomaly)).toBeGreaterThan(1.12);
    expect(ratio(anomaly)).toBeLessThan(1.16);
    // ≈ 42 kWh/h × 24 h × RM 0.51 ≈ RM 515/day.
    expect(["high", "critical"]).toContain(anomaly.severity);
    expect(condition).toBe("Daily minimum load > baseline minimum × 1.05 and rising, for ≥ 5 consecutive days");
    expect(playbook).toHaveLength(5);
    expect(playbook[0]).toContain("Chiller-1");
  });

  it("fires on the cold-chain store baseload at +8% since 21 Nov", () => {
    // The floor rises 0.5% a day from 5.5% on 21 Nov: +8% on average over the run.
    const fault = creep(day("2026-11-21"), 0.005, COLD_MIN, 0.055);
    const flagged = detect(coldChain, simulate(coldChain, { ...coldSim, fault }));
    expect(ruleIds(flagged)).toEqual(["continuous-baseload-creep"]);
    const { anomaly } = flagged[0];
    expect(anomaly.start).toBe("2026-11-21T00:00:00+08:00");
    expect(anomaly.end).toBeNull();
    expect(ratio(anomaly)).toBeGreaterThan(1.06);
    expect(ratio(anomaly)).toBeLessThan(1.1);
    // ≈ 6.4 kWh/h × 24 h × RM 0.51 ≈ RM 78/day.
    expect(anomaly.severity).toBe("medium");
  });

  it("does not fire on normal variation", () => {
    for (const [meter, sim] of [
      [chiller, chillerSim],
      [coldChain, coldSim],
      [{ ...chiller, id: "ksab-building", system: "whole-building" } as Meter, { ...chillerSim, seed: 99 }],
    ] as const) {
      // Several seeds, so a quiet result is not luck.
      for (const seed of [sim.seed, sim.seed + 1, sim.seed + 2]) {
        expect(detect(meter, simulate(meter, { ...sim, seed }))).toEqual([]);
      }
    }
  });

  it("does not fire for 4 days above threshold", () => {
    const from = day("2026-11-28");
    const fault = (ms: number) => (ms >= from && ms < from + 4 * DAY_MS ? CHILLER_MIN * (0.1 + 0.02 * Math.floor((ms - from) / DAY_MS)) : 0);
    expect(detect(chiller, simulate(chiller, { ...chillerSim, fault }))).toEqual([]);
  });

  it("does not fire when the raised floor is falling, not rising", () => {
    // +20% on 24 Nov, easing back 1% a day: above threshold every day, but not creeping up.
    const from = day("2026-11-24");
    const fault = (ms: number) => (ms < from ? 0 : CHILLER_MIN * (0.2 - 0.01 * Math.floor((ms - from) / DAY_MS)));
    expect(detect(chiller, simulate(chiller, { ...chillerSim, fault }))).toEqual([]);
  });

  it("ends once a day is back under threshold, at that day's midnight", () => {
    // Creeping from 22 Nov for 7 days, then fixed on 29 Nov.
    const from = day("2026-11-22");
    const fixed = day("2026-11-29");
    const rising = creep(from, 0.02, CHILLER_MIN, 0.1);
    const fault = (ms: number) => (ms >= fixed ? 0 : rising(ms));
    const [{ anomaly }] = detect(chiller, simulate(chiller, { ...chillerSim, fault }));
    expect([anomaly.start, anomaly.end]).toEqual(["2026-11-22T00:00:00+08:00", "2026-11-29T00:00:00+08:00"]);
  });

  it("treats a day with a missing hour as a break in the run", () => {
    const fault = creep(day("2026-11-24"), 0.0175, CHILLER_MIN, 0.07);
    // Drop 03:00 on 27 Nov: 24–26 Nov (3 days) no longer counts; 28 Nov – 2 Dec (5 days) does.
    const readings = simulate(chiller, { ...chillerSim, fault }).filter(
      (r) => r.timestamp !== "2026-11-27T03:00:00+08:00",
    );
    const flagged = detect(chiller, readings);
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([["2026-11-28T00:00:00+08:00", null]]);
  });

  it("stays ongoing when the last day of data is still incomplete", () => {
    const fault = creep(day("2026-11-24"), 0.0175, CHILLER_MIN, 0.07);
    // Data stops at 2 Dec 14:00, so 2 Dec is incomplete and 1 Dec is the last whole day.
    const readings = simulate(chiller, { ...chillerSim, fault }).filter(
      (r) => Date.parse(r.timestamp) < Date.parse("2026-12-02T14:00:00+08:00"),
    );
    const [{ anomaly }] = detect(chiller, readings);
    expect([anomaly.start, anomaly.end]).toEqual(["2026-11-24T00:00:00+08:00", null]);
  });
});

// --------------------------------------------------------------------- water-surge

describe("water-surge", () => {
  it("applies to water meters only", () => {
    expect(waterSurge.appliesTo(waterMain)).toBe(true);
    expect(waterSurge.appliesTo(chiller)).toBe(false);
  });

  it("fires on the KSAB night flow at 3.8× expected, from 29 Nov 01:00", () => {
    // A leak of 5.6 m³/h from 29 Nov 01:00: night flow 2 → 7.6 m³/h, 3.8× expected.
    const from = Date.parse("2026-11-29T01:00:00+08:00");
    const fault = (ms: number) => (ms >= from ? NIGHT_FLOW * 2.8 : 0);
    const flagged = detect(waterMain, simulate(waterMain, { ...waterSim, fault }));
    // The leak also lifts the daily totals above 1.5×; that daily jump is the same
    // event and is dropped, so there is one anomaly.
    expect(ruleIds(flagged)).toEqual(["water-surge"]);
    const { anomaly, condition, playbook } = flagged[0];
    expect(DetectedAnomalySchema.parse(anomaly)).toEqual(anomaly);
    expect(anomaly).toMatchObject({
      id: "water-surge:ksab-water-main:2026-11-29T01:00:00+08:00",
      meterId: "ksab-water-main",
      complexId: "ksab",
      start: "2026-11-29T01:00:00+08:00",
      end: null,
      likelyCause: waterSurge.explanation,
    });
    expect(ratio(anomaly)).toBeGreaterThan(3.6);
    expect(ratio(anomaly)).toBeLessThan(4);
    // ≈ 5.6 m³/h × 8 night hours × RM 2.80 ≈ RM 125/day.
    expect(anomaly.severity).toBe("medium");
    expect(condition).toBe(
      "Night flow (22:00–06:00) > baseline × 2.00 for ≥ 3 consecutive night hours, or daily use > baseline × 1.50",
    );
    expect(playbook).toHaveLength(5);
    expect(playbook[0]).toContain("Water main");
  });

  it("does not fire on normal variation", () => {
    for (const seed of [37, 38, 39, 40]) {
      expect(detect(waterMain, simulate(waterMain, { ...waterSim, seed }))).toEqual([]);
    }
  });

  it("does not fire on night flow at 1.8× expected", () => {
    const from = day("2026-11-29");
    const fault = (ms: number, hour: number) => (ms >= from && (hour >= 22 || hour < 6) ? NIGHT_FLOW * 0.8 : 0);
    expect(detect(waterMain, simulate(waterMain, { ...waterSim, fault }))).toEqual([]);
  });

  it("does not fire for 2 night hours at 3×", () => {
    const fault = (ms: number) =>
      ms >= Date.parse("2026-11-30T02:00:00+08:00") && ms < Date.parse("2026-11-30T04:00:00+08:00")
        ? NIGHT_FLOW * 2
        : 0;
    expect(detect(waterMain, simulate(waterMain, { ...waterSim, fault }))).toEqual([]);
  });

  it("fires on a sudden daily jump with normal nights, for that day only", () => {
    // A cooling-tower overflow by day on 30 Nov: +12 m³/h from 08:00 to 20:00, daily total ≈ 1.7×.
    const target = day("2026-11-30");
    const fault = (ms: number, hour: number) => (ms >= target && ms < target + DAY_MS && hour >= 8 && hour < 20 ? 12 : 0);
    const flagged = detect(waterMain, simulate(waterMain, { ...waterSim, fault }));
    expect(flagged).toHaveLength(1);
    const { anomaly } = flagged[0];
    expect(DetectedAnomalySchema.parse(anomaly)).toEqual(anomaly);
    expect([anomaly.start, anomaly.end]).toEqual(["2026-11-30T00:00:00+08:00", "2026-12-01T00:00:00+08:00"]);
    expect(ratio(anomaly)).toBeGreaterThan(1.5);
    expect(localDate(anomaly.start)).toBe("2026-11-30");
  });

  it("does not fire on a daily total of 1.4×", () => {
    const target = day("2026-11-30");
    const fault = (ms: number, hour: number) => (ms >= target && ms < target + DAY_MS && hour >= 8 && hour < 20 ? 6.9 : 0);
    expect(detect(waterMain, simulate(waterMain, { ...waterSim, fault }))).toEqual([]);
  });

  it("reports the daily jump when the night-flow trigger does not fire", () => {
    // The same KSAB leak with the night trigger set out of reach: the daily jump is kept.
    const from = Date.parse("2026-11-29T01:00:00+08:00");
    const fault = (ms: number) => (ms >= from ? NIGHT_FLOW * 2.8 : 0);
    const config: RulesConfig = {
      ...DEFAULT_RULES_CONFIG,
      waterSurge: { ...DEFAULT_RULES_CONFIG.waterSurge, night: { multiplier: 10, minConsecutiveHours: 3 } },
    };
    const flagged = detect(waterMain, simulate(waterMain, { ...waterSim, fault }), config);
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([["2026-11-29T00:00:00+08:00", null]]);
  });
});

describe("water-surge: one leak, one anomaly", () => {
  it("drops only the days a night-flow anomaly overlaps, keeping jump days either side", () => {
    // A daytime overflow every day from 26 to 30 Nov (daily jumps), and a short
    // night leak on 28 Nov from 01:00 to 05:00 (a night-flow anomaly).
    const overflowFrom = day("2026-11-26");
    const overflowTo = day("2026-12-01");
    const leakFrom = Date.parse("2026-11-28T01:00:00+08:00");
    const leakTo = Date.parse("2026-11-28T05:00:00+08:00");
    const fault = (ms: number, hour: number) =>
      (ms >= overflowFrom && ms < overflowTo && hour >= 8 && hour < 20 ? 12 : 0) +
      (ms >= leakFrom && ms < leakTo ? NIGHT_FLOW * 2.8 : 0);
    const flagged = detect(waterMain, simulate(waterMain, { ...waterSim, fault }));
    expect(flagged.map((f) => [f.anomaly.start, f.anomaly.end])).toEqual([
      ["2026-11-26T00:00:00+08:00", "2026-11-28T00:00:00+08:00"],
      ["2026-11-28T01:00:00+08:00", "2026-11-28T05:00:00+08:00"],
      ["2026-11-29T00:00:00+08:00", "2026-12-01T00:00:00+08:00"],
    ]);
    expect(new Set(flagged.map((f) => f.anomaly.id)).size).toBe(3);
  });
});

// ------------------------------------------------------------------- days.ts

describe("rules/days", () => {
  const meter = waterMain;
  const flat = (value: number | null): Baseline => ({
    meterId: meter.id,
    method: "hour-of-week-median",
    windowWeeks: 4,
    weeksOfData: 4,
    expected: Array.from({ length: HOURS_PER_WEEK }, () => value),
  });
  /** Hourly readings for `days` whole local days from 26 Nov, value = day index + 1. */
  const hoursOf = (days: number): Reading[] =>
    Array.from({ length: days * 24 }, (_, i) => ({
      meterId: meter.id,
      timestamp: toLocalIso(new Date(day("2026-11-26") + i * HOUR_MS)),
      value: Math.floor(i / 24) + 1,
    }));
  const starts = (days: Day[]) => days.map((d) => localDate(new Date(d.startMs)));

  it("groups readings into whole local days, ignoring other meters and duplicate hours", () => {
    const readings = hoursOf(2);
    const extra: Reading[] = [
      { ...readings[5], value: 999 }, // duplicate hour: the first reading wins
      { ...readings[5], meterId: "other-meter", value: 999 },
    ];
    // UTC timestamps still land on the right local day.
    const utc = [...readings, ...extra].map((r) => ({ ...r, timestamp: new Date(Date.parse(r.timestamp)).toISOString() }));
    const days = completeDays({ meter, readings: utc, baseline: flat(1) });
    expect(starts(days)).toEqual(["2026-11-26", "2026-11-27"]);
    expect(days[0].observed).toEqual(Array.from({ length: 24 }, () => 1));
    expect(days[0].expected).toEqual(Array.from({ length: 24 }, () => 1));
  });

  it("leaves out a day with a missing hour, and gives a day with no baseline null expected", () => {
    const readings = hoursOf(3).filter((r) => r.timestamp !== "2026-11-27T23:00:00+08:00");
    const days = completeDays({ meter, readings, baseline: flat(null) });
    expect(starts(days)).toEqual(["2026-11-26", "2026-11-28"]);
    expect(days.every((d) => d.expected === null)).toBe(true);
  });

  it("breaks a run on a missing day or a day that does not match, and marks the run reaching the last day ongoing", () => {
    // 26, 27, 28 Nov, then 29 missing, then 30 Nov – 2 Dec.
    const readings = hoursOf(7).filter((r) => !r.timestamp.startsWith("2026-11-29"));
    const days = completeDays({ meter, readings, baseline: flat(1) });
    const runs = dayRuns(days, (d) => d.observed[0] !== 2); // 27 Nov does not match
    expect(runs.map((r) => [starts(r.days), r.ongoing])).toEqual([
      [["2026-11-26"], false],
      [["2026-11-28"], false],
      [["2026-11-30", "2026-12-01", "2026-12-02"], true],
    ]);
    expect(dayRuns([], () => true)).toEqual([]);
  });

  it("gives a positive trend only for values that rise overall", () => {
    expect(trend([1, 2, 3])).toBeGreaterThan(0);
    expect(trend([3, 1, 2, 4])).toBeGreaterThan(0);
    expect(trend([3, 2, 1])).toBeLessThan(0);
    expect(trend([2, 2, 2])).toBe(0);
    expect(trend([5])).toBe(0);
  });
});
