import Link from "next/link";
import type { ReactNode } from "react";
import { workOrderHref } from "@/components/complex/complexQuery";
import { anomalyHref } from "@/components/overview/PortfolioOverview";
import { DataSourceBadges, SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ROOT_CAUSE_LABELS } from "@/domain/enums";
import { DEMO_FACTORS } from "@/domain/factors";
import {
  formatDate,
  formatNumber,
  formatQuantity,
  formatRM,
  formatShortDateTime,
  formatTco2e,
  unitLabel,
} from "@/domain/format";
import { kgToTonnes } from "@/domain/savings";
import type { SavingsEstimate, WorkOrderResolution } from "@/domain/types";
import { WORK_ORDER_STATUS_LABELS, type StatusTimeline } from "@/domain/workOrderActivity";
import { ROLE_LABELS } from "@/server/auth";
import type { SavingsPreview, WorkOrderDetail as Detail } from "@/server/workOrders";
import { WorkOrderChecklist } from "./WorkOrderChecklist";
import { WorkOrderNotes } from "./WorkOrderNotes";
import { WorkOrderStatusActions } from "./WorkOrderStatusActions";

// The work-order screen (GI-24), route `/work-orders/[id]`, as
// mockup/work-order.html: header with severity, status and the actions the
// status and role allow; the status timeline; the checklist and the notes
// (client parts); and the details, linked anomaly and savings panels. Every
// figure comes from `getWorkOrderDetail`. A resolved order shows the savings
// recorded when it was resolved and no edit controls.

export const WORK_ORDERS_HREF = "/work-orders";

/** Opens the resolve dialog (GI-25) on this screen: /work-orders/WO-031?resolve=1. */
export function resolveWorkOrderHref(label: string): string {
  return `${workOrderHref(label)}?resolve=1`;
}

/** "BSI Johor · AHU-3, Zone A · Mechanical team A · due 4 Dec 2026". */
export function headerLine(detail: Pick<Detail, "complex" | "meter" | "team" | "order">): string {
  const { complex, meter, team, order } = detail;
  return [
    complex.shortName,
    meter.location ? `${meter.name}, ${meter.location}` : meter.name,
    team?.name ?? "Unassigned",
    order.dueDate ? `due ${formatDate(order.dueDate)}${order.isOverdue ? " (overdue)" : ""}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

// --------------------------------------------------------------------- parts

function Panel({ title, tone = "plain", children }: { title: string; tone?: "plain" | "savings"; children: ReactNode }) {
  const look =
    tone === "savings"
      ? "border-[#B9DCD4] bg-[#E9F4F1] text-[#24413B]"
      : "border-border bg-surface";
  return (
    <section aria-label={title} className={`flex flex-col gap-2 rounded-card border p-5 shadow-card ${look}`}>
      <h2 className={`m-0 text-[17px] ${tone === "savings" ? "text-primary-hover" : ""}`}>{title}</h2>
      {children}
    </section>
  );
}

function Timeline({ timeline }: { timeline: StatusTimeline }) {
  const { status, created, started, resolved } = timeline;
  const stages = [
    {
      key: "Open",
      reached: true,
      current: status === "Open",
      detail: `Created ${formatShortDateTime(created.at)} by ${created.byLabel}`,
    },
    {
      key: "InProgress",
      reached: status !== "Open",
      current: status === "InProgress",
      detail: started
        ? `Started ${formatShortDateTime(started.at)}${status === "Open" ? " · moved back to Open" : ""}`
        : "Not started yet",
    },
    {
      key: "Resolved",
      reached: status === "Resolved",
      current: status === "Resolved",
      detail: resolved
        ? `Resolved ${formatShortDateTime(resolved.at)} by ${resolved.byLabel}`
        : "Log the intervention to close",
    },
  ] as const;

  return (
    <ol aria-label="Status" className="m-0 grid list-none grid-cols-3 gap-2 rounded-card border border-border bg-surface p-5 shadow-card">
      {stages.map((s) => (
        <li key={s.key} aria-current={s.current ? "step" : undefined} className="flex flex-col gap-1.5">
          <span className={`h-1.5 rounded-[3px] ${s.reached ? "bg-primary" : "bg-border"}`} />
          <span className={`text-sm font-semibold ${s.current ? "text-primary-hover" : s.reached ? "" : "text-muted"}`}>
            {WORK_ORDER_STATUS_LABELS[s.key]}
            {s.current ? " · current" : s.reached ? <span className="text-success"> ✓</span> : null}
          </span>
          <span className="text-[13px] text-muted">{s.detail}</span>
        </li>
      ))}
    </ol>
  );
}

/** "55,200 kWh · 40.8 tCO₂e avoided"; water: "660 m³ avoided". */
function avoidedText(savings: Pick<SavingsEstimate, "avoidedKWh" | "avoidedM3" | "avoidedKgCO2e">): string {
  if (savings.avoidedM3 > 0 && savings.avoidedKWh === 0) return `${formatQuantity(savings.avoidedM3, "m3")} avoided`;
  return `${formatQuantity(savings.avoidedKWh, "kWh")} · ${formatTco2e(kgToTonnes(savings.avoidedKgCO2e))} avoided`;
}

function SavingsPanel({ savings }: { savings: SavingsPreview }) {
  if (savings.kind === "unavailable") {
    return (
      <Panel title="Savings when resolved" tone="savings">
        <p className="m-0 text-sm">{savings.reason}</p>
      </Panel>
    );
  }
  if (savings.kind === "stored") {
    const { resolution } = savings;
    return (
      <Panel title="Recorded savings" tone="savings">
        <span className="text-[26px] font-semibold text-primary-hover">{formatRM(resolution.savedRM)}</span>
        <span className="text-sm">{avoidedText(resolution)}</span>
        <span className="text-[13px]">Stored when resolved on {formatDate(resolution.resolvedOn)}</span>
        <Assumptions items={resolution.assumptions} />
      </Panel>
    );
  }
  const { estimate, perDay, unit } = savings;
  const duration = DEMO_FACTORS.durationAvoided;
  const days = duration.value;
  const durationNote = duration.demo ? "demo assumption" : duration.source;
  return (
    <Panel title="Savings when resolved" tone="savings">
      <span className="text-[26px] font-semibold text-primary-hover">≈ {formatRM(estimate.savedRM)}</span>
      <span className="text-sm">{avoidedText(estimate)}</span>
      <span className="text-[13px]">
        {formatNumber(perDay)} {unitLabel(unit)}/day excess × {days} days avoided ({durationNote})
      </span>
    </Panel>
  );
}

function Assumptions({ items }: { items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <details className="text-[13px]">
      <summary className="cursor-pointer font-medium">How this is calculated</summary>
      <ul className="m-0 mt-1.5 flex flex-col gap-1 pl-5">
        {items.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </details>
  );
}

function ResolutionPanel({ resolution }: { resolution: WorkOrderResolution }) {
  return (
    <Panel title="Resolution">
      <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">What was done</dt>
        <dd className="m-0">{resolution.summary}</dd>
        <dt className="text-muted">Root cause</dt>
        <dd className="m-0">{ROOT_CAUSE_LABELS[resolution.rootCause]}</dd>
        <dt className="text-muted">Resolved on</dt>
        <dd className="m-0">{formatDate(resolution.resolvedOn)}</dd>
        <dt className="text-muted">Verified</dt>
        <dd className="m-0">{resolution.verified ? "Yes, back within 10% of baseline" : "Not verified"}</dd>
      </dl>
    </Panel>
  );
}

// -------------------------------------------------------------------- screen

export function WorkOrderDetail({ detail, canEdit }: { detail: Detail; canEdit: boolean }) {
  const { order, complex, meter, team, anomaly, checklist, activity, timeline, savings, resolution } = detail;
  const readOnly = checklist.readOnly || !canEdit;

  return (
    <>
      <Breadcrumb items={[{ label: "Work orders", href: WORK_ORDERS_HREF }, { label: order.label }]} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={order.severity} />
            <StatusBadge status={order.status} />
            <span className="text-[13px] text-muted">{order.label}</span>
          </div>
          <h1 className="m-0 text-[26px] leading-tight sm:text-[32px] tracking-[-0.01em]">{order.title}</h1>
          <p className="m-0 text-muted">{headerLine(detail)}</p>
          <DataSourceBadges sources={["synthetic"]} />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <WorkOrderStatusActions
            workOrderId={order.id}
            label={order.label}
            status={order.status}
            canEdit={canEdit}
            resolveHref={resolveWorkOrderHref(order.label)}
          />
        </div>
      </div>

      {order.status !== "Resolved" && !canEdit ? (
        <p className="m-0 rounded-control border border-border bg-surface px-4 py-2.5 text-sm text-ink-soft">
          You are viewing as {ROLE_LABELS.Reviewer}: this work order is read-only.
        </p>
      ) : null}

      <Timeline timeline={timeline} />

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-6">
          <WorkOrderChecklist workOrderId={order.id} steps={checklist.steps} readOnly={readOnly} />
          <WorkOrderNotes workOrderId={order.id} activity={activity} readOnly={readOnly} />
        </div>

        <aside aria-label={`About ${order.label}`} className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
          <Panel title="Details">
            <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">Complex</dt>
              <dd className="m-0">
                <Link href={`/complexes/${encodeURIComponent(complex.id)}`}>{complex.shortName}</Link>
              </dd>
              <dt className="text-muted">Equipment</dt>
              <dd className="m-0">{meter.location ? `${meter.name}, ${meter.location}` : meter.name}</dd>
              <dt className="text-muted">Assigned to</dt>
              <dd className="m-0">{team?.name ?? "Unassigned"}</dd>
              <dt className="text-muted">Due</dt>
              <dd className="m-0">
                {order.dueDate ? formatDate(order.dueDate) : "No due date"}
                {order.isOverdue ? <strong className="text-warning"> · Overdue</strong> : null}
              </dd>
              <dt className="text-muted">Raised by</dt>
              <dd className="m-0">{ROLE_LABELS[order.raisedByRole]}</dd>
            </dl>
          </Panel>

          <Panel title="Linked anomaly">
            {anomaly.live ? (
              <Link href={anomalyHref(anomaly.id)} className="font-semibold">
                {anomaly.label}
                {anomaly.title ? ` · ${anomaly.title}` : ""}
              </Link>
            ) : (
              <span className="font-semibold">{anomaly.label}</span>
            )}
            {anomaly.ruleId && anomaly.start ? (
              <span className="text-sm text-ink-soft">
                Rule <span className="font-mono text-[13px]">{anomaly.ruleId}</span> · since{" "}
                {formatShortDateTime(anomaly.start)}
              </span>
            ) : (
              <span className="text-sm text-ink-soft">No longer detected, so it has no anomaly page.</span>
            )}
          </Panel>

          <SavingsPanel savings={savings} />
          {resolution ? <ResolutionPanel resolution={resolution} /> : null}
        </aside>
      </div>
    </>
  );
}
