import { UtilityTypeSchema, type UtilityType } from "@/domain/enums";

// The complex detail screen's view state lives in the URL (GI-20), so a view
// can be shared: /complexes/<id>?utility=water&meter=<meterId>.
//
// - `utility` defaults to electricity and is left out of the URL then.
// - `meter` is left out for the service's default (the meter with the most
//   severe open anomaly). A meter belongs to one utility and one complex, so
//   changing either drops it.
// - Anything unknown in the query falls back to the default; only an unknown
//   complex id is not found.

export const DEFAULT_UTILITY: UtilityType = "electricity";

export interface ComplexView {
  utility: UtilityType;
  /** Absent: the service picks the meter. */
  meter?: string;
}

type RawQuery = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The view a page's `searchParams` ask for, with unknown values dropped. */
export function parseComplexQuery(query: RawQuery): ComplexView {
  const utility = UtilityTypeSchema.safeParse(first(query.utility));
  const meter = first(query.meter)?.trim();
  return {
    utility: utility.success ? utility.data : DEFAULT_UTILITY,
    ...(meter ? { meter } : {}),
  };
}

/** The URL of one complex view. */
export function complexViewHref(complexId: string, view: ComplexView = { utility: DEFAULT_UTILITY }): string {
  const params = new URLSearchParams();
  if (view.utility !== DEFAULT_UTILITY) params.set("utility", view.utility);
  if (view.meter) params.set("meter", view.meter);
  const query = params.toString();
  return `/complexes/${encodeURIComponent(complexId)}${query ? `?${query}` : ""}`;
}

/** The utility toggle: the other utility's meters differ, so the meter is dropped. */
export function utilityHref(complexId: string, utility: UtilityType): string {
  return complexViewHref(complexId, { utility });
}

/** A meter chip: same complex and utility, this meter. */
export function meterHref(complexId: string, utility: UtilityType, meterId: string): string {
  return complexViewHref(complexId, { utility, meter: meterId });
}

/** The complex switcher: keeps the utility; the meter belongs to the old complex. */
export function switchComplexHref(complexId: string, utility: UtilityType): string {
  return complexViewHref(complexId, { utility });
}

/** A work order's page (GI-24), by its display label: /work-orders/WO-030. */
export function workOrderHref(label: string): string {
  return `/work-orders/${encodeURIComponent(label)}`;
}
