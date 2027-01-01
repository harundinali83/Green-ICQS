import { describe, expect, it } from "vitest";
import { HOURS_PER_WEEK, type Baseline, type Reading } from "@/domain/types";
import {
  anomalyImpact,
  bySeverityThenNewest,
  costliestUnassigned,
  countBySeverity,
  deviationPercent,
  hourlySeries,
  isAnomalyOpen,
  linkedWorkOrder,
  onsetWindow,
  RULES_BASELINE_LAG_DAYS,
  rulesBaselineNow,
  sumVsExpected,
  totalVsExpected,
} from "@/domain/monitoring";
import { toLocalIso } from "@/domain/time";

// GI-13: the pure calculations behind the monitoring services.

const NOW = "2026-12-02T23:59:59+08:00";

const baseline = (meterId: string, value: number | null, overrides: Record<number, number | null> = {}): Baseline => ({
  meterId,
  method: "hour-of-week-median",
  windowWeeks: 4,
  weeksOfData: 4,
  expected: Array.from({ length: HOURS_PER_WEEK }, (_, h) => (h in overrides ? overrides[h] : value)),
});

const hourly = (meterId: string, fromIso: string, values: number[]): Reading[] =>
  values.map((value, i) => ({
    meterId,
    timestamp: toLocalIso(new Date(Date.parse(fromIso) + i * 3_600_000)),
    value,
  }));

describe("rules baseline", () => {
  it("ends 14 days before now: 18 Nov 2026, 23:59:59", () => {
    expect(RULES_BASELINE_LAG_DAYS).toBe(14);
    expect(toLocalIso(rulesBaselineNow(NOW))).toBe("2026-11-18T23:59:59+08:00");
  });
});

describe("actual vs expected", () => {
  const window = { from: new Date("2026-12-02T00:00:00+08:00"), to: new Date(NOW) };

  it("charts a meter's readings in the window beside its baseline, oldest first", () => {
    const readings = [
      ...hourly("m1", "2026-12-02T02:00:00+08:00", [12]),
      ...hourly("m1", "2026-12-01T23:00:00+08:00", [99]),
      ...hourly("m1", "2026-12-02T01:00:00+08:00", [11]),
      ...hourly("m2", "2026-12-02T01:00:00+08:00", [50]),
    ];
    // 2 Dec 2026 is a Wednesday: hour of week 2 × 24 + 2 = 50.
    expect(hourlySeries(readings, baseline("m1", 10, { 50: null }), window)).toEqual([
      { timestamp: "2026-12-02T01:00:00+08:00", actual: 11, expected: 10 },
      { timestamp: "2026-12-02T02:00:00+08:00", actual: 12, expected: null },
    ]);
  });

  it("sums readings and expected over meters with a baseline; a gap adds nothing to expected", () => {
    const readings = [
      ...hourly("m1", "2026-12-02T00:00:00+08:00", [12, 12, 12]),
      ...hourly("m2", "2026-12-02T00:00:00+08:00", [5, 5]),
      ...hourly("m3", "2026-12-02T00:00:00+08:00", [100]),
    ];
    const t = totalVsExpected(readings, [baseline("m1", 10, { 50: null }), baseline("m2", 5)], window);
    expect(t).toEqual({ actual: 46, expected: 30, deviationPercent: (46 / 30 - 1) * 100 });
  });

  it("adds totals together, and gives no deviation when nothing was expected", () => {
    expect(sumVsExpected([
      { actual: 110, expected: 100, deviationPercent: 10 },
      { actual: 40, expected: 50, deviationPercent: -20 },
    ])).toEqual({ actual: 150, expected: 150, deviationPercent: 0 });
    expect(sumVsExpected([])).toEqual({ actual: 0, expected: 0, deviationPercent: null });
    expect(deviationPercent(5, 0)).toBeNull();
  });
});

describe("anomalyImpact", () => {
  const a101 = { start: "2026-11-27T14:00:00+08:00", end: null, observed: 278, expected: 202, excess: 76 };

  it("turns the hourly excess into per-day and so-far figures at the demo factors", () => {
    const i = anomalyImpact(a101, "kWh", 24, NOW);
    expect(i.unitsPerDay).toBe(1_824);
    expect(i.rmPerDay).toBeCloseTo(1_824 * 0.454, 9);
    expect(i.tCO2ePerDay).toBeCloseTo((1_824 * 0.739) / 1000, 9);
    expect(i.daysOngoing).toBe(5);
    expect(i.unitsSoFar).toBe(1_824 * 5);
    expect(i.ratio).toBeCloseTo(278 / 202, 9);
    expect(i.assumptions[0]).toContain("RM 0.454/kWh");
  });

  it("uses the rule's hours a day, counts no CO₂e for water, and stops counting at the end", () => {
    const water = { start: "2026-11-29T01:00:00+08:00", end: "2026-12-01T01:00:00+08:00", observed: 7.6, expected: 2, excess: 5.6 };
    const i = anomalyImpact(water, "m3", 8, NOW);
    expect(i.unitsPerDay).toBeCloseTo(44.8, 9);
    expect(i.rmPerDay).toBeCloseTo(44.8 * 5.3, 9);
    expect(i.kgCO2ePerDay).toBe(0);
    expect(i.daysOngoing).toBe(2);
  });

  it("never counts a negative excess", () => {
    expect(anomalyImpact({ ...a101, excess: -3 }, "kWh", 24, NOW).rmPerDay).toBe(0);
  });
});

describe("onsetWindow", () => {
  it("runs from the day before the onset to the end of the day after", () => {
    const w = onsetWindow("2026-11-27T14:00:00+08:00", NOW);
    expect([toLocalIso(w.from), toLocalIso(w.to)]).toEqual(["2026-11-26T00:00:00+08:00", "2026-11-29T00:00:00+08:00"]);
  });

  it("stops at now for an anomaly that began today", () => {
    const w = onsetWindow("2026-12-02T20:00:00+08:00", NOW);
    expect([toLocalIso(w.from), toLocalIso(w.to)]).toEqual(["2026-12-01T00:00:00+08:00", NOW]);
  });
});

describe("work orders against anomalies", () => {
  const order = (number: number, status: "Open" | "InProgress" | "Resolved", anomalyId = "a1") => ({ number, status, anomalyId });

  it("links the active order first, else the latest", () => {
    expect(linkedWorkOrder("a1", [order(3, "Resolved"), order(5, "InProgress"), order(7, "Resolved")])?.number).toBe(5);
    expect(linkedWorkOrder("a1", [order(3, "Resolved"), order(7, "Resolved"), order(9, "Open", "a2")])?.number).toBe(7);
    expect(linkedWorkOrder("a1", [order(9, "Open", "a2")])).toBeNull();
  });

  it("keeps an anomaly open until its order is resolved, and again once it is reopened", () => {
    expect(isAnomalyOpen("a1", [])).toBe(true);
    expect(isAnomalyOpen("a1", [order(3, "Open")])).toBe(true);
    expect(isAnomalyOpen("a1", [order(3, "Resolved")])).toBe(false);
    expect(isAnomalyOpen("a1", [order(3, "InProgress")])).toBe(true);
  });
});

describe("costliestUnassigned (GI-35)", () => {
  const item = (id: string, rmPerDay: number, over: { ongoing?: boolean; workOrder?: object | null } = {}) => ({
    id,
    rmPerDay,
    ongoing: true,
    workOrder: null,
    ...over,
  });

  it("picks the costliest, not the first", () => {
    expect(costliestUnassigned([item("a", 100), item("b", 300), item("c", 200)])?.id).toBe("b");
  });

  it("skips anomalies that have ended or have a work order", () => {
    const items = [item("ended", 900, { ongoing: false }), item("assigned", 800, { workOrder: {} }), item("c", 50)];
    expect(costliestUnassigned(items)?.id).toBe("c");
  });

  it("keeps the first on a tie, and gives null when there is none", () => {
    expect(costliestUnassigned([item("a", 100), item("b", 100)])?.id).toBe("a");
    expect(costliestUnassigned([item("a", 100, { workOrder: {} })])).toBeNull();
    expect(costliestUnassigned([])).toBeNull();
  });
});

describe("severity", () => {
  it("counts by severity and sorts most severe first, then newest", () => {
    const items = [
      { severity: "medium" as const, start: "2026-11-24T00:00:00+08:00" },
      { severity: "critical" as const, start: "2026-11-27T14:00:00+08:00" },
      { severity: "medium" as const, start: "2026-11-30T22:00:00+08:00" },
    ];
    expect(countBySeverity(items)).toEqual({ critical: 1, high: 0, medium: 2, low: 0 });
    expect([...items].sort(bySeverityThenNewest).map((i) => i.start)).toEqual([
      "2026-11-27T14:00:00+08:00",
      "2026-11-30T22:00:00+08:00",
      "2026-11-24T00:00:00+08:00",
    ]);
  });
});
