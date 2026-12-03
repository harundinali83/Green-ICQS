import { describe, expect, it } from "vitest";
import {
  bandLabelAt,
  bandRanges,
  cssPercent,
  formatTick,
  lineChartSummary,
  percentAboveExpected,
  shareBarSummary,
  targetProgressSummary,
  timeTicks,
  toPlotPoints,
  valueTicks,
} from "@/components/charts/chartModel";
import { targetProgress } from "@/domain/savings";
import { anomalyWindow, GAP_HOUR, ONSET } from "./chartFixtures";

// GI-18: the pure part of the charts. The figures match the mockups' aria-labels.

const labels = { actualLabel: "Observed", expectedLabel: "Expected", bandLabel: "Anomaly periods" };

describe("toPlotPoints", () => {
  it("keeps every value and turns a missing baseline into a gap", () => {
    const points = anomalyWindow();
    const plot = toPlotPoints(points);
    expect(plot).toHaveLength(points.length);
    expect(plot.map((p) => p.actual)).toEqual(points.map((p) => p.actual));
    const gap = plot[points.findIndex((p) => p.timestamp === GAP_HOUR)];
    expect(gap.expected).toBeNull();
    expect(gap.excess).toBeNull();
  });

  it("makes the excess a range from expected up to actual, flat where actual is not above", () => {
    const plot = toPlotPoints([
      { timestamp: ONSET, actual: 276, expected: 200 },
      { timestamp: "2026-11-27T15:00:00+08:00", actual: 150, expected: 200 },
    ]);
    expect(plot[0].excess).toEqual([200, 276]);
    expect(plot[1].excess).toEqual([200, 200]);
  });
});

describe("timeTicks", () => {
  it("puts day ticks on local midnight, every N days", () => {
    const points = anomalyWindow();
    expect(timeTicks(points, { kind: "days" }).map((t) => formatTick(t))).toEqual(["26 Nov", "27 Nov", "28 Nov"]);
    expect(timeTicks(points, { kind: "days", everyDays: 2 }).map((t) => formatTick(t))).toEqual(["26 Nov", "28 Nov"]);
  });

  it("puts hour ticks every N local hours", () => {
    const ticks = { kind: "hours", everyHours: 12 } as const;
    expect(timeTicks(anomalyWindow(), ticks).map((t) => formatTick(t, ticks))).toEqual([
      "26 Nov, 00:00",
      "26 Nov, 12:00",
      "27 Nov, 00:00",
      "27 Nov, 12:00",
      "28 Nov, 00:00",
      "28 Nov, 12:00",
    ]);
  });

  it("has no ticks without points", () => {
    expect(timeTicks([])).toEqual([]);
  });
});

describe("bands", () => {
  const points = anomalyWindow();
  const ongoing = { id: "A-101", label: "A-101", start: ONSET, end: null };

  it("runs an ongoing band to the end of the chart and clips one that starts before it", () => {
    const early = { id: "A-090", label: "A-090", start: "2026-11-20T00:00:00+08:00", end: "2026-11-26T03:00:00+08:00" };
    const [a, b] = bandRanges([early, ongoing], points);
    expect(a.x1).toBe(Date.parse(points[0].timestamp));
    expect(a.x2).toBe(Date.parse("2026-11-26T03:00:00+08:00"));
    expect(b.x2).toBe(Date.parse(points[points.length - 1].timestamp));
  });

  it("drops a band wholly outside the chart, and draws none when there are none", () => {
    const outside = { id: "old", label: "old", start: "2026-11-01T00:00:00+08:00", end: "2026-11-02T00:00:00+08:00" };
    expect(bandRanges([outside], points)).toEqual([]);
    expect(bandRanges([], points)).toEqual([]);
  });

  it("labels the hours inside a band for the table", () => {
    expect(bandLabelAt(ONSET, [ongoing])).toBe("A-101");
    expect(bandLabelAt("2026-11-27T13:00:00+08:00", [ongoing])).toBe("");
  });
});

describe("percentAboveExpected", () => {
  it("compares totals from a point on, skipping hours with no baseline", () => {
    const points = anomalyWindow();
    expect(percentAboveExpected(points, Date.parse(ONSET))).toBe(38);
    expect(percentAboveExpected(points.slice(0, 10))).toBe(0);
  });

  it("is null when no hour has a baseline", () => {
    expect(percentAboveExpected([{ timestamp: ONSET, actual: 5, expected: null }])).toBeNull();
  });
});

describe("lineChartSummary", () => {
  it("describes the anomaly screen: range and the rise from the onset", () => {
    expect(
      lineChartSummary({ title: "AHU-3 hourly consumption", points: anomalyWindow(), onset: { at: ONSET, label: "Rule fired" }, ...labels }),
    ).toBe("AHU-3 hourly consumption, 26 – 28 Nov 2026. From 27 Nov, 14:00 observed runs about 38% above expected.");
  });

  it("describes the complex screen: the overall comparison and the shaded bands", () => {
    const bands = [{ id: "A-101", label: "A-101", start: ONSET, end: null }];
    expect(
      lineChartSummary({ title: "AHU-3", points: anomalyWindow(), bands, actualLabel: "Actual", expectedLabel: "Baseline", bandLabel: "Anomaly periods" }),
    ).toBe(
      "AHU-3, 26 – 28 Nov 2026. Actual runs about 18% above baseline overall. " +
        "Anomaly periods shaded: A-101 from 27 Nov, 14:00 to ongoing.",
    );
  });

  it("says so when there is no data", () => {
    expect(lineChartSummary({ title: "AHU-3", points: [], ...labels })).toBe("AHU-3: no data for this period.");
  });
});

describe("shareBarSummary and targetProgressSummary", () => {
  it("lists every segment with its share", () => {
    expect(
      shareBarSummary("Annual ICQS utility spend", [
        { id: "bsi", label: "BSI Johor", share: 0.566 },
        { id: "other", label: "Other 16 complexes", share: 0.173, isOther: true },
      ]),
    ).toBe("Annual ICQS utility spend: BSI Johor 56.6%, Other 16 complexes 17.3%.");
  });

  it("reads the run-rate against the target band from the data", () => {
    expect(targetProgressSummary(targetProgress(510_000))).toBe(
      "Annualised run-rate RM 0.51M per year, 12.8% of the lower target, against a target band of RM 4.0M to RM 5.3M per year.",
    );
    const otherTarget = {
      runRateRMPerYear: 1_000_000,
      lowerTargetRM: 2_000_000,
      upperTargetRM: 2_500_000,
      shareOfLowerTarget: 0.5,
      lowerTargetPosition: 0.8,
      barFill: 0.4,
    };
    expect(targetProgressSummary(otherTarget)).toContain("50.0% of the lower target, against a target band of RM 2.0M to RM 2.5M");
  });
});

describe("cssPercent", () => {
  it("clamps to 0–100% and treats non-finite as 0", () => {
    expect(cssPercent(0.755)).toBe("75.5%");
    expect(cssPercent(1.4)).toBe("100%");
    expect(cssPercent(-1)).toBe("0%");
    expect(cssPercent(Number.NaN)).toBe("0%");
  });
});

describe("valueTicks", () => {
  const at = (actual: number, expected: number | null = null) => ({ timestamp: ONSET, actual, expected });

  it("gives round steps from 0 up past the peak, as in the mockups", () => {
    expect(valueTicks([at(276, 200), at(340)])).toEqual([0, 100, 200, 300, 400]);
    expect(valueTicks([at(9.2)])).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(valueTicks([at(1840)])).toEqual([0, 500, 1000, 1500, 2000]);
  });

  it("still has an axis with no positive value", () => {
    expect(valueTicks([])).toEqual([0, 1]);
    expect(valueTicks([at(0, 0)])).toEqual([0, 1]);
  });
});
