import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "#i18n";
import { ActualVsBaselineChart } from "@/components/charts";
import { tariffText, UTILITY_LABELS } from "@/components/complex/ComplexDetail";
import { workOrderHref } from "@/components/complex/complexQuery";
import { anomalyHref } from "@/components/overview/PortfolioOverview";
import { SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { PageHeading } from "@/components/ui/PageHeading";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatNumber, formatQuantity, formatRM, unitLabel } from "@/domain/format";
import { formatFactorValue } from "@/domain/savings";
import { EN, type I18n } from "@/i18n/translator";
import type { AnomalyDetail as Detail } from "@/server/monitoring";

// The anomaly detail screen (GI-21), as mockup/anomaly.html. Presentational:
// every figure comes from `getAnomalyDetail`, passed in by the page, and the
// page decides whether the viewer may create a work order (the Reviewer may
// not). With a work order already linked, the button becomes a link to it.
// Water anomalies are in m³ and have no emissions tile.

/** Opens the create work order dialog (GI-22) on this screen. */
export function createWorkOrderHref(anomalyId: string): string {
  return `${anomalyHref(anomalyId)}?create=1`;
}

/** "ongoing for 5 days", "ended 30 Nov 2026, 06:00". */
function periodText(end: string | null, daysOngoing: number, { t, formatDateTime }: I18n): string {
  if (end !== null) return t("ended {time}", { time: formatDateTime(end) });
  return daysOngoing === 1 ? t("ongoing for 1 day") : t("ongoing for {n} days", { n: formatNumber(daysOngoing) });
}

/** A running total, rounded to the nearest 10 like the stored savings: 9,197.5 → "9,200". */
function roughly(value: number): string {
  return formatNumber(Math.round(value / 10) * 10);
}

/** "at 0.739 kgCO₂e/kWh"; a demo value adds " (demo factor)". */
export function emissionFactorText({ t }: I18n = EN): string {
  const f = DEMO_FACTORS.gridEmissionFactor;
  const factor = `${formatFactorValue(f.value)} ${f.unit}`;
  return f.demo ? t("at {factor} (demo factor)", { factor }) : t("at {factor}", { factor });
}

// --------------------------------------------------------------------- parts

function Tile({
  label,
  value,
  detail,
  alert = false,
}: {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  alert?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-0.5 rounded-card border bg-surface p-4 shadow-card ${
        alert ? "border-chart-excess-border" : "border-border"
      }`}
    >
      <span className="text-xs font-medium text-muted">{label}</span>
      <span className={`text-xl font-semibold tabular-nums ${alert ? "text-critical" : ""}`}>{value}</span>
      <span className="text-[13px] text-muted">{detail}</span>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-5 shadow-card">
      <h2 className="m-0 text-[17px]">{title}</h2>
      {children}
    </section>
  );
}

function WorkOrderAction({ detail, canCreate }: { detail: Detail; canCreate: boolean }) {
  const { t } = useI18n();
  const { workOrder, anomaly } = detail;
  if (workOrder) {
    return (
      <ButtonLink href={workOrderHref(workOrder.label)} variant="secondary">
        {t("View {label}", { label: workOrder.label })}
      </ButtonLink>
    );
  }
  if (!canCreate) return null;
  return (
    <ButtonLink href={createWorkOrderHref(anomaly.id)}>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
      {t("Create work order")}
    </ButtonLink>
  );
}

// -------------------------------------------------------------------- screen

export function AnomalyDetail({ detail, canCreate }: { detail: Detail; canCreate: boolean }) {
  const i18n = useI18n();
  const { t, tx, formatDateRange, formatDateTime, formatShortDateTime } = i18n;
  const { anomaly, complex, meter, chart, impact, why, workOrder } = detail;
  const unit = unitLabel(meter.unit);
  const water = meter.utility === "water";
  const lastPoint = chart.points.at(-1)?.timestamp ?? chart.from;

  return (
    <>
      <Breadcrumb
        items={[
          { label: t("Overview"), href: "/" },
          { label: complex.shortName, href: `/complexes/${encodeURIComponent(complex.id)}` },
          { label: anomaly.label },
        ]}
      />

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <SeverityBadge severity={anomaly.severity} />
          <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
            {anomaly.label} ·{" "}
            {workOrder ? (
              <>
                <Link href={workOrderHref(workOrder.label)} className="font-semibold">
                  {workOrder.label}
                </Link>
                <StatusBadge status={workOrder.status} />
              </>
            ) : (
              t("No work order yet")
            )}
          </span>
        </div>
        <PageHeading
          title={tx(anomaly.title)}
          description={[
            complex.shortName,
            `${tx(meter.name)}, ${tx(meter.location)}`,
            t("detected {time}", { time: formatDateTime(detail.onset) }),
            periodText(anomaly.end, impact.daysOngoing, i18n),
          ].join(" · ")}
          sources={["synthetic"]}
          actions={<WorkOrderAction detail={detail} canCreate={canCreate} />}
        />
      </div>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_600px] flex-col gap-6">
          <section
            aria-label={t("Impact")}
            className={`grid gap-3 ${water ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
          >
            <Tile
              label={t("Observed (avg)")}
              value={t("{amount}/h", { amount: formatQuantity(anomaly.observed, meter.unit) })}
              detail={t("vs {amount}/h expected", { amount: formatQuantity(anomaly.expected, meter.unit) })}
            />
            <Tile
              label={water ? t("Excess water") : t("Excess energy")}
              value={`${formatQuantity(impact.unitsPerDay, meter.unit)}${t("/day")}`}
              detail={t("≈ {amount} so far", { amount: `${roughly(impact.unitsSoFar)} ${unit}` })}
            />
            <Tile
              label={t("Excess cost")}
              value={`${formatRM(impact.rmPerDay)}${t("/day")}`}
              detail={tariffText(meter.utility, i18n)}
              alert
            />
            {water ? null : (
              <Tile
                label={t("Excess emissions")}
                value={`${formatNumber(impact.tCO2ePerDay, 2)} tCO₂e${t("/day")}`}
                detail={emissionFactorText(i18n)}
              />
            )}
          </section>

          <section
            aria-label={t("{meter} observed vs expected", { meter: tx(meter.name) })}
            className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-card sm:p-6"
          >
            <h2 className="m-0 text-lg">{t("Observed vs expected")} · {formatDateRange(chart.from, lastPoint)}</h2>
            <ActualVsBaselineChart
              title={t("{meter} hourly consumption", { meter: tx(meter.name) })}
              unit={meter.unit}
              points={chart.points}
              showExcess
              onset={{ at: detail.onset, label: t("Onset") }}
              actualLabel={t("Observed")}
              expectedLabel={t("Expected")}
              ticks={{ kind: "hours", everyHours: 12 }}
              height={280}
            />
            <p className="m-0 text-[13px] font-medium text-critical">
              {t("Dashed red line: onset at {time}, the first hour of the run that met the rule's condition.", {
                time: formatShortDateTime(detail.onset),
              })}
            </p>
          </section>
        </div>

        <aside
          aria-label={t("About this {utility} anomaly", { utility: t(UTILITY_LABELS[meter.utility]).toLowerCase() })}
          className="flex min-w-0 flex-[1_1_360px] flex-col gap-4"
        >
          <Panel title={t("Why it was flagged")}>
            <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted">{t("Rule")}</dt>
              <dd className="m-0 font-mono text-[13px]">{why.ruleId}</dd>
              <dt className="text-muted">{t("Condition")}</dt>
              <dd className="m-0">{tx(why.condition)}</dd>
              <dt className="text-muted">{t("Baseline")}</dt>
              <dd className="m-0">{tx(why.baseline)}</dd>
              <dt className="text-muted">{t("Severity")}</dt>
              <dd className="m-0">{tx(why.severityReason)}</dd>
            </dl>
          </Panel>
          <Panel title={t("Likely cause")}>
            <p className="m-0 text-sm">{tx(detail.likelyCause)}</p>
          </Panel>
          <Panel title={t("Recommended steps")}>
            <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm marker:font-semibold marker:text-primary">
              {detail.playbook.map((step) => (
                <li key={step}>{tx(step)}</li>
              ))}
            </ol>
            <p className="m-0 text-[13px] text-muted">{t("These steps are copied into the work order.")}</p>
          </Panel>
        </aside>
      </div>
    </>
  );
}
