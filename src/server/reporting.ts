import { z } from "zod";
import { getRepositories, type Repositories } from "@/data";
import { DEFAULT_WINDOW_WEEKS } from "@/domain/baseline";
import { assertReportRange, buildSavingsReport, type ReportRange, type SavingsReport } from "@/domain/report";
import { localDate } from "@/domain/time";
import { LocalDateSchema } from "@/domain/types";
import { now as clockNow } from "./clock";

// The reporting service (ticket GI-15): the data for the savings & policy
// report screen (/report, GI-26). It reads the savings stored on each
// resolution, never recalculating them, and hands them to the pure
// `buildSavingsReport`.

export interface ReportingDeps {
  repos: Pick<Repositories, "complexes" | "workOrders">;
  now: () => Date;
}

export function defaultReportingDeps(): ReportingDeps {
  return { repos: getRepositories(), now: () => clockNow() };
}

/** The report's default first day: the start of the pilot's data. */
export const DEFAULT_REPORT_FROM = "2026-10-01";

const BASELINE_DESCRIPTION = `Hour-of-week median, trailing ${DEFAULT_WINDOW_WEEKS} weeks, per meter`;

/** The period selector's input: either end may be left out. */
export const ReportRangeInputSchema = z
  .object({
    from: LocalDateSchema.optional(),
    to: LocalDateSchema.optional(),
  })
  .optional();
export type ReportRangeInput = z.input<typeof ReportRangeInputSchema>;

/**
 * The range a request asks for, filled in: from 1 Oct 2026 to today (the demo
 * clock's local date). Throws a `ZodError` on a malformed date and a
 * `RangeError` when `from` is after `to`.
 */
export function resolveReportRange(input: ReportRangeInput, now: Date): ReportRange {
  const parsed = ReportRangeInputSchema.parse(input) ?? {};
  const range = { from: parsed.from ?? DEFAULT_REPORT_FROM, to: parsed.to ?? localDate(now) };
  assertReportRange(range);
  return range;
}

/**
 * The savings & policy report for resolutions whose resolved date falls in
 * the range (both ends included, Kuala Lumpur dates).
 */
export async function getSavingsReport(
  input?: ReportRangeInput,
  deps: ReportingDeps = defaultReportingDeps(),
): Promise<SavingsReport> {
  const range = resolveReportRange(input, deps.now());
  const { complexes, workOrders } = deps.repos;
  const [resolutions, orders, pilot, meters, portfolio] = await Promise.all([
    workOrders.listResolutions(range),
    workOrders.list(),
    complexes.listComplexes(),
    complexes.listMeters(),
    complexes.getPortfolio(),
  ]);
  return buildSavingsReport({
    range,
    resolutions,
    workOrders: orders,
    complexes: pilot,
    meters,
    portfolio,
    baselineDescription: BASELINE_DESCRIPTION,
  });
}
