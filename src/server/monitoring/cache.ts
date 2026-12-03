import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { getRepositories } from "@/data";
import type { ComplexId } from "@/domain/types";
import { analyseComplex, type ComplexAnalysis } from "./analysis";

// Caching for the monitoring services (GI-13), with Cache Components
// (`cacheComponents: true` in next.config.ts). Only the readings-derived
// analysis of a complex is cached; work orders are read fresh on every
// request, so a new or resolved order shows at once.
//
// An entry is keyed by complex, `now` and period. With DEMO_NOW fixed that is
// one entry per complex, kept until the next Reset demo calls
// `invalidateMonitoringCache()`.
//
// Known limit: with DEMO_NOW=real, `now` changes every second, so each request
// makes new entries that are never reused. Fine for the pinned demo; round
// `now` for the key before relying on real time (to decide with the screens).

/** Every monitoring cache entry carries this tag. */
export const MONITORING_TAG = "monitoring";

/** The tag of one complex's entries. */
export function complexTag(complexId: ComplexId): string {
  return `monitoring:${complexId}`;
}

export async function cachedComplexAnalysis(
  complexId: ComplexId,
  now: string,
  periodDays: number,
): Promise<ComplexAnalysis | null> {
  "use cache";
  cacheLife("max");
  cacheTag(MONITORING_TAG, complexTag(complexId));
  return analyseComplex(getRepositories(), complexId, now, periodDays);
}

/**
 * Drops every cached analysis, so the next request recomputes it. Reset demo
 * (GI-17) calls this from its Server Action.
 */
export function invalidateMonitoringCache(): void {
  revalidateTag(MONITORING_TAG, { expire: 0 });
}
