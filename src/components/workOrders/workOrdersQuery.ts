import { SeveritySchema, type Severity } from "@/domain/enums";
import { ComplexIdSchema, type ComplexId } from "@/domain/types";
import { WORK_ORDER_SEARCH_MAX_LENGTH } from "@/domain/workOrderList";
import type { WorkOrderTab } from "@/server/workOrders";

// The work-orders screen's view lives in the URL (GI-23), so a filtered list
// can be shared and survives a reload:
//
//   /work-orders?tab=active&complex=bsi-johor&severity=high&q=ahu
//
// - Defaults are left out of the URL: tab "all", any complex, any severity,
//   no search.
// - Anything unknown falls back to the default; a repeated parameter uses the
//   first value.
// - The search is trimmed and cut to WORK_ORDER_SEARCH_MAX_LENGTH.

export const WORK_ORDERS_PATH = "/work-orders";

export const WORK_ORDER_TABS = ["all", "active", "resolved"] as const satisfies readonly WorkOrderTab[];

export const TAB_LABELS = {
  all: "All",
  active: "Active",
  resolved: "Resolved",
} as const satisfies Record<WorkOrderTab, string>;

export interface WorkOrdersView {
  tab: WorkOrderTab;
  complex?: ComplexId;
  severity?: Severity;
  /** Trimmed; absent when empty. */
  q?: string;
}

type RawQuery = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function cleanSearch(value: string | undefined): string | undefined {
  const q = value?.slice(0, WORK_ORDER_SEARCH_MAX_LENGTH).trim();
  return q ? q : undefined;
}

function isTab(value: string | undefined): value is WorkOrderTab {
  return (WORK_ORDER_TABS as readonly string[]).includes(value ?? "");
}

/** The view a page's `searchParams` ask for, with unknown values dropped. */
export function parseWorkOrdersQuery(query: RawQuery): WorkOrdersView {
  const tab = first(query.tab);
  const complex = ComplexIdSchema.safeParse(first(query.complex));
  const severity = SeveritySchema.safeParse(first(query.severity));
  const q = cleanSearch(first(query.q));
  return {
    tab: isTab(tab) ? tab : "all",
    ...(complex.success ? { complex: complex.data } : {}),
    ...(severity.success ? { severity: severity.data } : {}),
    ...(q ? { q } : {}),
  };
}

/** The URL of a view; defaults are left out. */
export function workOrdersHref(view: Partial<WorkOrdersView> = {}): string {
  const params = new URLSearchParams();
  if (view.tab && view.tab !== "all") params.set("tab", view.tab);
  if (view.complex) params.set("complex", view.complex);
  if (view.severity) params.set("severity", view.severity);
  const q = cleanSearch(view.q);
  if (q) params.set("q", q);
  const query = params.toString();
  return `${WORK_ORDERS_PATH}${query ? `?${query}` : ""}`;
}

/** True when any filter (complex, severity or search) is set; the tab is not a filter. */
export function hasFilters(view: WorkOrdersView): boolean {
  return view.complex !== undefined || view.severity !== undefined || view.q !== undefined;
}

/** The "Reset filters" link: keeps the tab, drops complex, severity and search. */
export function resetFiltersHref(view: WorkOrdersView): string {
  return workOrdersHref({ tab: view.tab });
}
