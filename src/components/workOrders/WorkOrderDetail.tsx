import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "#i18n";
import { workOrderHref } from "@/components/complex/complexQuery";
import { anomalyHref } from "@/components/overview/PortfolioOverview";
import { DataSourceBadges, SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { ROOT_CAUSE_LABELS } from "@/domain/enums";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatNumber, formatQuantity, formatRM, formatTco2e, unitLabel } from "@/domain/format";
import { kgToTonnes } from "@/domain/savings";
import type { SavingsEstimate, WorkOrderResolution } from "@/domain/types";
import { WORK_ORDER_STATUS_LABELS, type StatusTimeline } from "@/domain/workOrderActivity";
import { EN, type I18n } from "@/i18n/translator";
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
export function headerLine(
  detail: Pick<Detail, "complex" | "meter" | "team" | "order">,
  { t, tx, formatDate }: I18n = EN,
): string {
  const { complex, meter, team, order } = detail;
  return [
    complex.shortName,
    meter.location ? `${tx(meter.name)}, ${tx(meter.location)}` : tx(meter.name),
    team ? tx(team.name) : t("Unassigned"),
    order.dueDate
      ? order.isOverdue
        ? t("due {date} (overdue)", { date: formatDate(order.dueDate) })
        : t("due {date}", { date: formatDate(order.dueDate) })
      : null,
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
  const { t, tx, formatShortDateTime } = useI18n();
  const { status, created, started, resolved } = timeline;
  const stages = [
    {
      key: "Open",
      reached: true,
      current: status === "Open",
      detail: t("Created {time} by {role}", { time: formatShortDateTime(created.at), role: tx(created.byLabel) }),
    },
    {
      key: "InProgress",
      reached: status !== "Open",
      current: status === "InProgress",
      detail: started
        ? t("Started {time}", { time: formatShortDateTime(started.at) }) +
          (status === "Open" ? ` · ${t("moved back to Open")}` : "")
        : t("Not started yet"),
    },
    {
      key: "Resolved",
      reached: status === "Resolved",
      current: status === "Resolved",
      detail: resolved
        ? t("Resolved {time} by {role}", { time: formatShortDateTime(resolved.at), role: tx(resolved.byLabel) })
        : t("Log the intervention to close"),
    },
  ] as const;

  return (
    <ol aria-label={t("Status")} className="m-0 grid list-none grid-cols-3 gap-2 rounded-card border border-border bg-surface p-5 shadow-card">
      {stages.map((s) => (
        <li key={s.key} aria-current={s.current ? "step" : undefined} className="flex flex-col gap-1.5">
          <span className={`h-1.5 rounded-[3px] ${s.reached ? "bg-primary" : "bg-border"}`} />
          <span className={`text-sm font-semibold ${s.current ? "text-primary-hover" : s.reached ? "" : "text-muted"}`}>
            {t(WORK_ORDER_STATUS_LABELS[s.key])}
            {s.current ? ` · ${t("current")}` : s.reached ? <span className="text-success"> ✓</span> : null}
          </span>
          <span className="text-[13px] text-muted">{s.detail}</span>
        </li>
      ))}
    </ol>
  );
}

/** "55,200 kWh · 40.8 tCO₂e avoided"; water: "660 m³ avoided". */
function avoidedText(
  savings: Pick<SavingsEstimate, "avoidedKWh" | "avoidedM3" | "avoidedKgCO2e">,
  { t }: I18n,
): string {
  const amount =
    savings.avoidedM3 > 0 && savings.avoidedKWh === 0
      ? formatQuantity(savings.avoidedM3, "m3")
      : `${formatQuantity(savings.avoidedKWh, "kWh")} · ${formatTco2e(kgToTonnes(savings.avoidedKgCO2e))}`;
  return t("{amount} avoided", { amount });
}

function SavingsPanel({ savings }: { savings: SavingsPreview }) {
  const i18n = useI18n();
  const { t, tx, formatDate } = i18n;
  if (savings.kind === "unavailable") {
    return (
      <Panel title={t("Savings when resolved")} tone="savings">
        <p className="m-0 text-sm">{tx(savings.reason)}</p>
      </Panel>
    );
  }
  if (savings.kind === "stored") {
    const { resolution } = savings;
    return (
      <Panel title={t("Recorded savings")} tone="savings">
        <span className="text-[26px] font-semibold text-primary-hover">{formatRM(resolution.savedRM)}</span>
        <span className="text-sm">{avoidedText(resolution, i18n)}</span>
        <span className="text-[13px]">{t("Stored when resolved on {date}", { date: formatDate(resolution.resolvedOn) })}</span>
        <Assumptions items={resolution.assumptions} />
      </Panel>
    );
  }
  const { estimate, perDay, unit } = savings;
  const duration = DEMO_FACTORS.durationAvoided;
  const days = duration.value;
  const durationNote = tx(duration.demo ? "demo assumption" : duration.source);
  return (
    <Panel title={t("Savings when resolved")} tone="savings">
      <span className="text-[26px] font-semibold text-primary-hover">≈ {formatRM(estimate.savedRM)}</span>
      <span className="text-sm">{avoidedText(estimate, i18n)}</span>
      <span className="text-[13px]">
        {t("{amount}/day excess × {days} days avoided ({source})", {
          amount: `${formatNumber(perDay)} ${unitLabel(unit)}`,
          days,
          source: durationNote,
        })}
      </span>
    </Panel>
  );
}

function Assumptions({ items }: { items: readonly string[] }) {
  const { t, tx } = useI18n();
  if (items.length === 0) return null;
  return (
    <details className="text-[13px]">
      <summary className="cursor-pointer font-medium">{t("How this is calculated")}</summary>
      <ul className="m-0 mt-1.5 flex flex-col gap-1 pl-5">
        {items.map((a) => (
          <li key={a}>{tx(a)}</li>
        ))}
      </ul>
    </details>
  );
}

function ResolutionPanel({ resolution }: { resolution: WorkOrderResolution }) {
  const { t, txTyped, formatDate } = useI18n();
  return (
    <Panel title={t("Resolution")}>
      <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">{t("What was done")}</dt>
        <dd className="m-0">{txTyped(resolution.summary)}</dd>
        <dt className="text-muted">{t("Root cause")}</dt>
        <dd className="m-0">{t(ROOT_CAUSE_LABELS[resolution.rootCause])}</dd>
        <dt className="text-muted">{t("Resolved on")}</dt>
        <dd className="m-0">{formatDate(resolution.resolvedOn)}</dd>
        <dt className="text-muted">{t("Verified")}</dt>
        <dd className="m-0">{resolution.verified ? t("Yes, back within 10% of baseline") : t("Not verified")}</dd>
      </dl>
    </Panel>
  );
}

// -------------------------------------------------------------------- screen

export function WorkOrderDetail({ detail, canEdit }: { detail: Detail; canEdit: boolean }) {
  const i18n = useI18n();
  const { t, tx, txTitle, formatDate, formatShortDateTime } = i18n;
  const { order, complex, meter, team, anomaly, checklist, activity, timeline, savings, resolution } = detail;
  const readOnly = checklist.readOnly || !canEdit;

  return (
    <>
      <Breadcrumb items={[{ label: t("Work orders"), href: WORK_ORDERS_HREF }, { label: order.label }]} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={order.severity} />
            <StatusBadge status={order.status} />
            <span className="text-[13px] text-muted">{order.label}</span>
          </div>
          <h1 className="m-0 text-[26px] leading-tight sm:text-[32px] tracking-[-0.01em]">{txTitle(order.title)}</h1>
          <p className="m-0 text-muted">{headerLine(detail, i18n)}</p>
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
          {t("You are viewing as {role}: this work order is read-only.", { role: tx(ROLE_LABELS.Reviewer) })}
        </p>
      ) : null}

      <Timeline timeline={timeline} />

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-6">
          <WorkOrderChecklist workOrderId={order.id} steps={checklist.steps} readOnly={readOnly} />
          <WorkOrderNotes workOrderId={order.id} activity={activity} readOnly={readOnly} />
        </div>

        <aside aria-label={t("About {label}", { label: order.label })} className="flex min-w-0 flex-[1_1_340px] flex-col gap-4">
          <Panel title={t("Details")}>
            <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">{t("Complex")}</dt>
              <dd className="m-0">
                <Link href={`/complexes/${encodeURIComponent(complex.id)}`}>{complex.shortName}</Link>
              </dd>
              <dt className="text-muted">{t("Equipment")}</dt>
              <dd className="m-0">
                {meter.location ? `${tx(meter.name)}, ${tx(meter.location)}` : tx(meter.name)}
              </dd>
              <dt className="text-muted">{t("Assigned to")}</dt>
              <dd className="m-0">{team ? tx(team.name) : t("Unassigned")}</dd>
              <dt className="text-muted">{t("Due")}</dt>
              <dd className="m-0">
                {order.dueDate ? formatDate(order.dueDate) : t("No due date")}
                {order.isOverdue ? <strong className="text-warning"> · {t("Overdue")}</strong> : null}
              </dd>
              <dt className="text-muted">{t("Raised by")}</dt>
              <dd className="m-0">{tx(ROLE_LABELS[order.raisedByRole])}</dd>
            </dl>
          </Panel>

          <Panel title={t("Linked anomaly")}>
            {anomaly.live ? (
              <Link href={anomalyHref(anomaly.id)} className="font-semibold">
                {anomaly.label}
                {anomaly.title ? ` · ${tx(anomaly.title)}` : ""}
              </Link>
            ) : (
              <span className="font-semibold">{anomaly.label}</span>
            )}
            {anomaly.ruleId && anomaly.start ? (
              <span className="text-sm text-ink-soft">
                {t("Rule")} <span className="font-mono text-[13px]">{anomaly.ruleId}</span> ·{" "}
                {t("since {time}", { time: formatShortDateTime(anomaly.start) })}
              </span>
            ) : (
              <span className="text-sm text-ink-soft">{t("No longer detected, so it has no anomaly page.")}</span>
            )}
          </Panel>

          <SavingsPanel savings={savings} />
          {resolution ? <ResolutionPanel resolution={resolution} /> : null}
        </aside>
      </div>
    </>
  );
}
