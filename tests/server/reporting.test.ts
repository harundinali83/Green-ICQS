import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Repositories } from "@/data";
import { buildSavingsReport } from "@/domain/report";
import { estimateSavings } from "@/domain/savings";
import type { WorkOrderResolution } from "@/domain/types";
import { transitionWorkOrder, type NewWorkOrder } from "@/domain/workOrder";
import { getSavingsReport, resolveReportRange, type ReportingDeps } from "@/server/reporting";
import { seededRepositories } from "./seed-repos";

// GI-15: the savings & policy report on the seed gives the mockup figures
// (mockup/report.html). WO-031 is resolved straight through the in-memory
// store, because the work-order service that does it in the app is GI-14.

const DEMO_NOW = "2026-12-02T23:59:59+08:00";
const A101 = "ahu-overconsumption:bsi-ahu-3:2026-11-27T14:00:00+08:00";

function deps(repos: Repositories = seededRepositories()): ReportingDeps {
  return { repos, now: () => new Date(DEMO_NOW) };
}

/** Creates WO-031 from A-101 and resolves it on 2 Dec 2026: 1,840 kWh/day × 30 days. */
async function withWo031Resolved(): Promise<Repositories> {
  const repos = seededRepositories();
  const id = randomUUID();
  const at = "2026-12-02T09:00:00+08:00";
  const order: NewWorkOrder = {
    id,
    anomalyId: A101,
    anomalyLabel: "A-101",
    complexId: "bsi-johor",
    meterId: "bsi-ahu-3",
    title: "Fix AHU-3 overconsumption",
    severity: "critical",
    status: "Open",
    assigneeTeamId: null,
    dueDate: null,
    raisedByRole: "FacilityManager",
    createdAt: at,
    startedAt: null,
    resolvedAt: null,
    updatedAt: at,
  };
  const created = await repos.workOrders.create({
    order,
    steps: [],
    event: { workOrderId: id, fromStatus: null, toStatus: "Open", actorRole: "FacilityManager", at },
  });
  expect(created.order.number).toBe(31);

  const started = transitionWorkOrder(order, "InProgress", { now: "2026-12-02T10:00:00+08:00", actorRole: "MaintenanceLead" });
  await repos.workOrders.transition(started);
  const resolved = transitionWorkOrder(started.order, "Resolved", { now: "2026-12-02T16:00:00+08:00", actorRole: "MaintenanceLead" });
  const resolution: WorkOrderResolution = {
    ...estimateSavings({ workOrderId: id, unit: "kWh", perDay: 1840 }),
    summary: "Replaced filters and reset the VSD.",
    resolvedOn: "2026-12-02",
    rootCause: "clogged-filters",
    verified: true,
  };
  await repos.workOrders.resolve(resolved, resolution);
  return repos;
}

describe("getSavingsReport on the seed with WO-031 resolved", () => {
  it("totals RM 39,455, 79,200 kWh, 660 m³ and 58.5 tCO₂e over 4 actions", async () => {
    const { totals } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(totals.savedRM).toBeCloseTo(39_454.8, 6);
    expect(totals.avoidedKWh).toBeCloseTo(79_200, 6);
    expect(totals.avoidedM3).toBeCloseTo(660, 6);
    expect(totals.avoidedTCO2e.toFixed(1)).toBe("58.5");
    expect(totals.resolvedCount).toBe(4);
    expect(totals.waterActions).toBe(1);
  });

  it("converts the electricity to ≈ 285 GJ", async () => {
    const { totals } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(Math.round(totals.avoidedGJ)).toBe(285);
  });

  it("lists the resolved actions newest first, and the totals equal the sum of the rows", async () => {
    const report = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(report.actions.map((a) => [a.label, a.complexShortName, a.resolvedOn])).toEqual([
      ["WO-031", "BSI Johor", "2026-12-02"],
      ["WO-027", "BSI Johor", "2026-11-12"],
      ["WO-025", "BKH", "2026-11-04"],
      ["WO-022", "KSAB", "2026-10-28"],
    ]);
    const wo031 = report.actions[0];
    expect(wo031.savedRM).toBeCloseTo(25_060.8, 6);
    expect(wo031.avoidedKWh).toBeCloseTo(55_200, 6);
    expect(wo031.avoidedTCO2e.toFixed(1)).toBe("40.8");

    const sum = (pick: (a: (typeof report.actions)[number]) => number) =>
      report.actions.reduce((total, a) => total + pick(a), 0);
    expect(report.totals.savedRM).toBeCloseTo(sum((a) => a.savedRM), 9);
    expect(report.totals.avoidedKWh).toBeCloseTo(sum((a) => a.avoidedKWh), 9);
    expect(report.totals.avoidedM3).toBeCloseTo(sum((a) => a.avoidedM3), 9);
    expect(report.totals.avoidedKgCO2e).toBeCloseTo(sum((a) => a.avoidedKgCO2e), 9);
  });

  it("shows +RM 25,061 from WO-031 on the report's last day", async () => {
    const { resolvedOnLastDay } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(resolvedOnLastDay.savedRM).toBeCloseTo(25_060.8, 6);
    expect(resolvedOnLastDay.labels).toEqual(["WO-031"]);
  });

  it("has savings by complex: BSI RM 28,602 (2), BKH RM 7,355 (1), KSAB RM 3,498 (1)", async () => {
    const { byComplex } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(byComplex.map((c) => [c.shortName, Math.round(c.savedRM), c.actions])).toEqual([
      ["BSI Johor", 28_602, 2],
      ["BKH", 7_355, 1],
      ["KSAB", 3_498, 1],
    ]);
  });

  it("has an RM 0.48M/yr run-rate, 12.0% of the RM 4.0M lower target", async () => {
    const { runRate, target } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(runRate.rmPerYear).toBeCloseTo((39_454.8 / 30) * 365, 6);
    expect((runRate.rmPerYear / 1e6).toFixed(2)).toBe("0.48");
    expect((target.shareOfLowerTarget * 100).toFixed(1)).toBe("12.0");
    expect(target.lowerTargetRM).toBe(4_000_000);
    expect(target.upperTargetRM).toBe(5_300_000);
  });

  it("covers 3 of 19 complexes and 82.6% of spend", async () => {
    const { coverage } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(coverage).toMatchObject({ pilotComplexCount: 3, portfolioComplexCount: 19 });
    expect((coverage.shareOfSpend * 100).toFixed(1)).toBe("82.6");
  });

  it("lists every assumption, including the GJ conversion and the baseline", async () => {
    const { assumptions } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(assumptions.some((a) => a.startsWith("Electricity tariff: RM 0.454/kWh"))).toBe(true);
    expect(assumptions.some((a) => a.startsWith("Water tariff: RM 5.30/m³"))).toBe(true);
    expect(assumptions.some((a) => a.startsWith("Grid emission factor: 0.739 kgCO₂e/kWh"))).toBe(true);
    expect(assumptions.some((a) => a.startsWith("Duration avoided: 30 days"))).toBe(true);
    expect(assumptions.some((a) => a.startsWith("Annualising: daily excess avoided × 365"))).toBe(true);
    expect(assumptions).toContain("Baseline: Hour-of-week median, trailing 4 weeks, per meter");
    expect(assumptions.some((a) => a.startsWith("Energy: 1 kWh = 0.0036 GJ"))).toBe(true);
  });

  it("has the EECA 2024 / ISO 50001, RMK-13 and WST 2040 notes, with figures from the data", async () => {
    const { policyNotes, disclaimer } = await getSavingsReport(undefined, deps(await withWo031Resolved()));
    expect(policyNotes.map((n) => n.title)).toEqual(["EECA 2024 · ISO 50001", "RMK-13", "WST 2040"]);
    expect(policyNotes[0].text).toContain("21,600 GJ/yr");
    expect(policyNotes[1].text).toContain("58.5 tCO₂e avoided in this period");
    expect(policyNotes[2].text).toContain("(WO-022, WO-030)");
    expect(disclaimer).toBe("MVP estimates on synthetic data");
  });
});

describe("getSavingsReport date range", () => {
  it("defaults to 1 Oct 2026 to the demo clock's date", async () => {
    const report = await getSavingsReport(undefined, deps());
    expect(report.range).toEqual({ from: "2026-10-01", to: "2026-12-02" });
  });

  it("on the seed alone has 3 actions and RM 14,394", async () => {
    const { totals } = await getSavingsReport(undefined, deps());
    expect(totals.resolvedCount).toBe(3);
    expect(totals.savedRM).toBeCloseTo(14_394, 6);
  });

  it("changes the totals and the resolved list when the range changes", async () => {
    const repos = await withWo031Resolved();
    const november = await getSavingsReport({ from: "2026-11-01", to: "2026-11-30" }, deps(repos));
    expect(november.actions.map((a) => a.label)).toEqual(["WO-027", "WO-025"]);
    expect(november.totals.savedRM).toBeCloseTo(7_354.8 + 3_541.2, 6);
    expect(november.totals.avoidedKWh).toBeCloseTo(24_000, 6);
    expect(november.totals.avoidedM3).toBe(0);
    expect(november.resolvedOnLastDay).toEqual({ savedRM: 0, labels: [] });
    expect(november.policyNotes[1].text).toContain("17.7 tCO₂e");

    const october = await getSavingsReport({ from: "2026-10-01", to: "2026-10-31" }, deps(repos));
    expect(october.actions.map((a) => a.label)).toEqual(["WO-022"]);
    expect(october.totals.savedRM).toBeCloseTo(3_498, 6);
    expect(october.runRate.rmPerYear).toBeCloseTo((3_498 / 30) * 365, 6);
  });

  it("includes both ends of the range", async () => {
    const day = await getSavingsReport({ from: "2026-10-28", to: "2026-10-28" }, deps());
    expect(day.actions.map((a) => a.label)).toEqual(["WO-022"]);
  });

  it("gives zeros for a range with nothing resolved", async () => {
    const report = await getSavingsReport({ from: "2026-12-01", to: "2026-12-01" }, deps());
    expect(report.actions).toEqual([]);
    expect(report.totals).toMatchObject({ resolvedCount: 0, savedRM: 0, avoidedKWh: 0, avoidedM3: 0, avoidedTCO2e: 0 });
    expect(report.byComplex).toEqual([]);
    expect(report.runRate.rmPerYear).toBe(0);
  });

  it("rejects a range that ends before it starts, and malformed dates", async () => {
    await expect(getSavingsReport({ from: "2026-11-30", to: "2026-11-01" }, deps())).rejects.toThrow(RangeError);
    await expect(getSavingsReport({ from: "1 Oct" }, deps())).rejects.toThrow();
    expect(() => resolveReportRange({ to: "2026-13-01" }, new Date(DEMO_NOW))).toThrow();
  });
});

describe("buildSavingsReport", () => {
  it("uses the savings stored at resolve time, even after a factor is corrected", async () => {
    const repos = seededRepositories();
    const [resolutions, workOrders, complexes, meters, portfolio] = await Promise.all([
      repos.workOrders.listResolutions(),
      repos.workOrders.list(),
      repos.complexes.listComplexes(),
      repos.complexes.listMeters(),
      repos.complexes.getPortfolio(),
    ]);
    const input = {
      range: { from: "2026-10-01", to: "2026-12-02" },
      resolutions,
      workOrders,
      complexes,
      meters,
      portfolio,
      baselineDescription: "test",
    };
    const before = buildSavingsReport(input);
    const after = buildSavingsReport({
      ...input,
      factors: {
        ...(await import("@/domain/factors")).DEMO_FACTORS,
        electricityTariff: { value: 0.6, unit: "RM/kWh", source: "corrected", demo: false },
      },
    });
    expect(after.totals).toEqual(before.totals);
    expect(after.assumptions.some((a) => a.startsWith("Electricity tariff: RM 0.60/kWh"))).toBe(true);
  });
});
