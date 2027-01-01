import Link from "next/link";
import { workOrderHref } from "@/components/complex/complexQuery";
import { SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { CardSection } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { formatDayMonth, formatNumber, formatRM, formatTime, MISSING } from "@/domain/format";
import type { RecentlyResolvedItem, WorkOrderList, WorkOrderListItem, WorkOrderTab } from "@/server/workOrders";
import { WorkOrderFilters } from "./WorkOrderFilters";
import { hasFilters, resetFiltersHref, TAB_LABELS, WORK_ORDER_TABS, workOrdersHref, type WorkOrdersView } from "./workOrdersQuery";

// The work-orders screen (GI-23), as mockup/work-orders.html. Presentational:
// the orders, counts and flags come from `listWorkOrders`, the view from the
// URL (workOrdersQuery.ts). The tabs are links, so tab, filters and search
// are all in the URL; the "WO-031 created" banner is GI-22's toast.

/** Where "See savings report" goes (GI-26). */
export const REPORT_HREF = "/report";

/** "created today, 09:12" on the demo clock's day, else "created 29 Nov". */
export function createdText(item: Pick<WorkOrderListItem, "createdAt" | "isNew">): string {
  return item.isNew ? `created today, ${formatTime(item.createdAt)}` : `created ${formatDayMonth(item.createdAt)}`;
}

// ---------------------------------------------------------------------- tabs

const TAB = "inline-flex min-h-11 items-center gap-1.5 border-b-[3px] px-3.5 py-2.5 text-sm no-underline";

function StatusTabs({ view, counts }: { view: WorkOrdersView; counts: Record<WorkOrderTab, number> }) {
  return (
    <nav aria-label="Status">
      <ul className="m-0 flex list-none flex-wrap gap-1 border-b border-border p-0">
        {WORK_ORDER_TABS.map((tab) => {
          const current = tab === view.tab;
          return (
            <li key={tab}>
              <Link
                href={workOrdersHref({ ...view, tab })}
                aria-current={current ? "page" : undefined}
                className={
                  current
                    ? `${TAB} border-primary font-semibold text-primary-hover hover:text-primary-hover`
                    : `${TAB} border-transparent text-ink-soft hover:text-ink`
                }
              >
                {/* The name is the visible text, "Active 3" (WCAG 2.5.3, GI-27). */}
                {TAB_LABELS[tab]}{" "}
                <span className="font-medium text-muted">{formatNumber(counts[tab])}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// --------------------------------------------------------------------- table

function DueDate({ item }: { item: WorkOrderListItem }) {
  if (item.dueDate === null) return <span className="text-muted">{MISSING}</span>;
  return (
    <span className="whitespace-nowrap">
      {formatDayMonth(item.dueDate)}
      {item.isOverdue ? <strong className="ml-1.5 font-semibold text-danger">· Overdue</strong> : null}
    </span>
  );
}

const COLUMNS: Column<WorkOrderListItem>[] = [
  {
    key: "workOrder",
    header: "Work order",
    rowHeader: true,
    cell: (o) => (
      <>
        <Link href={workOrderHref(o.label)} className="font-semibold">
          {o.label} · {o.title}
        </Link>
        <div className="text-[13px] text-muted">
          From {o.anomalyLabel} · {createdText(o)}
          {o.isNew ? (
            <>
              {" · "}
              <strong className="font-semibold text-primary-hover">New</strong>
            </>
          ) : null}
        </div>
      </>
    ),
  },
  { key: "complex", header: "Complex", cell: (o) => o.complexShortName },
  { key: "severity", header: "Severity", cell: (o) => <SeverityBadge severity={o.severity} /> },
  { key: "status", header: "Status", cell: (o) => <StatusBadge status={o.status} /> },
  {
    key: "assignee",
    header: "Assigned to",
    cell: (o) => o.assigneeTeamName ?? <span className="text-muted">Unassigned</span>,
  },
  { key: "due", header: "Due", cell: (o) => <DueDate item={o} /> },
];

const TAB_NOUN = {
  all: "work orders",
  active: "active work orders",
  resolved: "resolved work orders",
} as const satisfies Record<WorkOrderTab, string>;

/** "3 active work orders", "1 work order". */
function summaryText(tab: WorkOrderTab, count: number): string {
  const noun = TAB_NOUN[tab];
  return `${formatNumber(count)} ${count === 1 ? noun.replace("orders", "order") : noun}`;
}

function EmptyState({ view, total }: { view: WorkOrdersView; total: number }) {
  if (hasFilters(view)) {
    return (
      <span className="flex flex-col items-center gap-1">
        <span>No {TAB_NOUN[view.tab]} match these filters.</span>
        <Link href={resetFiltersHref(view)} className="font-medium">
          Reset filters
        </Link>
      </span>
    );
  }
  if (total === 0) {
    return (
      <span className="flex flex-col items-center gap-1">
        <span>No work orders yet. Create one from an anomaly.</span>
        <Link href="/" className="font-medium">
          Go to the overview
        </Link>
      </span>
    );
  }
  return <span>No {TAB_NOUN[view.tab]}.</span>;
}

// ---------------------------------------------------------- recently resolved

const RESOLVED_COLUMNS: Column<RecentlyResolvedItem>[] = [
  {
    key: "workOrder",
    header: "Work order",
    rowHeader: true,
    cell: (r) => (
      <Link href={workOrderHref(r.label)} className="font-semibold">
        {r.label} · {r.title}
      </Link>
    ),
  },
  { key: "complex", header: "Complex", cell: (r) => r.complexShortName },
  {
    key: "resolved",
    header: "Resolved",
    cell: (r) => (
      <span className="inline-flex whitespace-nowrap rounded-full bg-success-tint px-2 py-0.5 text-xs font-semibold text-success">
        Resolved {formatDayMonth(r.resolvedOn)}
      </span>
    ),
  },
  {
    key: "saved",
    header: "Est. saved",
    numeric: true,
    cell: (r) => <span className="whitespace-nowrap">{formatRM(r.savedRM)} est. saved</span>,
  },
];

// -------------------------------------------------------------------- screen

export function WorkOrdersList({ list, view }: { list: WorkOrderList; view: WorkOrdersView }) {
  return (
    <>
      <PageHeading title="Work orders" description={`Corrective actions raised from utility anomalies at ${list.complexes.map((c) => c.shortName).join(", ")}`} sources={["synthetic"]} />

      <section aria-label="Work orders" className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface shadow-card px-6 pb-6 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <StatusTabs view={view} counts={list.counts} />
          {/* Keyed by the search, so "Reset filters" also clears the box. */}
          <WorkOrderFilters key={view.q ?? ""} view={view} complexes={list.complexes} />
        </div>

        <p role="status" className="m-0 text-[13px] text-muted">
          {summaryText(view.tab, list.items.length)}
          {hasFilters(view) ? (
            <>
              {" · filtered · "}
              <Link href={resetFiltersHref(view)}>Reset filters</Link>
            </>
          ) : null}
        </p>

        <DataTable
          caption={`${TAB_LABELS[view.tab]} work orders, newest first, with complex, severity, status, assignee and due date`}
          columns={COLUMNS}
          rows={list.items}
          rowKey={(o) => o.id}
          minWidth={900}
          empty={<EmptyState view={view} total={list.counts.all} />}
        />
      </section>

      <CardSection
        title="Recently resolved"
        aside={
          <Link href={REPORT_HREF} className="text-sm font-medium">
            See savings report
          </Link>
        }
        className="gap-3"
      >
        <DataTable
          caption="Recently resolved work orders, newest first, with estimated RM saved"
          columns={RESOLVED_COLUMNS}
          rows={list.recentlyResolved}
          rowKey={(r) => r.id}
          minWidth={760}
          empty={hasFilters(view) ? "No resolved work orders match these filters." : "No work orders resolved yet."}
        />
      </CardSection>
    </>
  );
}
