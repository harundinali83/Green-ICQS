import { getRepositories, type Repositories } from "@/data";
import { anomalyTitle } from "@/domain/anomalyTitle";
import { DEFAULT_WINDOW_WEEKS } from "@/domain/baseline";
import { assignAnomalyLabels, formatWorkOrderLabel, type AnomalyLabels } from "@/domain/displayIds";
import type { MeterSystem, MeterUnit, RuleId, Severity, UtilityType, WorkOrderStatus } from "@/domain/enums";
import { DEMO_FACTORS } from "@/domain/factors";
import {
  anomalyImpact,
  bySeverityThenNewest,
  costliestUnassigned,
  countBySeverity,
  hourlySeries,
  isAnomalyOpen,
  linkedWorkOrder,
  onsetWindow,
  SEVERITY_ORDER,
  sumVsExpected,
  type AnomalyImpact,
  type SeriesPoint,
  type SeverityCounts,
  type VsExpected,
} from "@/domain/monitoring";
import { DEFAULT_RULES_CONFIG, severityReason } from "@/domain/rules";
import { kgToTonnes } from "@/domain/savings";
import { lastNDays, toLocalIso, toMs, type TimeWindow } from "@/domain/time";
import type { Anomaly, Baseline, Complex, ComplexId, Meter, WorkOrder } from "@/domain/types";
import { now as clockNow } from "../clock";
import type { ComplexAnalysis, Finding } from "./analysis";
import { cachedComplexAnalysis } from "./cache";
import { seededAnomalyLabels } from "./labels";

// Monitoring services (ticket GI-13): the data for the portfolio overview,
// complex detail and anomaly detail screens. Each combines the cached
// per-complex analysis (readings, baselines, rules) with work orders read
// fresh from the store, and passes the demo clock's `now` to the domain.
//
// An unknown complex, meter or anomaly gives null; the page shows not-found.

// ------------------------------------------------------------------ wiring

export interface MonitoringDeps {
  repos: Pick<Repositories, "complexes" | "readings" | "workOrders">;
  analyse: (complexId: ComplexId, now: string, periodDays: number) => Promise<ComplexAnalysis | null>;
  now: () => Date;
  labels: AnomalyLabels;
}

/** The app's wiring: Postgres repositories, the cached analysis and the demo clock. */
export function defaultMonitoringDeps(): MonitoringDeps {
  return {
    repos: getRepositories(),
    analyse: cachedComplexAnalysis,
    now: () => clockNow(),
    labels: seededAnomalyLabels(),
  };
}

/** The overview's comparison period: the last `days` local days, today included. */
export interface Period {
  days: number;
}

export const DEFAULT_PERIOD: Period = { days: 7 };
/** Days of hourly data on the complex chart. */
export const COMPLEX_CHART_DAYS = 14;
/** Days of totals on the complex detail screen. */
export const COMPLEX_TOTAL_DAYS = 7;
/** "Resolved in the last 30 days" on the complex detail screen. */
export const RESOLVED_RECENT_DAYS = 30;
/** Anomalies listed under "Latest anomalies" on the overview. */
export const LATEST_ANOMALIES = 5;

const BASELINE_DESCRIPTION = `Hour-of-week median, trailing ${DEFAULT_WINDOW_WEEKS} weeks`;

// ------------------------------------------------------------- shared shapes

export interface WorkOrderLink {
  id: string;
  number: number;
  /** "WO-030" */
  label: string;
  status: WorkOrderStatus;
}

export interface AnomalySummary {
  id: string;
  /** "A-101" */
  label: string;
  /** "AHU-3 drawing 38% above baseline" (`anomalyTitle`). */
  title: string;
  complexId: ComplexId;
  complexShortName: string;
  meterId: string;
  meterName: string;
  meterSystem: MeterSystem;
  utility: UtilityType;
  unit: MeterUnit;
  ruleId: RuleId;
  severity: Severity;
  start: string;
  end: string | null;
  ongoing: boolean;
  /** Average observed and expected rate, per hour. */
  observed: number;
  expected: number;
  /** +38 for "38% above baseline". */
  deviationPercent: number | null;
  /** 3.8 for "3.8× expected". */
  ratio: number | null;
  rmPerDay: number;
  /** False once a work order for it is resolved. */
  open: boolean;
  workOrder: WorkOrderLink | null;
}

interface Labelled {
  finding: Finding;
  label: string;
  meter: Meter;
  complex: Complex;
}

interface Snapshot {
  now: Date;
  analyses: ComplexAnalysis[];
  anomalies: Labelled[];
  orders: WorkOrder[];
}

/** A complex without its meters. */
function complexOnly(c: Complex): Complex {
  const { id, name, shortName, state, floorAreaM2, annualUtilitySpendRM } = c;
  return { id, name, shortName, state, floorAreaM2, annualUtilitySpendRM };
}

/** Every complex's analysis, the anomalies labelled across all of them, and every work order. */
async function snapshot(deps: MonitoringDeps, periodDays: number): Promise<Snapshot> {
  const now = deps.now();
  const nowIso = toLocalIso(now);
  const [complexes, orders] = await Promise.all([deps.repos.complexes.listComplexes(), deps.repos.workOrders.list()]);
  const analyses = (await Promise.all(complexes.map((c) => deps.analyse(c.id, nowIso, periodDays)))).filter(
    (a): a is ComplexAnalysis => a !== null,
  );

  // Labels are global (A-106 is one anomaly, whichever complex it is at), so
  // they are given across every complex, never per complex.
  const findings = analyses.flatMap((a) => a.findings.map((finding) => ({ finding, analysis: a })));
  const labelled = assignAnomalyLabels(
    findings.map((f) => f.finding.anomaly),
    deps.labels,
  );
  const labelOf = new Map(labelled.map((a) => [a.id, a.label]));

  // Both lookups always succeed (the rules only run on the complex's meters,
  // and every anomaly gets a label); a miss is a bug, so it fails here, loudly.
  const anomalies = findings.map(({ finding, analysis }) => {
    const { id, meterId } = finding.anomaly;
    const meter = analysis.complex.meters.find((m) => m.id === meterId);
    if (!meter) throw new Error(`Anomaly ${id} is on meter ${meterId}, which is not at ${analysis.complex.id}.`);
    const label = labelOf.get(id);
    if (!label) throw new Error(`Anomaly ${id} was given no label.`);
    return { finding, label, meter, complex: complexOnly(analysis.complex) };
  });
  return { now, analyses, anomalies, orders };
}

function workOrderLink(order: WorkOrder | null): WorkOrderLink | null {
  return order
    ? { id: order.id, number: order.number, label: formatWorkOrderLabel(order.number), status: order.status }
    : null;
}

function impactOf({ finding, meter }: Labelled, now: Date): AnomalyImpact {
  return anomalyImpact(finding.anomaly, meter.unit, finding.activeHoursPerDay, now, DEMO_FACTORS);
}

function summarise(item: Labelled, orders: readonly WorkOrder[], now: Date): AnomalySummary {
  const { anomaly } = item.finding;
  const impact = impactOf(item, now);
  return {
    id: anomaly.id,
    label: item.label,
    title: anomalyTitle({
      ruleId: anomaly.ruleId,
      meterName: item.meter.name,
      deviationPercent: impact.deviationPercent,
      ratio: impact.ratio,
    }),
    complexId: item.complex.id,
    complexShortName: item.complex.shortName,
    meterId: item.meter.id,
    meterName: item.meter.name,
    meterSystem: item.meter.system,
    utility: item.meter.utility,
    unit: item.meter.unit,
    ruleId: anomaly.ruleId,
    severity: anomaly.severity,
    start: anomaly.start,
    end: anomaly.end,
    ongoing: anomaly.end === null,
    observed: anomaly.observed,
    expected: anomaly.expected,
    deviationPercent: impact.deviationPercent,
    ratio: impact.ratio,
    rmPerDay: impact.rmPerDay,
    open: isAnomalyOpen(anomaly.id, orders),
    workOrder: workOrderLink(linkedWorkOrder(anomaly.id, orders)),
  };
}

function window(w: TimeWindow): { from: string; to: string } {
  return { from: toLocalIso(w.from), to: toLocalIso(w.to) };
}

/** Totals of one utility's meters, summed. */
function utilityTotals(analysis: ComplexAnalysis, utility: UtilityType, pick: "today" | "period"): VsExpected {
  return sumVsExpected(
    analysis.complex.meters
      .filter((m) => m.utility === utility && analysis.meterTotals[m.id])
      .map((m) => analysis.meterTotals[m.id][pick]),
  );
}

// ------------------------------------------------------- portfolio overview

export interface ComplexOverview {
  id: ComplexId;
  name: string;
  shortName: string;
  state: string;
  annualSpendRM: number;
  /** Share of the RM 26.87M across all 19 complexes, 0–1. */
  shareOfPortfolio: number;
  electricity: VsExpected;
  water: VsExpected;
  openAnomalies: SeverityCounts & { total: number };
}

export interface PortfolioOverview {
  now: string;
  period: { days: number; from: string; to: string };
  spend: {
    /** All 19 complexes: RM 26.87M. */
    portfolioAnnualRM: number;
    portfolioComplexCount: number;
    /** The pilot site: RM 15.20M. */
    pilotAnnualRM: number;
    pilotComplexCount: number;
    /** "Other 18 complexes". */
    otherAnnualRM: number;
    otherComplexCount: number;
    otherShareOfPortfolio: number;
  };
  openAnomalies: SeverityCounts & { total: number };
  activeWorkOrders: { total: number; open: number; inProgress: number };
  savings: { savedRM: number; avoidedTCO2e: number; resolvedCount: number };
  complexes: ComplexOverview[];
  /**
   * What the ongoing open anomalies cost together, how many there are, and the
   * one to act on first, chosen from all of them (GI-35).
   */
  excess: { rmPerDay: number; ongoingCount: number; actFirst: AnomalySummary | null };
  /** Open anomalies, most severe first, then newest. */
  latestAnomalies: AnomalySummary[];
}

export async function getPortfolioOverview(
  period: Period = DEFAULT_PERIOD,
  deps: MonitoringDeps = defaultMonitoringDeps(),
): Promise<PortfolioOverview> {
  if (!Number.isInteger(period.days) || period.days < 1) {
    throw new RangeError(`period.days must be a positive integer, got ${period.days}`);
  }
  const [snap, portfolio, resolutions] = await Promise.all([
    snapshot(deps, period.days),
    deps.repos.complexes.getPortfolio(),
    deps.repos.workOrders.listResolutions(),
  ]);
  const { now, analyses, anomalies, orders } = snap;

  const summaries = anomalies.map((a) => summarise(a, orders, now));
  const open = summaries.filter((a) => a.open);
  const ongoing = open.filter((a) => a.ongoing);

  const complexes = analyses.map((analysis): ComplexOverview => {
    const c = analysis.complex;
    const own = open.filter((a) => a.complexId === c.id);
    return {
      id: c.id,
      name: c.name,
      shortName: c.shortName,
      state: c.state,
      annualSpendRM: c.annualUtilitySpendRM,
      shareOfPortfolio: c.annualUtilitySpendRM / portfolio.annualSpendRM,
      electricity: utilityTotals(analysis, "electricity", "period"),
      water: utilityTotals(analysis, "water", "period"),
      openAnomalies: { ...countBySeverity(own), total: own.length },
    };
  });

  const pilotAnnualRM = complexes.reduce((sum, c) => sum + c.annualSpendRM, 0);
  const active = orders.filter((o) => o.status !== "Resolved");

  return {
    now: toLocalIso(now),
    period: { days: period.days, ...window(lastNDays(now, period.days)) },
    spend: {
      portfolioAnnualRM: portfolio.annualSpendRM,
      portfolioComplexCount: portfolio.complexCount,
      pilotAnnualRM,
      pilotComplexCount: complexes.length,
      otherAnnualRM: portfolio.annualSpendRM - pilotAnnualRM,
      otherComplexCount: portfolio.complexCount - complexes.length,
      otherShareOfPortfolio: (portfolio.annualSpendRM - pilotAnnualRM) / portfolio.annualSpendRM,
    },
    openAnomalies: { ...countBySeverity(open), total: open.length },
    activeWorkOrders: {
      total: active.length,
      open: active.filter((o) => o.status === "Open").length,
      inProgress: active.filter((o) => o.status === "InProgress").length,
    },
    savings: {
      savedRM: resolutions.reduce((sum, r) => sum + r.savedRM, 0),
      avoidedTCO2e: kgToTonnes(resolutions.reduce((sum, r) => sum + r.avoidedKgCO2e, 0)),
      resolvedCount: resolutions.length,
    },
    complexes,
    excess: {
      rmPerDay: ongoing.reduce((sum, a) => sum + a.rmPerDay, 0),
      ongoingCount: ongoing.length,
      actFirst: costliestUnassigned(ongoing),
    },
    latestAnomalies: [...open].sort(bySeverityThenNewest).slice(0, LATEST_ANOMALIES),
  };
}

// ----------------------------------------------------------- complex detail

export interface MeterOption {
  id: string;
  name: string;
  location: string;
  system: MeterSystem;
  unit: MeterUnit;
  /** Open anomalies on this meter. */
  alertCount: number;
}

export interface ComplexOption {
  id: ComplexId;
  /** "BSI Johor" */
  shortName: string;
}

export interface AnomalyBand {
  id: string;
  label: string;
  severity: Severity;
  start: string;
  /** null while ongoing: the band runs to the end of the chart. */
  end: string | null;
}

export interface ComplexDetail {
  now: string;
  complex: Complex & { shareOfPortfolio: number };
  /** Every complex in the data, by annual utility spend as on the overview, for the complex switcher. */
  complexes: ComplexOption[];
  utility: UtilityType;
  meters: MeterOption[];
  /** The meter on the chart; null when the complex has no meter for this utility. */
  meter: MeterOption | null;
  chart: {
    from: string;
    to: string;
    points: SeriesPoint[];
    anomalyBands: AnomalyBand[];
  };
  today: VsExpected;
  lastDays: VsExpected & { days: number };
  /** What the meter's open, ongoing anomalies cost per day. */
  excessRMPerDay: number;
  /** Every anomaly at the complex, open first, most severe first, newest first. */
  anomalies: AnomalySummary[];
  counts: { open: number; resolvedRecently: number; resolvedRecentlyDays: number };
}

/**
 * The complex detail screen for one utility. Without `meterId`, the chart
 * shows the meter with the most severe open anomaly, else the first meter.
 * Returns null for an unknown complex, or a `meterId` that is not one of the
 * complex's meters for that utility.
 */
export async function getComplexDetail(
  id: ComplexId,
  utility: UtilityType = "electricity",
  meterId?: string,
  deps: MonitoringDeps = defaultMonitoringDeps(),
): Promise<ComplexDetail | null> {
  const [snap, portfolio] = await Promise.all([
    snapshot(deps, COMPLEX_TOTAL_DAYS),
    deps.repos.complexes.getPortfolio(),
  ]);
  const { now, anomalies, orders } = snap;
  const analysis = snap.analyses.find((a) => a.complex.id === id);
  if (!analysis) return null;
  const allMeters = analysis.complex.meters;
  const complex = complexOnly(analysis.complex);

  const summaries = anomalies
    .filter((a) => a.complex.id === id)
    .map((a) => summarise(a, orders, now))
    .sort((a, b) => Number(b.open) - Number(a.open) || bySeverityThenNewest(a, b));
  const open = summaries.filter((a) => a.open);

  const meters: MeterOption[] = allMeters
    .filter((m) => m.utility === utility)
    .map((m) => ({
      id: m.id,
      name: m.name,
      location: m.location,
      system: m.system,
      unit: m.unit,
      alertCount: open.filter((a) => a.meterId === m.id).length,
    }));

  let meter: MeterOption | null;
  if (meterId !== undefined) {
    meter = meters.find((m) => m.id === meterId) ?? null;
    if (!meter) return null;
  } else {
    const worst = SEVERITY_ORDER.map((s) => open.find((a) => a.severity === s && a.utility === utility)).find(Boolean);
    meter = meters.find((m) => m.id === worst?.meterId) ?? meters[0] ?? null;
  }

  const chartWindow = lastNDays(now, COMPLEX_CHART_DAYS);
  const baseline = meter ? analysis.baselines.find((b) => b.meterId === meter.id) : undefined;
  const points =
    meter && baseline
      ? hourlySeries(await deps.repos.readings.forMeter(meter.id, chartWindow), baseline, chartWindow)
      : [];
  const onMeter = summaries.filter((a) => a.meterId === meter?.id);
  const anomalyBands = onMeter
    .filter((a) => toMs(a.start) < chartWindow.to.getTime() && (a.end === null || toMs(a.end) > chartWindow.from.getTime()))
    .map((a) => ({ id: a.id, label: a.label, severity: a.severity, start: a.start, end: a.end }));

  const empty: VsExpected = { actual: 0, expected: 0, deviationPercent: null };
  const totals = meter ? analysis.meterTotals[meter.id] : undefined;

  const recentFrom = lastNDays(now, RESOLVED_RECENT_DAYS).from.getTime();
  const resolvedRecently = orders.filter(
    (o) =>
      o.complexId === id &&
      o.status === "Resolved" &&
      o.resolvedAt !== null &&
      toMs(o.resolvedAt) >= recentFrom &&
      toMs(o.resolvedAt) <= now.getTime(),
  ).length;

  return {
    now: toLocalIso(now),
    complex: { ...complex, shareOfPortfolio: complex.annualUtilitySpendRM / portfolio.annualSpendRM },
    complexes: [...snap.analyses]
      .sort((a, b) => b.complex.annualUtilitySpendRM - a.complex.annualUtilitySpendRM)
      .map((a) => ({ id: a.complex.id, shortName: a.complex.shortName })),
    utility,
    meters,
    meter,
    chart: { ...window(chartWindow), points, anomalyBands },
    today: totals?.today ?? empty,
    lastDays: { ...(totals?.period ?? empty), days: COMPLEX_TOTAL_DAYS },
    excessRMPerDay: onMeter.filter((a) => a.open && a.ongoing).reduce((sum, a) => sum + a.rmPerDay, 0),
    anomalies: summaries,
    counts: { open: open.length, resolvedRecently, resolvedRecentlyDays: RESOLVED_RECENT_DAYS },
  };
}

// ----------------------------------------------------------- anomaly lookup

/** One live anomaly with what the work-order service (GI-14) builds on. */
export interface FoundAnomaly {
  now: Date;
  /** The anomaly with its display label, as `buildWorkOrder` takes it. */
  anomaly: Anomaly;
  activeHoursPerDay: number;
  playbook: string[];
  complex: Complex;
  meter: Meter;
  /** The meter's baseline from the rules' window; null when it has none. */
  baseline: Baseline | null;
  /** What its excess costs per day, unrounded. */
  impact: AnomalyImpact;
}

/**
 * A live anomaly by id or display label ("A-101"), or null when the rules do
 * not find one. Resolved orders of anomalies outside the readings (A-088,
 * A-093, A-097) give null.
 */
export async function findAnomaly(
  idOrLabel: string,
  deps: MonitoringDeps = defaultMonitoringDeps(),
): Promise<FoundAnomaly | null> {
  const { now, anomalies, analyses } = await snapshot(deps, COMPLEX_TOTAL_DAYS);
  const item = anomalies.find((a) => a.finding.anomaly.id === idOrLabel || a.label === idOrLabel);
  if (!item) return null;
  const baseline =
    analyses.find((a) => a.complex.id === item.complex.id)?.baselines.find((b) => b.meterId === item.meter.id) ?? null;
  return {
    now,
    anomaly: { ...item.finding.anomaly, label: item.label },
    activeHoursPerDay: item.finding.activeHoursPerDay,
    playbook: item.finding.playbook,
    complex: item.complex,
    meter: item.meter,
    baseline,
    impact: impactOf(item, now),
  };
}

// ----------------------------------------------------------- anomaly detail

export interface AnomalyDetail {
  now: string;
  anomaly: AnomalySummary;
  complex: Complex;
  meter: Meter;
  /** Observed vs expected from the day before the onset to the day after. */
  chart: { from: string; to: string; points: SeriesPoint[] };
  onset: string;
  impact: AnomalyImpact;
  why: {
    ruleId: RuleId;
    condition: string;
    baseline: string;
    severityReason: string;
  };
  likelyCause: string;
  playbook: string[];
  workOrder: WorkOrderLink | null;
}

/**
 * The anomaly detail screen, by anomaly id or display label ("A-101").
 * Returns null when no anomaly has that id or label.
 */
export async function getAnomalyDetail(
  idOrLabel: string,
  deps: MonitoringDeps = defaultMonitoringDeps(),
): Promise<AnomalyDetail | null> {
  const { now, anomalies, orders, analyses } = await snapshot(deps, COMPLEX_TOTAL_DAYS);
  const item = anomalies.find((a) => a.finding.anomaly.id === idOrLabel || a.label === idOrLabel);
  if (!item) return null;

  const { anomaly } = item.finding;
  const summary = summarise(item, orders, now);
  const baseline = analyses
    .find((a) => a.complex.id === item.complex.id)
    ?.baselines.find((b) => b.meterId === item.meter.id);
  const chartWindow = onsetWindow(anomaly.start, now);
  const points = baseline
    ? hourlySeries(await deps.repos.readings.forMeter(item.meter.id, chartWindow), baseline, chartWindow)
    : [];

  return {
    now: toLocalIso(now),
    anomaly: summary,
    complex: item.complex,
    meter: item.meter,
    chart: { ...window(chartWindow), points },
    onset: anomaly.start,
    impact: impactOf(item, now),
    why: {
      ruleId: anomaly.ruleId,
      condition: item.finding.condition,
      baseline: BASELINE_DESCRIPTION,
      severityReason: severityReason(anomaly.severity, DEFAULT_RULES_CONFIG),
    },
    likelyCause: anomaly.likelyCause,
    playbook: item.finding.playbook,
    workOrder: summary.workOrder,
  };
}
