import Link from "next/link";
import { useI18n } from "#i18n";
import { ShareBar } from "@/components/charts";
import { DecodeText } from "@/components/motion/DecodeText";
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
import { formatGwh, formatNumber, formatRM, formatShare, formatTco2e, formatTime } from "@/domain/format";
import { SEVERITY_ORDER, type SeverityCounts } from "@/domain/monitoring";
import { EN, type I18n } from "@/i18n/translator";
import { BuildingScene } from "./BuildingScene";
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


/** "since 27 Nov, 14:00"; a start at midnight prints the date alone: "since 24 Nov". */
export function sinceText(start: string, { t, formatDayMonth, formatShortDateTime }: I18n = EN): string {
  return t("since {time}", { time: formatTime(start) === "00:00" ? formatDayMonth(start) : formatShortDateTime(start) });
}

/** "2 critical · 0 high · 2 medium · 1 low". */
function severityLine(counts: SeverityCounts, { t }: I18n): string {
  return SEVERITY_ORDER.map((s) => `${formatNumber(counts[s])} ${t(SEVERITY_LABELS[s]).toLowerCase()}`).join(" · ");
}

/** One pill per severity with open anomalies: "1 Critical", "2 Medium". */
function SeverityPills({ counts }: { counts: SeverityCounts & { total: number } }) {
  const { t } = useI18n();
  if (counts.total === 0) return <span className="text-muted">{t("None")}</span>;
  const present = SEVERITY_ORDER.filter((s: Severity) => counts[s] > 0);
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {present.map((s) => (
        <SeverityBadge key={s} severity={s}>
          {`${formatNumber(counts[s])} ${t(SEVERITY_LABELS[s])}`}
        </SeverityBadge>
      ))}
    </span>
  );
}

const complexColumns = ({ t, formatRM }: I18n): Column<ComplexOverview>[] => [
  {
    key: "complex",
    header: t("Complex"),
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
  { key: "spend", header: t("Annual spend"), numeric: true, cell: (c) => formatRM(c.annualSpendRM, { compact: true }) },
  {
    key: "electricity",
    header: t("Electricity vs baseline"),
    numeric: true,
    cell: (c) => <Delta percent={c.electricity.deviationPercent} />,
  },
  { key: "water", header: t("Water vs baseline"), numeric: true, cell: (c) => <Delta percent={c.water.deviationPercent} /> },
  { key: "anomalies", header: t("Open anomalies"), cell: (c) => <SeverityPills counts={c.openAnomalies} /> },
];

function LatestAnomalies({ anomalies, openTotal }: { anomalies: readonly AnomalySummary[]; openTotal: number }) {
  const i18n = useI18n();
  const { t, tx } = i18n;
  const aside =
    openTotal > anomalies.length
      ? t("Showing {n} of {total} open", { n: anomalies.length, total: openTotal })
      : t("{n} open", { n: openTotal });
  return (
    <CardSection title={t("Latest anomalies")} aside={aside} sources={["synthetic"]} className="gap-4">
      {anomalies.length === 0 ? (
        <p className="m-0 text-muted">{t("No open anomalies.")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {anomalies.map((a) => (
            <li key={a.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-divider py-3 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[76px_1fr_auto]">
              <span className="col-span-2 sm:col-span-1">
                <SeverityBadge severity={a.severity} />
              </span>
              <div className="flex min-w-0 flex-col">
                <Link href={anomalyHref(a.id)} className="font-semibold">
                  {tx(a.title)}
                </Link>
                <span className="text-[13px] text-muted">
                  {a.complexShortName} · {tx(a.meterName)} · {sinceText(a.start, i18n)}
                </span>
              </div>
              <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                {formatRM(a.rmPerDay)}
                <span className="font-normal text-muted">{t("/day")}</span>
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
 * one to act on first: the costliest that has no work order yet (GI-35), beside
 * a 3D model with a beacon for each open anomaly (GI-38).
 */
function ExcessCost({ excess, anomalies }: { excess: Overview["excess"]; anomalies: readonly AnomalySummary[] }) {
  const { t, tx } = useI18n();
  const next = excess.actFirst;
  return (
    <section
      aria-label={t("Excess cost now")}
      className="relative grid overflow-hidden rounded-card border border-border bg-surface shadow-card [print-color-adjust:exact] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] print:grid-cols-1"
    >
      <div className="on-dark flex flex-col gap-4 bg-header p-6 text-white sm:p-8">
        <h2 className="m-0 text-base font-medium text-header-text">{t("Excess cost now")}</h2>
        <p className="m-0 font-display text-[44px] font-semibold leading-none sm:text-[64px] tabular-nums">
          <DecodeText text={formatRM(excess.rmPerDay)} />
          <span className="text-lg font-medium text-header-muted"> {t("/day")}</span>
        </p>
        <p className="m-0 text-sm text-header-text">
          {excess.ongoingCount === 0
            ? t("No anomaly is running above baseline.")
            : excess.ongoingCount === 1
              ? t("Above baseline, from 1 ongoing anomaly.")
              : t("Above baseline, from {n} ongoing anomalies.", { n: formatNumber(excess.ongoingCount) })}{" "}
          {t("Synthetic data.")}
        </p>
        {next ? (
          <div className="mt-auto flex flex-col gap-3 border-t border-header-active pt-5">
            <p className="m-0 text-sm text-header-text">
              <span className="block text-header-muted">{t("Act on this first: no work order yet")}</span>
              <strong className="text-base font-semibold text-white">{tx(next.title)}</strong>
            </p>
            <ButtonLink href={anomalyHref(next.id)} variant="accent" className="self-start">
              {t("Review {label}", { label: next.label })}
            </ButtonLink>
          </div>
        ) : null}
      </div>
      <BuildingScene beacons={anomalies.map((a) => ({ label: a.label, severity: a.severity }))} />
    </section>
  );
}

/** The pilot site's electricity and emissions for the year; the full page is /energy (GI-33). */
function EnergyCards({ energy }: { energy: EnergyOverview }) {
  const { t } = useI18n();
  const { pilot, portfolio, year } = energy;
  return (
    <section aria-label={t("Electricity and carbon")} className="flex flex-col gap-3">
      <KpiGrid>
        <KpiCard
          label={t("Energy consumption, {year} ({site})", { year, site: pilot.shortName })}
          value={formatGwh(pilot.kWh)}
          detail={t("{share} of all {n} ICQS complexes", {
            share: formatShare(pilot.shareOfPortfolio),
            n: formatNumber(portfolio.complexCount),
          })}
          sources={["baseline"]}
        />
        <KpiCard
          label={t("Emissions from electricity, {year} ({site})", { year, site: pilot.shortName })}
          value={`${formatNumber(pilot.tCO2e)} tCO₂e`}
          detail={<Link href="/energy">{t("See energy and carbon by month")}</Link>}
          sources={["baseline"]}
        />
      </KpiGrid>
    </section>
  );
}

export function PortfolioOverview({ overview, energy }: { overview: Overview; energy: EnergyOverview }) {
  const i18n = useI18n();
  const { t, formatDateRange, formatRM } = i18n;
  const { spend, openAnomalies, activeWorkOrders, savings, period } = overview;
  // Ranked by utility burden: the service keeps repository order.
  const complexes = [...overview.complexes].sort((a, b) => b.annualSpendRM - a.annualSpendRM);
  const segments = [
    ...complexes.map((c) => ({ id: c.id, label: c.shortName, share: c.shareOfPortfolio, amountRM: c.annualSpendRM })),
    ...(spend.otherComplexCount > 0
      ? [
          {
            id: "other",
            label: t("Other {n} complexes", { n: formatNumber(spend.otherComplexCount) }),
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
        title={t("Overview")}
        description={`${complexes.map((c) => c.name).join(", ")} · ${formatDateRange(period.from, period.to)} · ${t(
          "compared with an hour-of-week median baseline (trailing {n} weeks)",
          { n: DEFAULT_WINDOW_WEEKS },
        )}`}
      />

      <ExcessCost excess={overview.excess} anomalies={overview.latestAnomalies} />

      <LatestAnomalies anomalies={overview.latestAnomalies} openTotal={openAnomalies.total} />

      <KpiGrid>
        <KpiCard
          label={t("Annual utility spend ({site})", { site: pilotShortName })}
          value={formatRM(spend.pilotAnnualRM, { compact: true })}
          detail={t("of {rm} across all {n} ICQS complexes", {
            rm: portfolioRM,
            n: formatNumber(spend.portfolioComplexCount),
          })}
          sources={["reported"]}
        />
        <KpiCard
          label={t("Open anomalies")}
          value={formatNumber(openAnomalies.total)}
          detail={severityLine(openAnomalies, i18n)}
          sources={["synthetic"]}
        />
        <KpiCard
          label={t("Active work orders")}
          value={formatNumber(activeWorkOrders.total)}
          detail={t("{open} open · {inProgress} in progress", {
            open: formatNumber(activeWorkOrders.open),
            inProgress: formatNumber(activeWorkOrders.inProgress),
          })}
          sources={["synthetic"]}
        />
        <KpiCard
          label={t("Estimated savings to date")}
          value={formatRM(savings.savedRM)}
          emphasis
          sources={["synthetic"]}
          detail={
            <>
              {t("{amount} avoided", { amount: formatTco2e(savings.avoidedTCO2e) })} ·{" "}
              {savings.resolvedCount === 1
                ? t("1 resolved action")
                : t("{n} resolved actions", { n: formatNumber(savings.resolvedCount) })}
              <span className="block font-medium">{t(SAVINGS_CAVEAT)}</span>
            </>
          }
        />
      </KpiGrid>

      <CardSection
        title={t("{site} in the ICQS utility spend", { site: pilotShortName })}
        description={t("Share of the {rm} annual ICQS utility spend", { rm: portfolioRM })}
        sources={["reported", "synthetic"]}
      >
        <ShareBar title={t("Annual ICQS utility spend")} segments={segments} />
        <DataTable
          caption={t("{site}: annual utility spend, usage against baseline and open anomalies", { site: pilotShortName })}
          columns={complexColumns(i18n)}
          rows={complexes}
          rowKey={(c) => c.id}
          empty={t("No complex in the demo data.")}
        />
      </CardSection>

      <EnergyCards energy={energy} />
    </>
  );
}
