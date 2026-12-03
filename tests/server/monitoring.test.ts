import { describe, expect, it } from "vitest";
import type { WorkOrder } from "@/domain/types";
import { now as clockNow } from "@/server/clock";
import {
  getAnomalyDetail,
  getComplexDetail,
  getPortfolioOverview,
  type MonitoringDeps,
} from "@/server/monitoring";
import { analyseComplex } from "@/server/monitoring/analysis";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import { seededRepositories } from "./seed-repos";

// GI-13: the monitoring services on the seed give the mockup figures
// (mockup/index.html, complex.html, anomaly.html). In-memory repositories
// stand in for Postgres; the uncached analysis stands in for the cached one.

const DEMO_NOW = "2026-12-02T23:59:59+08:00";

function deps(overrides: Partial<MonitoringDeps> = {}): MonitoringDeps {
  const repos = overrides.repos ?? seededRepositories();
  return {
    repos,
    analyse: (id, now, days) => analyseComplex(repos, id, now, days),
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
    ...overrides,
  };
}

const round10 = (n: number) => Math.round(n / 10) * 10;
const pct1 = (n: number | null) => (n === null ? null : n.toFixed(1));

describe("getPortfolioOverview on the seed", () => {
  it("has 5 open anomalies: 1 critical, 1 high, 2 medium, 1 low", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    expect(o.openAnomalies).toEqual({ critical: 1, high: 1, medium: 2, low: 1, total: 5 });
  });

  it("has RM 14,088 saved and 18.2 tCO₂e avoided over 3 resolved actions", async () => {
    const { savings } = await getPortfolioOverview(undefined, deps());
    expect(savings.savedRM).toBeCloseTo(14_088, 6);
    expect(savings.avoidedTCO2e.toFixed(1)).toBe("18.2");
    expect(savings.resolvedCount).toBe(3);
  });

  it("has 2 active work orders: 1 open, 1 in progress", async () => {
    const { activeWorkOrders } = await getPortfolioOverview(undefined, deps());
    expect(activeWorkOrders).toEqual({ total: 2, open: 1, inProgress: 1 });
  });

  it("has the pilot's RM 22.20M of RM 26.87M and each complex's share", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    expect(o.spend).toMatchObject({
      portfolioAnnualRM: 26_870_000,
      portfolioComplexCount: 19,
      pilotAnnualRM: 22_200_000,
      pilotComplexCount: 3,
      otherComplexCount: 16,
    });
    expect((o.spend.otherShareOfPortfolio * 100).toFixed(1)).toBe("17.4");
    const shares = Object.fromEntries(o.complexes.map((c) => [c.id, (c.shareOfPortfolio * 100).toFixed(1)]));
    expect(shares).toEqual({ "bsi-johor": "56.6", ksab: "18.7", bkh: "7.4" });
  });

  it("compares 26 Nov – 2 Dec with the baseline per complex: BSI electricity +9.4%", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    expect(o.period).toEqual({ days: 7, from: "2026-11-26T00:00:00+08:00", to: DEMO_NOW });
    const rows = Object.fromEntries(
      o.complexes.map((c) => [c.id, [pct1(c.electricity.deviationPercent), pct1(c.water.deviationPercent)]]),
    );
    expect(rows).toEqual({
      "bsi-johor": ["9.4", "1.2"],
      ksab: ["4.1", "31.0"],
      bkh: ["1.8", "-0.6"],
    });
  });

  it("counts open anomalies per complex by severity", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    const counts = Object.fromEntries(o.complexes.map((c) => [c.id, c.openAnomalies]));
    expect(counts["bsi-johor"]).toEqual({ critical: 1, high: 0, medium: 1, low: 0, total: 2 });
    expect(counts.ksab).toEqual({ critical: 0, high: 1, medium: 1, low: 0, total: 2 });
    expect(counts.bkh).toEqual({ critical: 0, high: 0, medium: 0, low: 1, total: 1 });
  });

  it("lists the latest anomalies most severe first, then newest", async () => {
    const { latestAnomalies } = await getPortfolioOverview(undefined, deps());
    expect(latestAnomalies.map((a) => [a.label, a.severity, a.start])).toEqual([
      ["A-101", "critical", "2026-11-27T14:00:00+08:00"],
      ["A-103", "high", "2026-11-29T01:00:00+08:00"],
      ["A-102", "medium", "2026-11-30T22:00:00+08:00"],
      ["A-104", "medium", "2026-11-24T00:00:00+08:00"],
      ["A-105", "low", "2026-11-21T00:00:00+08:00"],
    ]);
    const byLabel = Object.fromEntries(latestAnomalies.map((a) => [a.label, a]));
    expect(Math.round(byLabel["A-101"].deviationPercent ?? 0)).toBe(38);
    expect(byLabel["A-103"].ratio?.toFixed(1)).toBe("3.8");
    expect(Math.round(byLabel["A-104"].deviationPercent ?? 0)).toBe(14);
    expect(Math.round(byLabel["A-105"].deviationPercent ?? 0)).toBe(8);
    expect(latestAnomalies.map((a) => a.title)).toEqual([
      "AHU-3 drawing 38% above baseline",
      "Night-time water flow 3.8× expected",
      "Lighting LP-2 on outside schedule",
      "Chiller-1 minimum load creeping up (+14%)",
      "Cold-chain store minimum load creeping up (+8%)",
    ]);
    expect(byLabel["A-103"].workOrder).toMatchObject({ label: "WO-030", status: "Open" });
    expect(byLabel["A-104"].workOrder).toMatchObject({ label: "WO-029", status: "InProgress" });
    expect(byLabel["A-101"].workOrder).toBeNull();
  });

  it("rejects a period that is not a whole number of days", async () => {
    await expect(getPortfolioOverview({ days: 0 }, deps())).rejects.toThrow(RangeError);
  });
});

describe("getComplexDetail on the seed (BSI Johor, electricity)", () => {
  it("lists the meters with alert counts and charts AHU-3, the one with the critical alert", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(c?.meters.map((m) => [m.name, m.alertCount])).toEqual([
      ["AHU-3", 1],
      ["Chiller plant", 0],
      ["Lighting LP-2", 1],
      ["Other building loads", 0],
    ]);
    expect(c?.meter?.id).toBe("bsi-ahu-3");
    expect(c?.complex.shareOfPortfolio.toFixed(3)).toBe("0.566");
  });

  it("gives 14 days of hourly actual and baseline points, with A-101's anomaly band", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(c?.chart.from).toBe("2026-11-19T00:00:00+08:00");
    expect(c?.chart.points).toHaveLength(14 * 24);
    expect(c?.chart.points.every((p) => p.expected !== null)).toBe(true);
    expect(c?.chart.anomalyBands).toEqual([
      expect.objectContaining({ label: "A-101", start: "2026-11-27T14:00:00+08:00", end: null }),
    ]);
  });

  it("gives today +38% vs expected and RM 940/day of excess", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(Math.round(c?.today.deviationPercent ?? 0)).toBe(38);
    expect(c?.lastDays.days).toBe(7);
    expect(c?.lastDays.actual).toBeGreaterThan(c?.lastDays.expected ?? Infinity);
    expect(round10(c?.excessRMPerDay ?? 0)).toBe(940);
  });

  it("tables A-101 and A-102 with rule, deviation and cost; 2 open, 1 resolved in 30 days", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(
      c?.anomalies.map((a) => [a.label, a.ruleId, Math.round(a.deviationPercent ?? 0), round10(a.rmPerDay), a.workOrder]),
    ).toEqual([
      ["A-101", "ahu-overconsumption", 38, 940, null],
      ["A-102", "off-hours-load", 22, 160, null],
    ]);
    expect(c?.counts).toEqual({ open: 2, resolvedRecently: 1, resolvedRecentlyDays: 30 });
  });

  it("charts a chosen meter, and the water meters for utility water", async () => {
    const lighting = await getComplexDetail("bsi-johor", "electricity", "bsi-lighting-lp2", deps());
    expect(lighting?.meter?.id).toBe("bsi-lighting-lp2");
    expect(lighting?.chart.anomalyBands.map((b) => b.label)).toEqual(["A-102"]);
    expect(round10(lighting?.excessRMPerDay ?? 0)).toBe(160);

    const water = await getComplexDetail("ksab", "water", undefined, deps());
    expect(water?.meters.every((m) => m.unit === "m3")).toBe(true);
    expect(water?.meter?.id).toBe("ksab-water-main");
  });
});

describe("getAnomalyDetail on the seed (A-101)", () => {
  it("returns 278 vs 202 kWh/h, 1,840 kWh/day and RM 940/day", async () => {
    const a = await getAnomalyDetail("A-101", deps());
    expect(Math.round(a?.anomaly.observed ?? 0)).toBe(278);
    expect(Math.round(a?.anomaly.expected ?? 0)).toBe(202);
    expect(round10(a?.impact.unitsPerDay ?? 0)).toBe(1_840);
    expect(round10(a?.impact.rmPerDay ?? 0)).toBe(940);
    expect(a?.impact.tCO2ePerDay.toFixed(2)).toBe("1.40");
  });

  it("gives the onset, days ongoing, excess so far and the chart around the onset", async () => {
    const a = await getAnomalyDetail("A-101", deps());
    expect(a?.onset).toBe("2026-11-27T14:00:00+08:00");
    expect(a?.impact.daysOngoing).toBe(5);
    expect(Math.round((a?.impact.unitsSoFar ?? 0) / 100) * 100).toBe(9_200);
    expect(a?.chart).toMatchObject({ from: "2026-11-26T00:00:00+08:00", to: "2026-11-29T00:00:00+08:00" });
    expect(a?.chart.points).toHaveLength(72);
  });

  it("explains why it was flagged and what to do", async () => {
    const a = await getAnomalyDetail("A-101", deps());
    expect(a?.why).toEqual({
      ruleId: "ahu-overconsumption",
      condition: "Consumption > baseline × 1.25 for ≥ 6 consecutive hours",
      baseline: "Hour-of-week median, trailing 4 weeks",
      severityReason: "Critical — excess cost above RM 500/day",
    });
    expect(a?.likelyCause).toMatch(/^Clogged filters/);
    expect(a?.playbook).toHaveLength(5);
    expect(a?.playbook[0]).toContain("AHU-3");
    expect(a?.workOrder).toBeNull();
  });

  it("finds an anomaly by id as well as by label, and gives its linked work order", async () => {
    const byId = await getAnomalyDetail("water-surge:ksab-water-main:2026-11-29T01:00:00+08:00", deps());
    expect(byId?.anomaly.label).toBe("A-103");
    expect(byId?.workOrder).toMatchObject({ label: "WO-030", status: "Open" });
  });

  it("uses each rule's hours a day: A-102 and A-103 only at night, A-104 round the clock", async () => {
    const hours = async (label: string) => (await getAnomalyDetail(label, deps()))?.impact.activeHoursPerDay;
    expect(await hours("A-102")).toBe(8);
    expect(await hours("A-103")).toBe(8);
    expect(await hours("A-104")).toBe(24);
    expect(round10((await getAnomalyDetail("A-102", deps()))?.impact.rmPerDay ?? 0)).toBe(160);
  });
});

describe("not found", () => {
  it("returns null for an unknown complex, meter or anomaly", async () => {
    await expect(getComplexDetail("nowhere", "electricity", undefined, deps())).resolves.toBeNull();
    await expect(getComplexDetail("bsi-johor", "electricity", "ksab-chiller-1", deps())).resolves.toBeNull();
    await expect(getComplexDetail("bsi-johor", "water", "bsi-ahu-3", deps())).resolves.toBeNull();
    await expect(getAnomalyDetail("A-999", deps())).resolves.toBeNull();
    await expect(getAnomalyDetail("no-such-anomaly", deps())).resolves.toBeNull();
  });
});

describe("work orders are read fresh, not cached", () => {
  it("closes an anomaly once its work order is resolved", async () => {
    const repos = seededRepositories();
    const real = repos.workOrders;
    const resolvedA103 = (orders: WorkOrder[]) =>
      orders.map((o) =>
        o.anomalyLabel === "A-103"
          ? { ...o, status: "Resolved" as const, resolvedAt: "2026-12-02T10:00:00+08:00" }
          : o,
      );
    const withResolved = { ...repos, workOrders: Object.assign(Object.create(real), { list: async () => resolvedA103(await real.list()) }) };

    const o = await getPortfolioOverview(undefined, deps({ repos: withResolved }));
    expect(o.openAnomalies).toEqual({ critical: 1, high: 0, medium: 2, low: 1, total: 4 });
    expect(o.activeWorkOrders).toEqual({ total: 1, open: 0, inProgress: 1 });
    const a = await getAnomalyDetail("A-103", deps({ repos: withResolved }));
    expect(a?.anomaly.open).toBe(false);
    expect(a?.workOrder?.status).toBe("Resolved");
  });
});

describe("DEMO_NOW", () => {
  it("gives the same numbers when the real date is months after the seed", async () => {
    const months = () => new Date("2027-06-15T09:30:00+08:00");
    const pinned = () => clockNow({ DEMO_NOW }, months);
    const atSeed = await getPortfolioOverview(undefined, deps());
    const later = await getPortfolioOverview(undefined, deps({ now: pinned }));
    expect(later).toEqual(atSeed);

    const a = await getAnomalyDetail("A-101", deps({ now: pinned }));
    expect(round10(a?.impact.rmPerDay ?? 0)).toBe(940);
    expect(a?.impact.daysOngoing).toBe(5);
  });

  it("uses the default demo date when DEMO_NOW is not set", async () => {
    const unset = () => clockNow({}, () => new Date("2027-06-15T09:30:00+08:00"));
    const o = await getPortfolioOverview(undefined, deps({ now: unset }));
    expect(o.now).toBe(DEMO_NOW);
    expect(o.openAnomalies.total).toBe(5);
  });
});
