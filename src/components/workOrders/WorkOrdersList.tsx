import Link from "next/link";
import { useI18n } from "#i18n";
import { workOrderHref } from "@/components/complex/complexQuery";
import { SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { CardSection } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { formatNumber, formatRM, formatTime, MISSING } from "@/domain/format";
import { EN, type I18n } from "@/i18n/translator";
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
export function createdText(
  item: Pick<WorkOrderListItem, "createdAt" | "isNew">,
  { t, formatDayMonth }: I18n = EN,
): string {
  return item.isNew
    ? t("created today, {time}", { time: formatTime(item.createdAt) })
    : t("created {date}", { date: formatDayMonth(item.createdAt) });
}

// ---------------------------------------------------------------------- tabs

const TAB = "inline-flex min-h-11 items-center gap-1.5 border-b-[3px] px-3.5 py-2.5 text-sm no-underline";

function StatusTabs({ view, counts }: { view: WorkOrdersView; counts: Record<WorkOrderTab, number> }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("Status")}>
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
                {t(TAB_LABELS[tab])}{" "}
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
  const { t, formatDayMonth } = useI18n();
  if (item.dueDate === null) return <span className="text-muted">{MISSING}</span>;
  return (
    <span className="whitespace-nowrap">
      {formatDayMonth(item.dueDate)}
      {item.isOverdue ? <strong className="ml-1.5 font-semibold text-danger">· {t("Overdue")}</strong> : null}
    </span>
  );
}

const workOrderColumns = (i18n: I18n): Column<WorkOrderListItem>[] => [
  {
    key: "workOrder",
    header: i18n.t("Work order"),
    rowHeader: true,
    cell: (o) => (
      <>
        <Link href={workOrderHref(o.label)} className="font-semibold">
          {o.label} · {i18n.txTitle(o.title)}
        </Link>
        <div className="text-[13px] text-muted">
          {i18n.t("From {label}", { label: o.anomalyLabel })} · {createdText(o, i18n)}
          {o.isNew ? (
            <>
              {" · "}
              <strong className="font-semibold text-primary-hover">{i18n.t("New")}</strong>
            </>
          ) : null}
        </div>
      </>
    ),
  },
  { key: "complex", header: i18n.t("Complex"), cell: (o) => o.complexShortName },
  { key: "severity", header: i18n.t("Severity"), cell: (o) => <SeverityBadge severity={o.severity} /> },
  { key: "status", header: i18n.t("Status"), cell: (o) => <StatusBadge status={o.status} /> },
  {
    key: "assignee",
    header: i18n.t("Assigned to"),
    cell: (o) =>
      o.assigneeTeamName ? i18n.tx(o.assigneeTeamName) : <span className="text-muted">{i18n.t("Unassigned")}</span>,
  },
  { key: "due", header: i18n.t("Due"), cell: (o) => <DueDate item={o} /> },
];

const TAB_TEXT = {
  all: {
    one: "1 work order",
    many: "{n} work orders",
    noMatch: "No work orders match these filters.",
    none: "No work orders.",
  },
  active: {
    one: "1 active work order",
    many: "{n} active work orders",
    noMatch: "No active work orders match these filters.",
    none: "No active work orders.",
  },
  resolved: {
    one: "1 resolved work order",
    many: "{n} resolved work orders",
    noMatch: "No resolved work orders match these filters.",
    none: "No resolved work orders.",
  },
} as const satisfies Record<WorkOrderTab, Record<"one" | "many" | "noMatch" | "none", string>>;

/** "3 active work orders", "1 work order". */
function summaryText(tab: WorkOrderTab, count: number, { t }: I18n): string {
  return count === 1 ? t(TAB_TEXT[tab].one) : t(TAB_TEXT[tab].many, { n: formatNumber(count) });
}

function EmptyState({ view, total }: { view: WorkOrdersView; total: number }) {
  const { t } = useI18n();
  if (hasFilters(view)) {
    return (
      <span className="flex flex-col items-center gap-1">
        <span>{t(TAB_TEXT[view.tab].noMatch)}</span>
        <Link href={resetFiltersHref(view)} className="font-medium">
          {t("Reset filters")}
        </Link>
      </span>
    );
  }
  if (total === 0) {
    return (
      <span className="flex flex-col items-center gap-1">
        <span>{t("No work orders yet. Create one from an anomaly.")}</span>
        <Link href="/" className="font-medium">
          {t("Go to the overview")}
        </Link>
      </span>
    );
  }
  return <span>{t(TAB_TEXT[view.tab].none)}</span>;
}

// ---------------------------------------------------------- recently resolved

const resolvedColumns = ({ t, txTitle, formatDayMonth }: I18n): Column<RecentlyResolvedItem>[] => [
  {
    key: "workOrder",
    header: t("Work order"),
    rowHeader: true,
    cell: (r) => (
      <Link href={workOrderHref(r.label)} className="font-semibold">
        {r.label} · {txTitle(r.title)}
      </Link>
    ),
  },
  { key: "complex", header: t("Complex"), cell: (r) => r.complexShortName },
  {
    key: "resolved",
    header: t("Resolved"),
    cell: (r) => (
      <span className="inline-flex whitespace-nowrap rounded-full bg-success-tint px-2 py-0.5 text-xs font-semibold text-success">
        {t("Resolved {date}", { date: formatDayMonth(r.resolvedOn) })}
      </span>
    ),
  },
  {
    key: "saved",
    header: t("Est. saved"),
    numeric: true,
    cell: (r) => <span className="whitespace-nowrap">{t("{rm} est. saved", { rm: formatRM(r.savedRM) })}</span>,
  },
];

// -------------------------------------------------------------------- screen

export function WorkOrdersList({ list, view }: { list: WorkOrderList; view: WorkOrdersView }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <>
      <PageHeading
        title={t("Work orders")}
        description={t("Corrective actions raised from utility anomalies at {site}", {
          site: list.complexes.map((c) => c.shortName).join(", "),
        })}
        sources={["synthetic"]}
      />

      <section aria-label={t("Work orders")} className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface shadow-card px-6 pb-6 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <StatusTabs view={view} counts={list.counts} />
          {/* Keyed by the search, so "Reset filters" also clears the box. */}
          <WorkOrderFilters key={view.q ?? ""} view={view} complexes={list.complexes} />
        </div>

        <p role="status" className="m-0 text-[13px] text-muted">
          {summaryText(view.tab, list.items.length, i18n)}
          {hasFilters(view) ? (
            <>
              {` · ${t("filtered")} · `}
              <Link href={resetFiltersHref(view)}>{t("Reset filters")}</Link>
            </>
          ) : null}
        </p>

        <DataTable
          caption={t("{tab} work orders, newest first, with complex, severity, status, assignee and due date", {
            tab: t(TAB_LABELS[view.tab]),
          })}
          columns={workOrderColumns(i18n)}
          rows={list.items}
          rowKey={(o) => o.id}
          minWidth={900}
          empty={<EmptyState view={view} total={list.counts.all} />}
        />
      </section>

      <CardSection
        title={t("Recently resolved")}
        aside={
          <Link href={REPORT_HREF} className="text-sm font-medium">
            {t("See savings report")}
          </Link>
        }
        className="gap-3"
      >
        <DataTable
          caption={t("Recently resolved work orders, newest first, with estimated RM saved")}
          columns={resolvedColumns(i18n)}
          rows={list.recentlyResolved}
          rowKey={(r) => r.id}
          minWidth={760}
          empty={hasFilters(view) ? t("No resolved work orders match these filters.") : t("No work orders resolved yet.")}
        />
      </CardSection>
    </>
  );
}
