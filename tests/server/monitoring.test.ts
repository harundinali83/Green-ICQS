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
  it("has 5 open anomalies: 2 critical, 2 medium, 1 low", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    expect(o.openAnomalies).toEqual({ critical: 2, high: 0, medium: 2, low: 1, total: 5 });
  });

  it("has RM 14,394 saved and 17.7 tCO₂e avoided over 3 resolved actions", async () => {
    const { savings } = await getPortfolioOverview(undefined, deps());
    expect(savings.savedRM).toBeCloseTo(14_394, 6);
    expect(savings.avoidedTCO2e.toFixed(1)).toBe("17.7");
    expect(savings.resolvedCount).toBe(3);
  });

  it("has 2 active work orders: 1 open, 1 in progress", async () => {
    const { activeWorkOrders } = await getPortfolioOverview(undefined, deps());
    expect(activeWorkOrders).toEqual({ total: 2, open: 1, inProgress: 1 });
  });

  it("has the pilot site's RM 15.20M of RM 26.87M and its share", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    expect(o.spend).toMatchObject({
      portfolioAnnualRM: 26_870_000,
      portfolioComplexCount: 19,
      pilotAnnualRM: 15_200_000,
      pilotComplexCount: 1,
      otherComplexCount: 18,
    });
    expect((o.spend.otherShareOfPortfolio * 100).toFixed(1)).toBe("43.4");
    const shares = Object.fromEntries(o.complexes.map((c) => [c.id, (c.shareOfPortfolio * 100).toFixed(1)]));
    expect(shares).toEqual({ "bsi-johor": "56.6" });
  });

  it("compares 26 Nov – 2 Dec with the baseline per complex: BSI electricity +13.1%", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    expect(o.period).toEqual({ days: 7, from: "2026-11-26T00:00:00+08:00", to: DEMO_NOW });
    const rows = Object.fromEntries(
      o.complexes.map((c) => [c.id, [pct1(c.electricity.deviationPercent), pct1(c.water.deviationPercent)]]),
    );
    expect(rows).toEqual({
      "bsi-johor": ["13.1", "31.4"],
    });
  });

  it("counts open anomalies per complex by severity", async () => {
    const o = await getPortfolioOverview(undefined, deps());
    const counts = Object.fromEntries(o.complexes.map((c) => [c.id, c.openAnomalies]));
    expect(counts).toEqual({ "bsi-johor": { critical: 2, high: 0, medium: 2, low: 1, total: 5 } });
  });

  it("lists the latest anomalies most severe first, then newest", async () => {
    const { latestAnomalies } = await getPortfolioOverview(undefined, deps());
    expect(latestAnomalies.map((a) => [a.label, a.severity, a.start])).toEqual([
      ["A-103", "critical", "2026-11-29T01:00:00+08:00"],
      ["A-101", "critical", "2026-11-27T14:00:00+08:00"],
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
      "Night-time water flow 3.8× expected",
      "AHU-3 drawing 38% above baseline",
      "Lighting LP-2 on outside schedule",
      "Chiller plant minimum load creeping up (+14%)",
      "Cold-chain store minimum load creeping up (+8%)",
    ]);
    expect(byLabel["A-103"].workOrder).toMatchObject({ label: "WO-030", status: "Open" });
    expect(byLabel["A-104"].workOrder).toMatchObject({ label: "WO-029", status: "InProgress" });
    expect(byLabel["A-101"].workOrder).toBeNull();
  });

  it("adds up the ongoing anomalies and puts A-101 first to act on (GI-35)", async () => {
    const { excess, latestAnomalies } = await getPortfolioOverview(undefined, deps());
    expect(Math.round(excess.rmPerDay)).toBe(1718);
    expect(excess.ongoingCount).toBe(5);
    expect(excess.actFirst).toEqual(latestAnomalies.find((a) => a.label === "A-101"));
  });

  it("chooses the one to act on first from every open anomaly, not only the five listed (GI-35)", async () => {
    // Two more on Lighting LP-2, older and low, so they sort last: one costlier
    // than A-101 and still running, one costlier still but ended.
    const base = deps();
    const extra = (id: string, excess: number, end: string | null) => ({ id, excess, end });
    const o = await getPortfolioOverview(undefined, {
      ...base,
      analyse: async (id, now, days) => {
        const analysis = await base.analyse(id, now, days);
        const source = analysis?.findings.find((f) => f.anomaly.meterId === "bsi-lighting-lp2");
        if (!analysis || !source) throw new Error("A-102 is missing from the seed.");
        const added = [
          extra("extra-running", 1_000, null),
          extra("extra-ended", 2_000, "2026-11-12T00:00:00+08:00"),
        ].map((x) => ({
          ...source,
          anomaly: { ...source.anomaly, ...x, severity: "low" as const, start: "2026-11-10T00:00:00+08:00" },
        }));
        return { ...analysis, findings: [...analysis.findings, ...added] };
      },
    });
    expect(o.openAnomalies.total).toBe(7);
    expect(o.latestAnomalies).toHaveLength(5);
    expect(o.latestAnomalies.map((a) => a.id)).not.toContain("extra-running");
    expect(o.excess.actFirst?.id).toBe("extra-running");
    expect(o.excess.ongoingCount).toBe(6);
    expect(o.excess.rmPerDay).toBeCloseTo(
      o.latestAnomalies.reduce((sum, a) => sum + a.rmPerDay, 0) + (o.excess.actFirst?.rmPerDay ?? 0),
    );
  });

  it("rejects a period that is not a whole number of days", async () => {
    await expect(getPortfolioOverview({ days: 0 }, deps())).rejects.toThrow(RangeError);
  });
});

describe("getComplexDetail on the seed (BSI Johor, electricity)", () => {
  it("lists the meters with alert counts and charts AHU-3, the one with the critical alert", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(c?.meters.map((m) => [m.name, m.alertCount])).toEqual([
      ["AHU-1", 0],
      ["AHU-3", 1],
      ["Chiller plant", 1],
      ["Cold-chain store", 1],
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

  it("gives today +38% vs expected and RM 840/day of excess", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(Math.round(c?.today.deviationPercent ?? 0)).toBe(38);
    expect(c?.lastDays.days).toBe(7);
    expect(c?.lastDays.actual).toBeGreaterThan(c?.lastDays.expected ?? Infinity);
    expect(round10(c?.excessRMPerDay ?? 0)).toBe(840);
  });

  it("tables the five anomalies with rule, deviation and cost; 5 open, 2 resolved in 30 days", async () => {
    const c = await getComplexDetail("bsi-johor", "electricity", undefined, deps());
    expect(
      c?.anomalies.map((a) => [a.label, a.ruleId, Math.round(a.deviationPercent ?? 0), round10(a.rmPerDay), a.workOrder?.label ?? null]),
    ).toEqual([
      ["A-103", "water-surge", 282, 540, "WO-030"],
      ["A-101", "ahu-overconsumption", 38, 840, null],
      ["A-102", "off-hours-load", 22, 140, null],
      ["A-104", "continuous-baseload-creep", 14, 170, "WO-029"],
      ["A-105", "continuous-baseload-creep", 8, 30, null],
    ]);
    expect(c?.counts).toEqual({ open: 5, resolvedRecently: 2, resolvedRecentlyDays: 30 });
  });

  it("charts a chosen meter, and the water meters for utility water", async () => {
    const lighting = await getComplexDetail("bsi-johor", "electricity", "bsi-lighting-lp2", deps());
    expect(lighting?.meter?.id).toBe("bsi-lighting-lp2");
    expect(lighting?.chart.anomalyBands.map((b) => b.label)).toEqual(["A-102"]);
    expect(round10(lighting?.excessRMPerDay ?? 0)).toBe(140);

    const water = await getComplexDetail("bsi-johor", "water", undefined, deps());
    expect(water?.meters.every((m) => m.unit === "m3")).toBe(true);
    expect(water?.meter?.id).toBe("bsi-water-main");
  });
});

describe("getAnomalyDetail on the seed (A-101)", () => {
  it("returns 278 vs 202 kWh/h, 1,840 kWh/day and RM 840/day", async () => {
    const a = await getAnomalyDetail("A-101", deps());
    expect(Math.round(a?.anomaly.observed ?? 0)).toBe(278);
    expect(Math.round(a?.anomaly.expected ?? 0)).toBe(202);
    expect(round10(a?.impact.unitsPerDay ?? 0)).toBe(1_840);
    expect(round10(a?.impact.rmPerDay ?? 0)).toBe(840);
    expect(a?.impact.tCO2ePerDay.toFixed(2)).toBe("1.36");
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
    const byId = await getAnomalyDetail("water-surge:bsi-water-main:2026-11-29T01:00:00+08:00", deps());
    expect(byId?.anomaly.label).toBe("A-103");
    expect(byId?.workOrder).toMatchObject({ label: "WO-030", status: "Open" });
  });

  it("uses each rule's hours a day: A-102 and A-103 only at night, A-104 round the clock", async () => {
    const hours = async (label: string) => (await getAnomalyDetail(label, deps()))?.impact.activeHoursPerDay;
    expect(await hours("A-102")).toBe(8);
    expect(await hours("A-103")).toBe(8);
    expect(await hours("A-104")).toBe(24);
    expect(round10((await getAnomalyDetail("A-102", deps()))?.impact.rmPerDay ?? 0)).toBe(140);
  });
});

describe("not found", () => {
  it("returns null for an unknown complex, meter or anomaly", async () => {
    await expect(getComplexDetail("nowhere", "electricity", undefined, deps())).resolves.toBeNull();
    await expect(getComplexDetail("bsi-johor", "electricity", "no-such-meter", deps())).resolves.toBeNull();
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
    expect(round10(a?.impact.rmPerDay ?? 0)).toBe(840);
    expect(a?.impact.daysOngoing).toBe(5);
  });

  it("uses the default demo date when DEMO_NOW is not set", async () => {
    const unset = () => clockNow({}, () => new Date("2027-06-15T09:30:00+08:00"));
    const o = await getPortfolioOverview(undefined, deps({ now: unset }));
    expect(o.now).toBe(DEMO_NOW);
    expect(o.openAnomalies.total).toBe(5);
  });
});
