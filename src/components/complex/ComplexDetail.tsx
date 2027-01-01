import Link from "next/link";
import type { ReactNode } from "react";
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
import {
  formatDayMonth,
  formatNumber,
  formatQuantity,
  formatRM,
  formatShare,
  formatShortDateTime,
  MISSING,
  unitLabel,
} from "@/domain/format";
import { SEVERITY_ORDER, type VsExpected } from "@/domain/monitoring";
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
export function tariffText(utility: UtilityType): string {
  const tariff = utility === "water" ? DEMO_FACTORS.waterTariff : DEMO_FACTORS.electricityTariff;
  return `at RM ${formatFactorValue(tariff.value)}/${tariff.unit.replace(/^RM\//, "")}${tariff.demo ? " (demo factor)" : ""}`;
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
function periodText(a: AnomalySummary): string {
  const since = sinceText(a.start);
  const start = `S${since.slice(1)}`;
  return a.end === null ? `${start} · ongoing` : `${start} · ended ${formatShortDateTime(a.end)}`;
}

// ------------------------------------------------------------------ controls

const SEGMENT = "inline-flex min-h-10 items-center rounded-control px-[18px] py-2.5 text-sm no-underline";

function UtilityToggle({ complexId, utility }: { complexId: string; utility: UtilityType }) {
  return (
    <div role="group" aria-label="Utility" className="inline-flex rounded-[10px] bg-divider p-1">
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
            {UTILITY_LABELS[u]}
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
  if (meters.length === 0) return null;
  return (
    <div role="group" aria-label="Meter" className="flex flex-wrap gap-2">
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
            {m.name}
            {m.alertCount > 0 && worst ? (
              <span className={`rounded-full px-1.5 py-px text-[11px] font-bold ${ALERT_PILL[worst]}`}>
                {formatNumber(m.alertCount)} {m.alertCount === 1 ? "alert" : "alerts"}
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
  return (
    <>
      <Delta percent={totals.deviationPercent} /> vs {formatQuantity(totals.expected, unit)} expected
    </>
  );
}

// --------------------------------------------------------------------- table

const ANOMALY_COLUMNS: Column<AnomalySummary>[] = [
  { key: "severity", header: "Severity", cell: (a) => <SeverityBadge severity={a.severity} /> },
  {
    key: "anomaly",
    header: "Anomaly",
    rowHeader: true,
    cell: (a) => (
      <>
        <Link href={anomalyHref(a.id)} className="font-semibold">
          {a.label} · {a.title}
        </Link>
        <div className="text-[13px] text-muted">{periodText(a)}</div>
      </>
    ),
  },
  { key: "meter", header: "Meter", cell: (a) => a.meterName },
  { key: "rule", header: "Rule", cell: (a) => <span className="font-mono text-[13px]">{a.ruleId}</span> },
  { key: "deviation", header: "Deviation", numeric: true, cell: deviationText },
  {
    key: "cost",
    header: "Est. cost",
    numeric: true,
    cell: (a) => <span className="whitespace-nowrap">{formatRM(a.rmPerDay)}/day</span>,
  },
  {
    key: "workOrder",
    header: "Work order",
    cell: (a) =>
      a.workOrder ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link href={workOrderHref(a.workOrder.label)} className="font-semibold">
            {a.workOrder.label}
          </Link>
          <StatusBadge status={a.workOrder.status} />
        </span>
      ) : (
        <span className="text-muted">None yet</span>
      ),
  },
];

// -------------------------------------------------------------------- screen

export function ComplexDetail({ detail }: { detail: Detail }) {
  const { complex, utility, meter, chart, today, lastDays, counts } = detail;
  const utilityLabel = UTILITY_LABELS[utility].toLowerCase();

  return (
    <>
      <Breadcrumb items={[{ label: "Overview", href: "/" }, { label: complex.shortName }]} />

      <PageHeading
        title={complex.name}
        description={`${complex.state} · ${formatRM(complex.annualUtilitySpendRM, { compact: true })} annual utility spend · ${formatShare(
          complex.shareOfPortfolio,
        )} of the ICQS total`}
        sources={["reported", "synthetic"]}
        actions={<ComplexSwitcher complexes={detail.complexes} current={complex.id} utility={utility} />}
      />

      <section
        aria-label={`${complex.shortName} ${utilityLabel} consumption`}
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
              {meter.name} · {meter.location} — actual vs baseline
            </h2>
            <ActualVsBaselineChart
              title={`${meter.name} hourly consumption`}
              unit={meter.unit}
              points={chart.points}
              bands={chart.anomalyBands}
              bandLabel="Anomaly period"
            />
            <p className="m-0 -mt-2 text-[13px] text-muted">
              {unitLabel(meter.unit)} per hour · baseline is the hour-of-week median
            </p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
              <Tile
                label={`Today (${formatDayMonth(detail.now)})`}
                value={formatQuantity(today.actual, meter.unit)}
                detail={<VsExpectedDetail totals={today} unit={meter.unit} />}
              />
              <Tile
                label={`Last ${formatNumber(lastDays.days)} days`}
                value={formatQuantity(lastDays.actual, meter.unit)}
                detail={<VsExpectedDetail totals={lastDays} unit={meter.unit} />}
              />
              <Tile
                label="Excess cost while ongoing"
                value={detail.excessRMPerDay > 0 ? `≈ ${formatRM(detail.excessRMPerDay)} / day` : formatRM(0)}
                detail={detail.excessRMPerDay > 0 ? tariffText(utility) : "No ongoing anomaly on this meter"}
              />
            </div>
          </>
        ) : (
          <p className="m-0 rounded-control bg-page px-4 py-6 text-muted">
            {complex.shortName} has no {utilityLabel} meter in the demo data.
          </p>
        )}
      </section>

      <CardSection
        title={`Anomalies at ${complex.shortName}`}
        aside={`${formatNumber(counts.open)} open · ${formatNumber(counts.resolvedRecently)} resolved in the last ${formatNumber(
          counts.resolvedRecentlyDays,
        )} days`}
        className="gap-4"
      >
        <DataTable
          caption={`Anomalies at ${complex.shortName}, open first, with rule, deviation, estimated cost and work order`}
          columns={ANOMALY_COLUMNS}
          rows={detail.anomalies}
          rowKey={(a) => a.id}
          minWidth={860}
          empty="No anomalies at this complex."
        />
      </CardSection>
    </>
  );
}
