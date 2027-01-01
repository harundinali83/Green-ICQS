// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { anomalyHref, complexHref, PortfolioOverview, SAVINGS_CAVEAT, sinceText } from "@/components/overview/PortfolioOverview";
import { Delta, DELTA_WARNING_PERCENT, deltaTone } from "@/components/ui/Delta";
import { formatRM } from "@/domain/format";
import { getEnergyOverview } from "@/server/energy";
import { getPortfolioOverview, type PortfolioOverview as Overview } from "@/server/monitoring";
import { analyseComplex } from "@/server/monitoring/analysis";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import { seededRepositories } from "../server/seed-repos";

// GI-19 acceptance criteria: the overview renders `getPortfolioOverview` on the
// seed as mockup/index.html; increases ≥ 5% use the warning colour and ▲,
// decreases ▼; every complex and anomaly links to its detail page; the savings
// card carries the MVP-estimate caveat (ARCHITECTURE.md 6.3).

const DEMO_NOW = "2026-12-02T23:59:59+08:00";
let overview: Overview;

beforeAll(async () => {
  const repos = seededRepositories();
  overview = await getPortfolioOverview(undefined, {
    repos,
    analyse: (id, now, days) => analyseComplex(repos, id, now, days),
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
  });
}, 60_000);

afterEach(cleanup);

describe("deltaTone", () => {
  it.each([
    [9.4, "warning"],
    [31, "warning"],
    [DELTA_WARNING_PERCENT, "warning"],
    [4.96, "warning"], // prints "+5.0%"
    [4.94, "neutral"],
    [4.1, "neutral"],
    [0, "neutral"],
    [-0.04, "neutral"], // prints "0.0%"
    [-0.6, "better"],
    [null, "neutral"],
    [Number.NaN, "neutral"],
  ] as const)("%s → %s", (percent, tone) => {
    expect(deltaTone(percent)).toBe(tone);
  });

  it("prints the arrow and says the direction to screen readers", () => {
    const { container } = render(
      <>
        <Delta percent={9.4} />
        <Delta percent={1.2} />
        <Delta percent={-0.6} />
        <Delta percent={null} />
      </>,
    );
    const spans = container.querySelectorAll("[data-tone]");
    expect([...spans].map((s) => s.textContent)).toEqual([
      "▲ +9.4% above baseline",
      "▲ +1.2% above baseline",
      "▼ −0.6% below baseline",
      "—",
    ]);
    expect(spans[0].className).toContain("text-warning");
    expect(spans[1].className).not.toContain("text-warning");
    expect(spans[2].className).toContain("text-success");
  });
});

describe("sinceText", () => {
  it("prints the time, or the date alone at midnight", () => {
    expect(sinceText("2026-11-27T14:00:00+08:00")).toBe("since 27 Nov, 14:00");
    expect(sinceText("2026-11-24T00:00:00+08:00")).toBe("since 24 Nov");
  });
});

describe("PortfolioOverview on the seed", () => {
  it("shows the heading and the four KPI cards from the mockup", () => {
    render(<PortfolioOverview energy={getEnergyOverview()} overview={overview} />);
    expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeTruthy();
    expect(
      screen.getByText(
        "Bangunan Sultan Iskandar · 26 Nov – 2 Dec 2026 · compared with an hour-of-week median baseline (trailing 4 weeks)",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Annual utility spend (BSI Johor)")).toBeTruthy();
    expect(screen.getByText("of RM 26.87M across all 19 ICQS complexes")).toBeTruthy();
    expect(screen.getByText("2 critical · 0 high · 2 medium · 1 low")).toBeTruthy();
    expect(screen.getByText("1 open · 1 in progress")).toBeTruthy();
    expect(screen.getByText("RM 14,394")).toBeTruthy();
    expect(screen.getByText(/17\.7 tCO₂e avoided · 3 resolved actions/)).toBeTruthy();
  });

  it("labels the savings card as an MVP estimate on synthetic data", () => {
    render(<PortfolioOverview energy={getEnergyOverview()} overview={overview} />);
    const value = screen.getByText("RM 14,394");
    const card = value.parentElement as HTMLElement;
    expect(within(card).getByText("Estimated savings to date")).toBeTruthy();
    expect(within(card).getByText(SAVINGS_CAVEAT)).toBeTruthy();
    expect(SAVINGS_CAVEAT).toBe("MVP estimate on synthetic data");
  });

  it("shows only the pilot site, with deltas, badges and a link (GI-34)", () => {
    render(<PortfolioOverview energy={getEnergyOverview()} overview={overview} />);
    const table = screen.getByRole("table", { name: /BSI Johor: annual utility spend/ });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent))).toEqual([
      ["Bangunan Sultan IskandarJohor", "RM 15.20M", "▲ +13.1% above baseline", "▲ +31.4% above baseline", "2 Critical2 Medium1 Low"],
    ]);
    const links = rows.map((r) => within(r).getByRole("link").getAttribute("href"));
    expect(links).toEqual(["/complexes/bsi-johor"]);

    const tones = rows.map((r) => [...r.querySelectorAll("[data-tone]")].map((s) => s.getAttribute("data-tone")));
    expect(tones).toEqual([["warning", "warning"]]);
    expect(document.body.textContent).not.toMatch(/KSAB|BKH|Abu Bakar|Kayu Hitam|pilot complex/i);
  });

  it("shows the share bar with the other 18 complexes last", () => {
    render(<PortfolioOverview energy={getEnergyOverview()} overview={overview} />);
    expect(
      screen.getByRole("img", { name: /BSI Johor 56\.6%, Other 18 complexes 43\.4%/ }),
    ).toBeTruthy();
  });

  it("shows the ongoing excess cost and links to the anomaly to act on first (GI-35)", () => {
    render(<PortfolioOverview energy={getEnergyOverview()} overview={overview} />);
    const panel = screen.getByRole("region", { name: "Excess cost now" });
    expect(panel.textContent).toContain(`${formatRM(overview.excess.rmPerDay)} /day`);
    const link = within(panel).getByRole("link", { name: "Review A-101" });
    expect(panel.textContent).toContain("from 5 ongoing anomalies. Synthetic data.");
    const a101 = overview.latestAnomalies.find((a) => a.label === "A-101");
    expect(link.getAttribute("href")).toBe(anomalyHref(a101!.id));
  });

  it("lists the latest anomalies with a link to each", () => {
    render(<PortfolioOverview energy={getEnergyOverview()} overview={overview} />);
    const section = screen.getByRole("heading", { name: "Latest anomalies" }).closest("section") as HTMLElement;
    expect(within(section).getByText("5 open")).toBeTruthy();
    const items = within(section).getAllByRole("listitem");
    expect(items.map((li) => within(li).getByRole("link").textContent)).toEqual([
      "Night-time water flow 3.8× expected",
      "AHU-3 drawing 38% above baseline",
      "Lighting LP-2 on outside schedule",
      "Chiller plant minimum load creeping up (+14%)",
      "Cold-chain store minimum load creeping up (+8%)",
    ]);
    expect(items.map((li) => within(li).getByRole("link").getAttribute("href"))).toEqual(
      overview.latestAnomalies.map((a) => anomalyHref(a.id)),
    );
    expect(items[1].textContent).toContain("BSI Johor · AHU-3 · since 27 Nov, 14:00");
    expect(items[3].textContent).toContain("since 24 Nov");
    expect(items.map((li) => li.querySelector("span span")?.textContent)).toEqual([
      "Critical",
      "Critical",
      "Medium",
      "Medium",
      "Low",
    ]);
  });
});

describe("PortfolioOverview edge cases", () => {
  it("shows empty states with nothing open and nothing resolved", () => {
    const quiet: Overview = {
      ...overview,
      openAnomalies: { critical: 0, high: 0, medium: 0, low: 0, total: 0 },
      activeWorkOrders: { total: 0, open: 0, inProgress: 0 },
      savings: { savedRM: 0, avoidedTCO2e: 0, resolvedCount: 0 },
      complexes: overview.complexes.map((c) => ({
        ...c,
        openAnomalies: { critical: 0, high: 0, medium: 0, low: 0, total: 0 },
        water: { ...c.water, deviationPercent: null },
      })),
      excess: { rmPerDay: 0, ongoingCount: 0, actFirst: null },
      latestAnomalies: [],
    };
    render(<PortfolioOverview energy={getEnergyOverview()} overview={quiet} />);
    expect(screen.getByText("No open anomalies.")).toBeTruthy();
    const excess = screen.getByRole("region", { name: "Excess cost now" });
    expect(excess.textContent).toContain("No anomaly is running above baseline. Synthetic data.");
    expect(within(excess).queryByRole("link")).toBeNull();
    expect(screen.getAllByText("None")).toHaveLength(1);
    const savings = screen.getByText("Estimated savings to date").parentElement as HTMLElement;
    expect(within(savings).getByText("RM 0")).toBeTruthy();
    expect(screen.getByText(/0 resolved actions/)).toBeTruthy();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(1);
  });

  it("shows the cost but nothing to act on when every ongoing anomaly has a work order (GI-35)", () => {
    render(
      <PortfolioOverview energy={getEnergyOverview()} overview={{ ...overview, excess: { ...overview.excess, actFirst: null } }} />,
    );
    const panel = screen.getByRole("region", { name: "Excess cost now" });
    expect(panel.textContent).toContain(`${formatRM(overview.excess.rmPerDay)} /day`);
    expect(panel.textContent).not.toContain("Act on this first");
    expect(within(panel).queryByRole("link")).toBeNull();
  });

  it("says how many are shown when more anomalies are open than listed", () => {
    render(
      <PortfolioOverview energy={getEnergyOverview()} overview={{ ...overview, openAnomalies: { ...overview.openAnomalies, total: 8 } }} />,
    );
    expect(screen.getByText("Showing 5 of 8 open")).toBeTruthy();
  });

  it("builds detail links", () => {
    expect(complexHref("bsi-johor")).toBe("/complexes/bsi-johor");
    expect(anomalyHref("a 1")).toBe("/anomalies/a%201");
  });
});
