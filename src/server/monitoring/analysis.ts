import type { Repositories } from "@/data";
import { computeBaseline, DEFAULT_WINDOW_WEEKS } from "@/domain/baseline";
import { rulesBaselineNow, totalVsExpected, type VsExpected } from "@/domain/monitoring";
import { runRules } from "@/domain/rules";
import { lastNDays, today, toLocalIso, toMs } from "@/domain/time";
import type { Baseline, ComplexId, ComplexWithMeters, DetectedAnomaly, Reading } from "@/domain/types";

// Everything the monitoring screens derive from one complex's readings:
// baselines, the anomalies the rules find, and each meter's totals against
// its baseline (GI-13). Readings never change in the app, so this is the part
// worth caching (see cache.ts); work orders, which do change, are read fresh
// by the services and are not part of it.
//
// The result is plain data (no class instances or functions), so it can be
// stored by `use cache`.

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** One anomaly a rule found, with what the screens need to explain it. */
export interface Finding {
  anomaly: DetectedAnomaly;
  activeHoursPerDay: number;
  condition: string;
  playbook: string[];
}

export interface MeterTotals {
  today: VsExpected;
  /** The last `periodDays` local days, today included. */
  period: VsExpected;
}

export interface ComplexAnalysis {
  complex: ComplexWithMeters;
  /** The instant the analysis was made for (local ISO). */
  now: string;
  periodDays: number;
  /** One per meter that has readings, built on the rules' baseline window. */
  baselines: Baseline[];
  findings: Finding[];
  meterTotals: Record<string, MeterTotals>;
}

/**
 * Analyses one complex at `now`, or returns null when there is no complex with
 * that id. The baseline is the hour-of-week median over the 4 weeks ending
 * `RULES_BASELINE_LAG_DAYS` before `now`; the rules run over every reading
 * from the start of that window up to `now`.
 */
export async function analyseComplex(
  repos: Pick<Repositories, "complexes" | "readings">,
  complexId: ComplexId,
  now: string,
  periodDays: number,
): Promise<ComplexAnalysis | null> {
  const complex = await repos.complexes.getComplex(complexId);
  if (!complex) return null;

  const baselineNow = rulesBaselineNow(now);
  const from = new Date(baselineNow.getTime() - DEFAULT_WINDOW_WEEKS * WEEK_MS);
  const readings = await repos.readings.forMeters(
    complex.meters.map((m) => m.id),
    { from, to: new Date(toMs(now)) },
  );

  const byMeter = new Map<string, Reading[]>();
  for (const r of readings) {
    const list = byMeter.get(r.meterId);
    if (list) list.push(r);
    else byMeter.set(r.meterId, [r]);
  }

  const baselines = complex.meters.flatMap((m) => {
    const own = byMeter.get(m.id);
    return own && own.length > 0 ? [computeBaseline(own, { now: baselineNow })] : [];
  });

  const findings: Finding[] = runRules({ meters: complex.meters, readings, baselines }).map((f) => ({
    anomaly: f.anomaly,
    activeHoursPerDay: f.activeHoursPerDay,
    condition: f.condition,
    playbook: f.playbook,
  }));

  const todayWindow = today(now);
  const periodWindow = lastNDays(now, periodDays);
  const meterTotals: Record<string, MeterTotals> = {};
  for (const baseline of baselines) {
    const own = byMeter.get(baseline.meterId) ?? [];
    meterTotals[baseline.meterId] = {
      today: totalVsExpected(own, [baseline], todayWindow),
      period: totalVsExpected(own, [baseline], periodWindow),
    };
  }

  return { complex, now: toLocalIso(now), periodDays, baselines, findings, meterTotals };
}
