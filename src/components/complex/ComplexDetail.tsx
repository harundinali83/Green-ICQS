import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "#i18n";
import { ActualVsBaselineChart } from "@/components/charts";
import { anomalyHref, sinceText } from "@/components/overview/PortfolioOverview";
import { SeverityBadge, StatusBadge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { CardSection } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Delta } from "@/components/ui/Delta";
import { PageHeading } from "@/components/ui/PageHeading";
import type { Severity, UtilityType } from "@/domain/enums";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatFactorValue } from "@/domain/savings";
import { formatNumber, formatQuantity, formatRM, formatShare, MISSING, unitLabel } from "@/domain/format";
import { SEVERITY_ORDER, type VsExpected } from "@/domain/monitoring";
import { EN, type I18n } from "@/i18n/translator";
import type { AnomalySummary, ComplexDetail as Detail, MeterOption } from "@/server/monitoring";
import { ComplexSwitcher } from "./ComplexSwitcher";
import { meterHref, utilityHref, workOrderHref } from "./complexQuery";

// The complex detail screen (GI-20), as mockup/complex.html. Presentational:
// every number comes from `getComplexDetail`, passed in by the page. The
// utility toggle and meter chips are links, so the view is in the URL and can
// be shared; the complex switcher keeps the utility (complexQuery.ts).

export const UTILITY_LABELS = {
  electricity: "Electricity",
  water: "Water",
} as const satisfies Record<UtilityType, string>;

/** "at RM 0.454/kWh", "at RM 5.30/m³"; a demo value adds " (demo factor)". */
export function tariffText(utility: UtilityType, { t }: I18n = EN): string {
  const tariff = utility === "water" ? DEMO_FACTORS.waterTariff : DEMO_FACTORS.electricityTariff;
  const factor = `RM ${formatFactorValue(tariff.value)}/${tariff.unit.replace(/^RM\//, "")}`;
  return tariff.demo ? t("at {factor} (demo factor)", { factor }) : t("at {factor}", { factor });
}

/** "+38%", "−12%"; a surge with no percentage prints its ratio, "3.8×". */
export function deviationText(a: Pick<AnomalySummary, "deviationPercent" | "ratio">): string {
  if (a.deviationPercent !== null) {
    const sign = a.deviationPercent < 0 ? "−" : "+";
    return `${sign}${formatNumber(Math.abs(a.deviationPercent))}%`;
  }
  return a.ratio !== null ? `${formatNumber(a.ratio, 1)}×` : MISSING;
}

/** The most severe of a meter's open anomalies, for its chip's alert pill. */
export function worstOpenSeverity(anomalies: readonly AnomalySummary[], meterId: string): Severity | null {
  return SEVERITY_ORDER.find((s) => anomalies.some((a) => a.open && a.meterId === meterId && a.severity === s)) ?? null;
}

/** "Since 27 Nov, 14:00 · ongoing", "Since 24 Nov · ended 26 Nov, 08:00". */
function periodText(a: AnomalySummary, i18n: I18n): string {
  const since = sinceText(a.start, i18n);
  const start = since.charAt(0).toUpperCase() + since.slice(1);
  const end = a.end === null ? i18n.t("ongoing") : i18n.t("ended {time}", { time: i18n.formatShortDateTime(a.end) });
  return `${start} · ${end}`;
}

// ------------------------------------------------------------------ controls

const SEGMENT = "inline-flex min-h-10 items-center rounded-control px-[18px] py-2.5 text-sm no-underline";

function UtilityToggle({ complexId, utility }: { complexId: string; utility: UtilityType }) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t("Utility")} className="inline-flex rounded-[10px] bg-divider p-1">
      {(Object.keys(UTILITY_LABELS) as UtilityType[]).map((u) => {
        const selected = u === utility;
        return (
          <Link
            key={u}
            href={utilityHref(complexId, u)}
            aria-current={selected ? "true" : undefined}
            className={
              selected
                ? `${SEGMENT} bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:text-ink`
                : `${SEGMENT} font-medium text-ink-soft hover:text-ink`
            }
          >
            {t(UTILITY_LABELS[u])}
          </Link>
        );
      })}
    </div>
  );
}

const ALERT_PILL = {
  critical: "bg-critical-tint text-critical",
  high: "bg-high-tint text-high",
  medium: "bg-medium-tint text-medium",
  low: "bg-low-tint text-low",
} as const satisfies Record<Severity, string>;

const CHIP = "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm no-underline";

function MeterChips({
  complexId,
  utility,
  meters,
  selected,
  anomalies,
}: {
  complexId: string;
  utility: UtilityType;
  meters: readonly MeterOption[];
  selected: string | undefined;
  anomalies: readonly AnomalySummary[];
}) {
  const { t, tx } = useI18n();
  if (meters.length === 0) return null;
  return (
    <div role="group" aria-label={t("Meter")} className="flex flex-wrap gap-2">
      {meters.map((m) => {
        const current = m.id === selected;
        const worst = worstOpenSeverity(anomalies, m.id);
        return (
          <Link
            key={m.id}
            href={meterHref(complexId, utility, m.id)}
            aria-current={current ? "true" : undefined}
            className={
              current
                ? `${CHIP} border-primary bg-primary-tint/40 font-semibold text-primary-hover hover:text-primary-hover`
                : `${CHIP} border-chart-axis bg-surface text-ink-soft hover:text-ink`
            }
          >
            {tx(m.name)}
            {m.alertCount > 0 && worst ? (
              <span className={`rounded-full px-1.5 py-px text-[11px] font-bold ${ALERT_PILL[worst]}`}>
                {m.alertCount === 1 ? t("1 alert") : t("{n} alerts", { n: formatNumber(m.alertCount) })}
              </span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}

// --------------------------------------------------------------------- tiles

function Tile({ label, value, detail }: { label: string; value: ReactNode; detail: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[10px] bg-page px-4 py-3.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      <span className="text-[13px] text-muted">{detail}</span>
    </div>
  );
}

function VsExpectedDetail({ totals, unit }: { totals: VsExpected; unit: MeterOption["unit"] }) {
  const { rich } = useI18n();
  return rich("{delta} vs {amount} expected", {
    delta: <Delta percent={totals.deviationPercent} />,
    amount: formatQuantity(totals.expected, unit),
  });
}

// --------------------------------------------------------------------- table

const anomalyColumns = (i18n: I18n): Column<AnomalySummary>[] => [
  { key: "severity", header: i18n.t("Severity"), cell: (a) => <SeverityBadge severity={a.severity} /> },
  {
    key: "anomaly",
    header: i18n.t("Anomaly"),
    rowHeader: true,
    cell: (a) => (
      <>
        <Link href={anomalyHref(a.id)} className="font-semibold">
          {a.label} · {i18n.tx(a.title)}
        </Link>
        <div className="text-[13px] text-muted">{periodText(a, i18n)}</div>
      </>
    ),
  },
  { key: "meter", header: i18n.t("Meter"), cell: (a) => i18n.tx(a.meterName) },
  { key: "rule", header: i18n.t("Rule"), cell: (a) => <span className="font-mono text-[13px]">{a.ruleId}</span> },
  { key: "deviation", header: i18n.t("Deviation"), numeric: true, cell: deviationText },
  {
    key: "cost",
    header: i18n.t("Est. cost"),
    numeric: true,
    cell: (a) => (
      <span className="whitespace-nowrap">
        {formatRM(a.rmPerDay)}
        {i18n.t("/day")}
      </span>
    ),
  },
  {
    key: "workOrder",
    header: i18n.t("Work order"),
    cell: (a) =>
      a.workOrder ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link href={workOrderHref(a.workOrder.label)} className="font-semibold">
            {a.workOrder.label}
          </Link>
          <StatusBadge status={a.workOrder.status} />
        </span>
      ) : (
        <span className="text-muted">{i18n.t("None yet")}</span>
      ),
  },
];

// -------------------------------------------------------------------- screen

export function ComplexDetail({ detail }: { detail: Detail }) {
  const i18n = useI18n();
  const { t, tx, formatDayMonth, formatRM } = i18n;
  const { complex, utility, meter, chart, today, lastDays, counts } = detail;
  const utilityLabel = t(UTILITY_LABELS[utility]).toLowerCase();

  return (
    <>
      <Breadcrumb items={[{ label: t("Overview"), href: "/" }, { label: complex.shortName }]} />

      <PageHeading
        title={complex.name}
        description={t("{state} · {rm} annual utility spend · {share} of the ICQS total", {
          state: complex.state,
          rm: formatRM(complex.annualUtilitySpendRM, { compact: true }),
          share: formatShare(complex.shareOfPortfolio),
        })}
        sources={["reported", "synthetic"]}
        actions={<ComplexSwitcher complexes={detail.complexes} current={complex.id} utility={utility} />}
      />

      <section
        aria-label={t("{site} {utility} consumption", { site: complex.shortName, utility: utilityLabel })}
        className="flex min-w-0 flex-col gap-5 rounded-card border border-border bg-surface shadow-card p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <UtilityToggle complexId={complex.id} utility={utility} />
          <MeterChips
            complexId={complex.id}
            utility={utility}
            meters={detail.meters}
            selected={meter?.id}
            anomalies={detail.anomalies}
          />
        </div>

        {meter ? (
          <>
            <h2 className="m-0 text-lg">
              {tx(meter.name)} · {tx(meter.location)} — {t("actual vs baseline")}
            </h2>
            <ActualVsBaselineChart
              title={t("{meter} hourly consumption", { meter: tx(meter.name) })}
              unit={meter.unit}
              points={chart.points}
              bands={chart.anomalyBands}
              bandLabel={t("Anomaly period")}
            />
            <p className="m-0 -mt-2 text-[13px] text-muted">
              {t("{unit} per hour · baseline is the hour-of-week median", { unit: unitLabel(meter.unit) })}
            </p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
              <Tile
                label={t("Today ({date})", { date: formatDayMonth(detail.now) })}
                value={formatQuantity(today.actual, meter.unit)}
                detail={<VsExpectedDetail totals={today} unit={meter.unit} />}
              />
              <Tile
                label={t("Last {n} days", { n: formatNumber(lastDays.days) })}
                value={formatQuantity(lastDays.actual, meter.unit)}
                detail={<VsExpectedDetail totals={lastDays} unit={meter.unit} />}
              />
              <Tile
                label={t("Excess cost while ongoing")}
                value={detail.excessRMPerDay > 0 ? t("≈ {rm} / day", { rm: formatRM(detail.excessRMPerDay) }) : formatRM(0)}
                detail={detail.excessRMPerDay > 0 ? tariffText(utility, i18n) : t("No ongoing anomaly on this meter")}
              />
            </div>
          </>
        ) : (
          <p className="m-0 rounded-control bg-page px-4 py-6 text-muted">
            {t("{site} has no {utility} meter in the demo data.", { site: complex.shortName, utility: utilityLabel })}
          </p>
        )}
      </section>

      <CardSection
        title={t("Anomalies at {site}", { site: complex.shortName })}
        aside={t("{open} open · {resolved} resolved in the last {days} days", {
          open: formatNumber(counts.open),
          resolved: formatNumber(counts.resolvedRecently),
          days: formatNumber(counts.resolvedRecentlyDays),
        })}
        className="gap-4"
      >
        <DataTable
          caption={t("Anomalies at {site}, open first, with rule, deviation, estimated cost and work order", {
            site: complex.shortName,
          })}
          columns={anomalyColumns(i18n)}
          rows={detail.anomalies}
          rowKey={(a) => a.id}
          minWidth={860}
          empty={t("No anomalies at this complex.")}
        />
      </CardSection>
    </>
  );
}
