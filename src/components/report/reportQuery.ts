import type { ReportRange } from "@/domain/report";

// The report screen's period lives in the URL (GI-26), as the work-orders
// filters do, so a period can be shared and survives a reload:
//
//   /report               since the pilot began (the default)
//   /report?period=30d    the last 30 days, today included
//   /report?period=7d     the last 7 days, today included
//
// Anything unknown falls back to the default; a repeated parameter uses the
// first value. "Today" is the demo clock's local date, which the page passes
// in, so this file stays pure.

export const REPORT_PATH = "/report";

export const REPORT_PERIODS = ["pilot", "30d", "7d"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const DEFAULT_REPORT_PERIOD: ReportPeriod = "pilot";

export const PERIOD_LABELS = {
  pilot: "Since pilot start",
  "30d": "Last 30 days",
  "7d": "Last 7 days",
} as const satisfies Record<ReportPeriod, string>;

/** Days in each rolling period, today included. */
const PERIOD_DAYS = { "30d": 30, "7d": 7 } as const;

type RawQuery = Record<string, string | string[] | undefined>;

function isPeriod(value: string | undefined): value is ReportPeriod {
  return (REPORT_PERIODS as readonly string[]).includes(value ?? "");
}

/** The period a page's `searchParams` ask for; anything unknown gives the default. */
export function parseReportQuery(query: RawQuery): ReportPeriod {
  const raw = query.period;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return isPeriod(value) ? value : DEFAULT_REPORT_PERIOD;
}

/** The URL of a period; the default is left out. */
export function reportHref(period: ReportPeriod = DEFAULT_REPORT_PERIOD): string {
  return period === DEFAULT_REPORT_PERIOD ? REPORT_PATH : `${REPORT_PATH}?period=${period}`;
}

/** "2026-12-02", −6 → "2026-11-26". Calendar arithmetic on a bare local date. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The dates a period covers, both ends included, ending today. A rolling
 * period never starts before the pilot did, so it never asks for days with
 * no data. A clock set before the pilot began gives just today, never a
 * range that ends before it starts.
 */
export function periodRange(period: ReportPeriod, today: string, pilotStart: string): ReportRange {
  const start = pilotStart > today ? today : pilotStart;
  if (period === "pilot") return { from: start, to: today };
  const from = addDays(today, -(PERIOD_DAYS[period] - 1));
  return { from: from < start ? start : from, to: today };
}
