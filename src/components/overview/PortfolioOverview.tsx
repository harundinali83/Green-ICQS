import Link from "next/link";
import { ShareBar } from "@/components/charts";
import { SeverityBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Delta } from "@/components/ui/Delta";
import { PageHeading } from "@/components/ui/PageHeading";
import { SEVERITY_LABELS } from "@/components/ui/labels";
import { DEFAULT_WINDOW_WEEKS } from "@/domain/baseline";
import type { EnergyOverview } from "@/domain/energy";
import type { Severity } from "@/domain/enums";
import {
  formatDateRange,
  formatDayMonth,
  formatGwh,
  formatNumber,
  formatRM,
  formatShare,
  formatShortDateTime,
  formatTco2e,
  formatTime,
} from "@/domain/format";
import { SEVERITY_ORDER, type SeverityCounts } from "@/domain/monitoring";
import type { AnomalySummary, ComplexOverview, PortfolioOverview as Overview } from "@/server/monitoring";

// The overview screen (GI-19), from mockup/index.html but about the pilot site
// alone (GI-34), so its wording differs. Presentational: every number comes from `getPortfolioOverview`, passed in by the page.

/** The savings caveat required by ARCHITECTURE.md 6.3. */
export const SAVINGS_CAVEAT = "MVP estimate on synthetic data";

export function complexHref(id: string): string {
  return `/complexes/${encodeURIComponent(id)}`;
}

export function anomalyHref(id: string): string {
  return `/anomalies/${encodeURIComponent(id)}`;
}

/** "1 resolved action", "3 resolved actions". */
function plural(count: number, one: string, many: string): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

/** "since 27 Nov, 14:00"; a start at midnight prints the date alone: "since 24 Nov". */
export function sinceText(start: string): string {
  return `since ${formatTime(start) === "00:00" ? formatDayMonth(start) : formatShortDateTime(start)}`;
}

/** "2 critical · 0 high · 2 medium · 1 low". */
function severityLine(counts: SeverityCounts): string {
  return SEVERITY_ORDER.map((s) => `${formatNumber(counts[s])} ${SEVERITY_LABELS[s].toLowerCase()}`).join(" · ");
}

/** One pill per severity with open anomalies: "1 Critical", "2 Medium". */
function SeverityPills({ counts }: { counts: SeverityCounts & { total: number } }) {
  if (counts.total === 0) return <span className="text-muted">None</span>;
  const present = SEVERITY_ORDER.filter((s: Severity) => counts[s] > 0);
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {present.map((s) => (
        <SeverityBadge key={s} severity={s}>
          {`${formatNumber(counts[s])} ${SEVERITY_LABELS[s]}`}
        </SeverityBadge>
      ))}
    </span>
  );
}

const COMPLEX_COLUMNS: Column<ComplexOverview>[] = [
  {
    key: "complex",
    header: "Complex",
    rowHeader: true,
    cell: (c) => (
      <>
        <Link href={complexHref(c.id)} className="font-semibold">
          {c.name}
        </Link>
        <div className="text-[13px] text-muted">{c.state}</div>
      </>
    ),
  },
  { key: "spend", header: "Annual spend", numeric: true, cell: (c) => formatRM(c.annualSpendRM, { compact: true }) },
  {
    key: "electricity",
    header: "Electricity vs baseline",
    numeric: true,
    cell: (c) => <Delta percent={c.electricity.deviationPercent} />,
  },
  { key: "water", header: "Water vs baseline", numeric: true, cell: (c) => <Delta percent={c.water.deviationPercent} /> },
  { key: "anomalies", header: "Open anomalies", cell: (c) => <SeverityPills counts={c.openAnomalies} /> },
];

function LatestAnomalies({ anomalies, openTotal }: { anomalies: readonly AnomalySummary[]; openTotal: number }) {
  const aside = openTotal > anomalies.length ? `Showing ${anomalies.length} of ${openTotal} open` : `${openTotal} open`;
  return (
    <CardSection title="Latest anomalies" aside={aside} sources={["synthetic"]} className="gap-4">
      {anomalies.length === 0 ? (
        <p className="m-0 text-muted">No open anomalies.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {anomalies.map((a) => (
            <li key={a.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-divider py-3 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[76px_1fr_auto]">
              <span className="col-span-2 sm:col-span-1">
                <SeverityBadge severity={a.severity} />
              </span>
              <div className="flex min-w-0 flex-col">
                <Link href={anomalyHref(a.id)} className="font-semibold">
                  {a.title}
                </Link>
                <span className="text-[13px] text-muted">
                  {a.complexShortName} · {a.meterName} · {sinceText(a.start)}
                </span>
              </div>
              <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                {formatRM(a.rmPerDay)}
                <span className="font-normal text-muted">/day</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </CardSection>
  );
}

/**
 * What the ongoing anomalies cost per day, each averaged over its run, and the
 * one to act on first: the costliest that has no work order yet (GI-35).
 */
function ExcessCost({ excess }: { excess: Overview["excess"] }) {
  const next = excess.actFirst;
  return (
    <section
      aria-label="Excess cost now"
      className="on-dark flex flex-col gap-4 rounded-card bg-header p-6 text-white shadow-card [print-color-adjust:exact]"
    >
      <h2 className="m-0 text-base font-medium text-header-text">Excess cost now</h2>
      <p className="m-0 font-display text-[44px] font-semibold leading-none sm:text-[56px] tabular-nums">
        {formatRM(excess.rmPerDay)}
        <span className="text-lg font-medium text-header-muted"> /day</span>
      </p>
      <p className="m-0 text-sm text-header-text">
        {excess.ongoingCount === 0
          ? "No anomaly is running above baseline."
          : `Above baseline, from ${plural(excess.ongoingCount, "ongoing anomaly", "ongoing anomalies")}.`}{" "}
        Synthetic data.
      </p>
      {next ? (
        <div className="mt-auto flex flex-col gap-3 border-t border-header-active pt-5">
          <p className="m-0 text-sm text-header-text">
            <span className="block text-header-muted">Act on this first: no work order yet</span>
            <strong className="text-base font-semibold text-white">{next.title}</strong>
          </p>
          <ButtonLink href={anomalyHref(next.id)} variant="accent" className="self-start">
            Review {next.label}
          </ButtonLink>
        </div>
      ) : null}
    </section>
  );
}

/** The pilot site's electricity and emissions for the year; the full page is /energy (GI-33). */
function EnergyCards({ energy }: { energy: EnergyOverview }) {
  const { pilot, portfolio, year } = energy;
  return (
    <section aria-label="Electricity and carbon" className="flex flex-col gap-3">
      <KpiGrid>
        <KpiCard
          label={`Energy consumption, ${year} (${pilot.shortName})`}
          value={formatGwh(pilot.kWh)}
          detail={`${formatShare(pilot.shareOfPortfolio)} of all ${formatNumber(portfolio.complexCount)} ICQS complexes`}
          sources={["baseline"]}
        />
        <KpiCard
          label={`Emissions from electricity, ${year} (${pilot.shortName})`}
          value={`${formatNumber(pilot.tCO2e)} tCO₂e`}
          detail={<Link href="/energy">See energy and carbon by month</Link>}
          sources={["baseline"]}
        />
      </KpiGrid>
    </section>
  );
}

export function PortfolioOverview({ overview, energy }: { overview: Overview; energy: EnergyOverview }) {
  const { spend, openAnomalies, activeWorkOrders, savings, period } = overview;
  // Ranked by utility burden: the service keeps repository order.
  const complexes = [...overview.complexes].sort((a, b) => b.annualSpendRM - a.annualSpendRM);
  const segments = [
    ...complexes.map((c) => ({ id: c.id, label: c.shortName, share: c.shareOfPortfolio, amountRM: c.annualSpendRM })),
    ...(spend.otherComplexCount > 0
      ? [
          {
            id: "other",
            label: `Other ${formatNumber(spend.otherComplexCount)} complexes`,
            share: spend.otherShareOfPortfolio,
            amountRM: spend.otherAnnualRM,
            isOther: true,
          },
        ]
      : []),
  ];
  const pilotShortName = complexes.map((c) => c.shortName).join(", ");
  const portfolioRM = formatRM(spend.portfolioAnnualRM, { compact: true });

  return (
    <>
      <PageHeading
        title="Overview"
        description={`${complexes.map((c) => c.name).join(", ")} · ${formatDateRange(
          period.from,
          period.to,
        )} · compared with an hour-of-week median baseline (trailing ${DEFAULT_WINDOW_WEEKS} weeks)`}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ExcessCost excess={overview.excess} />
        <LatestAnomalies anomalies={overview.latestAnomalies} openTotal={openAnomalies.total} />
      </div>

      <KpiGrid>
        <KpiCard
          label={`Annual utility spend (${pilotShortName})`}
          value={formatRM(spend.pilotAnnualRM, { compact: true })}
          detail={`of ${portfolioRM} across all ${formatNumber(spend.portfolioComplexCount)} ICQS complexes`}
          sources={["reported"]}
        />
        <KpiCard
          label="Open anomalies"
          value={formatNumber(openAnomalies.total)}
          detail={severityLine(openAnomalies)}
          sources={["synthetic"]}
        />
        <KpiCard
          label="Active work orders"
          value={formatNumber(activeWorkOrders.total)}
          detail={`${formatNumber(activeWorkOrders.open)} open · ${formatNumber(activeWorkOrders.inProgress)} in progress`}
          sources={["synthetic"]}
        />
        <KpiCard
          label="Estimated savings to date"
          value={formatRM(savings.savedRM)}
          emphasis
          sources={["synthetic"]}
          detail={
            <>
              {formatTco2e(savings.avoidedTCO2e)} avoided · {plural(savings.resolvedCount, "resolved action", "resolved actions")}
              <span className="block font-medium">{SAVINGS_CAVEAT}</span>
            </>
          }
        />
      </KpiGrid>

      <CardSection
        title={`${pilotShortName} in the ICQS utility spend`}
        description={`Share of the ${portfolioRM} annual ICQS utility spend`}
        sources={["reported", "synthetic"]}
      >
        <ShareBar title="Annual ICQS utility spend" segments={segments} />
        <DataTable
          caption={`${pilotShortName}: annual utility spend, usage against baseline and open anomalies`}
          columns={COMPLEX_COLUMNS}
          rows={complexes}
          rowKey={(c) => c.id}
          empty="No complex in the demo data."
        />
      </CardSection>

      <EnergyCards energy={energy} />
    </>
  );
}
