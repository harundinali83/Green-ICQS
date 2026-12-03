import { formatWorkOrderLabel } from "./displayIds";
import type { UtilityType } from "./enums";
import { DEMO_FACTORS, EECA_THRESHOLD_GJ_PER_YEAR, GJ_PER_KWH, type SavingsFactors } from "./factors";
import { allAssumptions, annualisedRunRate, kgToTonnes, targetProgress, type RunRate, type TargetProgress } from "./savings";
import type { Complex, ComplexId, Meter, Portfolio, WorkOrder, WorkOrderResolution } from "./types";

// The savings & policy report (ticket GI-15, ARCHITECTURE.md 6.3 and 7.1).
// Pure: the reporting service reads the stored resolutions and everything
// else, then calls `buildSavingsReport`.
//
// Figures come from the savings stored when each order was resolved, never
// recalculated, so correcting a factor later does not rewrite past results
// (ARCHITECTURE.md 8.3). The run-rate and the assumptions list use the current
// factors.

/** Resolutions whose `resolvedOn` is in [from, to], both "YYYY-MM-DD", Kuala Lumpur dates. */
export interface ReportRange {
  from: string;
  to: string;
}

export interface ResolvedAction {
  workOrderId: string;
  number: number;
  /** "WO-031" */
  label: string;
  title: string;
  complexId: ComplexId;
  complexShortName: string;
  utility: UtilityType;
  resolvedOn: string;
  avoidedKWh: number;
  avoidedM3: number;
  savedRM: number;
  avoidedKgCO2e: number;
  avoidedTCO2e: number;
}

export interface ReportTotals {
  /** Number of resolved actions in the range. */
  resolvedCount: number;
  savedRM: number;
  avoidedKWh: number;
  /** avoidedKWh × GJ_PER_KWH; water adds none. */
  avoidedGJ: number;
  avoidedM3: number;
  avoidedKgCO2e: number;
  avoidedTCO2e: number;
  /** Resolved actions on water meters ("1 leak repair"). */
  waterActions: number;
}

export interface ComplexSavings {
  complexId: ComplexId;
  shortName: string;
  savedRM: number;
  actions: number;
}

export interface PilotCoverage {
  pilotComplexCount: number;
  portfolioComplexCount: number;
  pilotAnnualRM: number;
  portfolioAnnualRM: number;
  /** Pilot spend ÷ portfolio spend, 0–1: 0.826 for "82.6% of spend". */
  shareOfSpend: number;
}

export type PolicyNoteId = "eeca-iso50001" | "rmk13" | "wst2040";

export interface PolicyNote {
  id: PolicyNoteId;
  title: string;
  text: string;
}

export interface SavingsReport {
  range: ReportRange;
  /** Resolved actions, newest first. */
  actions: ResolvedAction[];
  /** The sum of `actions`, so the table's totals row always equals its rows. */
  totals: ReportTotals;
  /** What was resolved on the report's last day ("+RM 28,152 from WO-031 today"). */
  resolvedOnLastDay: { savedRM: number; labels: string[] };
  runRate: RunRate;
  target: TargetProgress;
  coverage: PilotCoverage;
  /** Savings per pilot complex with resolved actions, most saved first. */
  byComplex: ComplexSavings[];
  /** Every assumption behind the figures on the page. */
  assumptions: string[];
  policyNotes: PolicyNote[];
  /** The figures are MVP estimates on synthetic data (ARCHITECTURE.md 6.3). */
  disclaimer: string;
}

export interface SavingsReportInput {
  range: ReportRange;
  /** The resolutions in `range`. */
  resolutions: readonly WorkOrderResolution[];
  /** Every work order; resolved ones give the table its titles and complexes. */
  workOrders: readonly WorkOrder[];
  /** The pilot complexes. */
  complexes: readonly Complex[];
  meters: readonly Meter[];
  portfolio: Portfolio;
  /** How the baseline is worked out, for the assumptions list. */
  baselineDescription: string;
  factors?: SavingsFactors;
}

export const REPORT_DISCLAIMER = "MVP estimates on synthetic data";

/** Throws when `from` is after `to`. Both are "YYYY-MM-DD", so text order is date order. */
export function assertReportRange(range: ReportRange): void {
  if (range.from > range.to) {
    throw new RangeError(`The report range starts (${range.from}) after it ends (${range.to}).`);
  }
}

export function buildSavingsReport(input: SavingsReportInput): SavingsReport {
  const { range, portfolio } = input;
  const factors = input.factors ?? DEMO_FACTORS;
  assertReportRange(range);

  const orders = new Map(input.workOrders.map((o) => [o.id, o]));
  const complexes = new Map(input.complexes.map((c) => [c.id, c]));
  const meters = new Map(input.meters.map((m) => [m.id, m]));

  const actions = input.resolutions
    .filter((r) => r.resolvedOn >= range.from && r.resolvedOn <= range.to)
    .map((r): ResolvedAction => {
      const order = orders.get(r.workOrderId);
      if (!order) throw new Error(`Resolution for unknown work order ${r.workOrderId}.`);
      const complex = complexes.get(order.complexId);
      if (!complex) throw new Error(`Work order ${order.number} is at unknown complex ${order.complexId}.`);
      const meter = meters.get(order.meterId);
      if (!meter) throw new Error(`Work order ${order.number} is on unknown meter ${order.meterId}.`);
      return {
        workOrderId: order.id,
        number: order.number,
        label: formatWorkOrderLabel(order.number),
        title: order.title,
        complexId: complex.id,
        complexShortName: complex.shortName,
        utility: meter.utility,
        resolvedOn: r.resolvedOn,
        avoidedKWh: r.avoidedKWh,
        avoidedM3: r.avoidedM3,
        savedRM: r.savedRM,
        avoidedKgCO2e: r.avoidedKgCO2e,
        avoidedTCO2e: kgToTonnes(r.avoidedKgCO2e),
      };
    })
    .sort((a, b) => (a.resolvedOn === b.resolvedOn ? b.number - a.number : a.resolvedOn < b.resolvedOn ? 1 : -1));

  const totals = sumActions(actions);
  const runRate = annualisedRunRate(actions, factors);
  const target = targetProgress(runRate.rmPerYear);

  const pilotAnnualRM = input.complexes.reduce((sum, c) => sum + c.annualUtilitySpendRM, 0);
  const coverage: PilotCoverage = {
    pilotComplexCount: input.complexes.length,
    portfolioComplexCount: portfolio.complexCount,
    pilotAnnualRM,
    portfolioAnnualRM: portfolio.annualSpendRM,
    shareOfSpend: pilotAnnualRM / portfolio.annualSpendRM,
  };

  const lastDay = actions.filter((a) => a.resolvedOn === range.to);

  return {
    range: { ...range },
    actions,
    totals,
    resolvedOnLastDay: {
      savedRM: lastDay.reduce((sum, a) => sum + a.savedRM, 0),
      labels: lastDay.map((a) => a.label),
    },
    runRate,
    target,
    coverage,
    byComplex: savingsByComplex(actions),
    assumptions: [
      ...allAssumptions(factors),
      `Baseline: ${input.baselineDescription}`,
      `Energy: 1 kWh = ${GJ_PER_KWH} GJ (3.6 MJ); water adds no energy`,
      `Pilot coverage: ${coverage.pilotComplexCount} of ${coverage.portfolioComplexCount} complexes, ` +
        `${(coverage.shareOfSpend * 100).toFixed(1)}% of annual utility spend`,
    ],
    policyNotes: policyNotes(totals, input.workOrders, meters),
    disclaimer: REPORT_DISCLAIMER,
  };
}

// ------------------------------------------------------------------ helpers

function sumActions(actions: readonly ResolvedAction[]): ReportTotals {
  const sum = (pick: (a: ResolvedAction) => number) => actions.reduce((total, a) => total + pick(a), 0);
  const avoidedKWh = sum((a) => a.avoidedKWh);
  const avoidedKgCO2e = sum((a) => a.avoidedKgCO2e);
  return {
    resolvedCount: actions.length,
    savedRM: sum((a) => a.savedRM),
    avoidedKWh,
    avoidedGJ: avoidedKWh * GJ_PER_KWH,
    avoidedM3: sum((a) => a.avoidedM3),
    avoidedKgCO2e,
    avoidedTCO2e: kgToTonnes(avoidedKgCO2e),
    waterActions: actions.filter((a) => a.utility === "water").length,
  };
}

function savingsByComplex(actions: readonly ResolvedAction[]): ComplexSavings[] {
  const byId = new Map<ComplexId, ComplexSavings>();
  for (const a of actions) {
    const entry = byId.get(a.complexId) ?? { complexId: a.complexId, shortName: a.complexShortName, savedRM: 0, actions: 0 };
    entry.savedRM += a.savedRM;
    entry.actions += 1;
    byId.set(a.complexId, entry);
  }
  return [...byId.values()].sort((a, b) => b.savedRM - a.savedRM || a.shortName.localeCompare(b.shortName));
}

/**
 * The policy alignment cards. The figures and work orders in them come from
 * the data: RMK-13 quotes the period's tCO₂e, and WST 2040 lists every work
 * order on a water meter, whatever its status.
 */
function policyNotes(
  totals: ReportTotals,
  workOrders: readonly WorkOrder[],
  meters: ReadonlyMap<string, Meter>,
): PolicyNote[] {
  const waterOrders = workOrders
    .filter((o) => meters.get(o.meterId)?.utility === "water")
    .sort((a, b) => a.number - b.number)
    .map((o) => formatWorkOrderLabel(o.number));
  return [
    {
      id: "eeca-iso50001",
      title: "EECA 2024 · ISO 50001",
      text:
        "Meter-level records, anomalies and closed actions give Registered Energy Managers the evidence trail " +
        `for complexes at or above the ${String(EECA_THRESHOLD_GJ_PER_YEAR).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} GJ/yr threshold.`,
    },
    {
      id: "rmk13",
      title: "RMK-13",
      text:
        "Turns federal-building decarbonisation into measured operational savings: " +
        `${totals.avoidedTCO2e.toFixed(1)} tCO₂e avoided in this period.`,
    },
    {
      id: "wst2040",
      title: "WST 2040",
      text:
        "Water baselines and night-flow leak detection" +
        (waterOrders.length > 0 ? ` (${waterOrders.join(", ")})` : "") +
        " support water-efficiency goals.",
    },
  ];
}
