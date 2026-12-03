// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ActualVsBaselineChart, ShareBar, TargetProgressBar } from "@/components/charts";
import { formatNumber, formatShortDateTime, formatShare } from "@/domain/format";
import { targetProgress } from "@/domain/savings";
import { anomalyWindow, GAP_HOUR, ONSET } from "./chartFixtures";

// GI-18 acceptance criteria: the charts render from view-model data, and the
// "Show data" table lists the same values as the chart. jsdom has no layout, so
// Recharts' ResponsiveContainer draws nothing here; resizing at phone width is
// checked in the browser (GI-27 covers it end to end).

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(cleanup);

function tableRows(caption: RegExp) {
  const table = screen.getByRole("table", { name: caption, hidden: true });
  return within(table)
    .getAllByRole("row", { hidden: true })
    .slice(1)
    .map((row) => [...row.querySelectorAll("th, td")].map((c) => c.textContent));
}

describe("ActualVsBaselineChart", () => {
  const points = anomalyWindow();

  it("summarises the chart in its aria-label", () => {
    render(
      <ActualVsBaselineChart
        title="AHU-3 hourly consumption"
        unit="kWh"
        points={points}
        showExcess
        onset={{ at: ONSET, label: "Rule fired" }}
        actualLabel="Observed"
        expectedLabel="Expected"
      />,
    );
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
      "AHU-3 hourly consumption, 26 – 28 Nov 2026. From 27 Nov, 14:00 observed runs about 38% above expected.",
    );
  });

  it("lists every point in the data table, with a blank baseline in the gap", () => {
    render(<ActualVsBaselineChart title="AHU-3" unit="kWh" points={points} />);
    const rows = tableRows(/AHU-3/);
    expect(rows).toEqual(
      points.map((p) => [formatShortDateTime(p.timestamp), formatNumber(p.actual), formatNumber(p.expected)]),
    );
    const gap = rows[points.findIndex((p) => p.timestamp === GAP_HOUR)];
    expect(gap[2]).toBe("—");
  });

  it("adds a band column only when a band is on the chart", () => {
    const bands = [{ id: "A-101", label: "A-101", start: ONSET, end: null }];
    render(<ActualVsBaselineChart title="AHU-3" unit="kWh" points={points} bands={bands} />);
    const rows = tableRows(/AHU-3/);
    expect(rows[0]).toHaveLength(4);
    expect(rows[rows.length - 1][3]).toBe("A-101");
    expect(screen.getByText("Anomaly periods", { selector: "li" })).toBeTruthy();
  });

  it("draws no band and no band column when there are no anomalies", () => {
    render(<ActualVsBaselineChart title="AHU-3" unit="m3" points={points} bands={[]} />);
    expect(tableRows(/AHU-3/)[0]).toHaveLength(3);
    expect(screen.queryByText("Anomaly periods")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Actual (m³)", hidden: true })).toBeTruthy();
  });

  it("shows an empty state without points", () => {
    render(<ActualVsBaselineChart title="AHU-3" unit="kWh" points={[]} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("AHU-3: no data for this period.");
    expect(screen.getAllByText("No data for this period.").length).toBeGreaterThan(0);
  });
});

describe("ShareBar", () => {
  const segments = [
    { id: "other", label: "Other 16 complexes", share: 0.173, amountRM: 4_670_000, isOther: true },
    { id: "bsi", label: "BSI Johor", share: 0.566, amountRM: 15_210_000 },
    { id: "ksab", label: "KSAB", share: 0.187, amountRM: 5_020_000 },
    { id: "bkh", label: "BKH", share: 0.074, amountRM: 1_970_000 },
  ];

  it("puts 'other' last and sizes each segment by its share", () => {
    const { container } = render(<ShareBar title="Annual ICQS utility spend" segments={segments} />);
    const bar = screen.getByRole("img");
    expect(bar.getAttribute("aria-label")).toBe(
      "Annual ICQS utility spend: BSI Johor 56.6%, KSAB 18.7%, BKH 7.4%, Other 16 complexes 17.3%.",
    );
    const widths = [...bar.children].map((c) => (c as HTMLElement).style.width);
    expect(widths).toEqual(["56.6%", "18.7%", "7.4%", "17.3%"]);
    expect(container.querySelector("li")?.textContent).toBe("BSI Johor 56.6%");
  });

  it("lists the same shares in the table as in the legend", () => {
    render(<ShareBar title="Annual ICQS utility spend" segments={segments} />);
    const rows = tableRows(/Annual ICQS utility spend/);
    expect(rows.map((r) => r[1])).toEqual([0.566, 0.187, 0.074, 0.173].map(formatShare));
    expect(rows[0][2]).toBe("RM 15,210,000");
  });
});

describe("TargetProgressBar", () => {
  it("draws the target band and the run-rate from the data", () => {
    render(<TargetProgressBar progress={targetProgress(510_000)} />);
    const bar = screen.getByRole("img");
    expect(bar.getAttribute("aria-label")).toBe(
      "Annualised run-rate RM 0.51M per year, 12.8% of the lower target, against a target band of RM 4.0M to RM 5.3M per year.",
    );
    const [band, fill] = [...bar.children] as HTMLElement[];
    expect(band.style.left).toBe("75.47%");
    expect(fill.style.width).toBe("9.62%");
    expect(screen.getByText("RM 0")).toBeTruthy();
    expect(screen.getByText("RM 4.0M")).toBeTruthy();
    expect(screen.getByText("RM 5.3M")).toBeTruthy();
  });

  it("moves the marks with a different target", () => {
    render(
      <TargetProgressBar
        progress={{
          runRateRMPerYear: 3_000_000,
          lowerTargetRM: 2_000_000,
          upperTargetRM: 2_500_000,
          shareOfLowerTarget: 1.5,
          lowerTargetPosition: 0.8,
          barFill: 1,
        }}
      />,
    );
    const [band, fill] = [...screen.getByRole("img").children] as HTMLElement[];
    expect(band.style.left).toBe("80%");
    expect(fill.style.width).toBe("100%");
    expect(screen.getByText("RM 2.5M")).toBeTruthy();
    expect(tableRows(/Progress toward the annual target/).map((r) => r[1])).toEqual([
      "RM 3.00M / yr",
      "RM 2.0M / yr",
      "RM 2.5M / yr",
      "150.0%",
    ]);
  });
});

// A tripwire, not a proof: it catches the mockup's target and share figures
// pasted into a component, but not a figure written some other way. The
// behavioural guard is "moves the marks with a different target" above.
describe("no hard-coded figures", () => {
  it.each(["ActualVsBaselineChart.tsx", "LinePlot.tsx", "ShareBar.tsx", "TargetProgressBar.tsx", "chartModel.ts"])(
    "%s holds no target or share figures",
    (file) => {
      const source = readFileSync(`src/components/charts/${file}`, "utf8");
      expect(source).not.toMatch(/4[._]?0{3}[._]?0{3}|5[._]?3{1}0{2}[._]?0{3}|\b4\.0M|\b5\.3M|56\.6|18\.7/);
    },
  );
});
