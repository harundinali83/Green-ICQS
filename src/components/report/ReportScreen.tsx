import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "#i18n";
import { TargetProgressBar } from "@/components/charts";
import { workOrderHref } from "@/components/complex/complexQuery";
import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { PageHeading } from "@/components/ui/PageHeading";
import type { Role } from "@/domain/enums";
import { DEMO_FACTORS, GJ_PER_KWH, SAVINGS_TARGET } from "@/domain/factors";
import { formatFactorValue } from "@/domain/savings";
import { formatKwh, formatM3, formatNumber, formatRM, formatShare, formatTco2e, MISSING } from "@/domain/format";
import type { ResolvedAction, SavingsReport } from "@/domain/report";
import { EN, type I18n } from "@/i18n/translator";
import { PrintButton } from "./PrintButton";
import { PERIOD_LABELS, REPORT_PERIODS, reportHref, type ReportPeriod } from "./reportQuery";

// The savings & policy report (GI-26), as mockup/report.html. Presentational:
// every figure comes from `getSavingsReport` (GI-15), the period from the URL
// (reportQuery.ts). A Server Component; only the print button runs in the
// browser.
//
// - Each KPI card carries a line saying which factors it rests on, and the
//   assumptions panel lists them all, so every figure's assumption is on the
//   same page, in print too.
// - The totals row prints `report.totals`, which is the sum of the unrounded
//   rows; only the display is rounded.
// - "New" and "+RM … today" mark what was resolved on the period's last day,
//   which is "today" only when the period ends on the demo clock's date.
// - Print: the page controls carry `print:hidden`; the app header is hidden by
//   the `[data-print-report]` rule in globals.css; tables do not split.

const F = DEMO_FACTORS;

export const READ_ONLY_BANNER = "Reviewers can see results and assumptions but cannot change work orders.";
export const EMPTY_ACTIONS = "No actions were resolved in this period.";

function resolvedActions(n: number, { t }: I18n): string {
  return n === 1 ? t("1 resolved action") : t("{n} resolved actions", { n: formatNumber(n) });
}

/** "+RM 25,061 from WO-031 today", or "… on 2 Dec" when the period ends earlier. */
export function lastDayText(report: SavingsReport, today: string, { t, formatDayMonth }: I18n = EN): string | null {
  const { savedRM, labels } = report.resolvedOnLastDay;
  if (labels.length === 0) return null;
  const values = { rm: formatRM(savedRM), labels: labels.join(", ") };
  return report.range.to === today
    ? t("+{rm} from {labels} today", values)
    : t("+{rm} from {labels} on {date}", { ...values, date: formatDayMonth(report.range.to) });
}

/** "Bangunan Sultan Iskandar · 1 Oct – 2 Dec 2026 · 4 resolved actions · MVP estimates on synthetic data". */
export function reportSubtitle(report: SavingsReport, i18n: I18n = EN): string {
  return [
    report.coverage.pilotNames.join(", "),
    i18n.formatDateRange(report.range.from, report.range.to),
    resolvedActions(report.totals.resolvedCount, i18n),
    i18n.tx(report.disclaimer),
  ].join(" · ");
}

/**
 * An assumption line → its name, value and either its source or its demo caveat:
 * "Water tariff: RM 5.30/m³ (Ranhill SAJ …)" →
 * { name: "Water tariff", value: "RM 5.30/m³", source: "Ranhill SAJ …" };
 * an unconfirmed factor, e.g. "Water tariff: RM 4.00/m³ (demo value, confirm …)" →
 * { name: "Water tariff", value: "RM 4.00/m³", caveat: "demo value, confirm …" }.
 */
export function splitAssumption(line: string): { name: string; value: string; caveat?: string; source?: string } {
  const colon = line.indexOf(": ");
  const name = colon === -1 ? line : line.slice(0, colon);
  const rest = colon === -1 ? "" : line.slice(colon + 2);
  const note = /^(.*?) \(([^()]*)\)$/.exec(rest);
  if (!note) return { name, value: rest };
  return /^demo (?:value|assumption)/.test(note[2])
    ? { name, value: note[1], caveat: note[2] }
    : { name, value: note[1], source: note[2] };
}

/** "55,200 kWh" for electricity, "660 m³" for water. */
function avoidedText(a: ResolvedAction): string {
  return a.utility === "water" ? formatM3(a.avoidedM3) : formatKwh(a.avoidedKWh);
}

// --------------------------------------------------------------------- parts

function ReadOnlyBanner() {
  const { t } = useI18n();
  return (
    <div role="note" className="flex items-center gap-2.5 rounded-[10px] bg-open-tint px-4 py-2.5 text-sm text-open print:hidden">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <span>
        <strong>{t("Read-only view.")}</strong> {t(READ_ONLY_BANNER)}
      </span>
    </div>
  );
}

const SEGMENT = "inline-flex min-h-11 items-center rounded-control px-3.5 py-2 text-sm no-underline";

function PeriodSelector({ period }: { period: ReportPeriod }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("Report period")} className="print:hidden">
      <ul className="m-0 flex list-none flex-wrap gap-1 rounded-button border border-border bg-surface p-1">
        {REPORT_PERIODS.map((p) => {
          const current = p === period;
          return (
            <li key={p}>
              <Link
                href={reportHref(p)}
                aria-current={current ? "page" : undefined}
                className={
                  current
                    ? `${SEGMENT} bg-primary font-semibold text-white hover:text-white`
                    : `${SEGMENT} text-ink-soft hover:bg-page hover:text-ink`
                }
              >
                {t(PERIOD_LABELS[p])}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** A KPI card's detail line plus the assumption it rests on. */
function Detail({ children, basis }: { children?: ReactNode; basis: string }) {
  const { t } = useI18n();
  return (
    <span className="flex flex-col gap-0.5">
      {children ? <span>{children}</span> : null}
      <span className="text-xs">{t("Basis: {basis}", { basis })}</span>
    </span>
  );
}

function Kpis({ report, today }: { report: SavingsReport; today: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const totals = report.totals;
  const days = t("{n} days of excess avoided per action", { n: F.durationAvoided.value });
  return (
    <KpiGrid>
      <KpiCard
        label={t("Cost avoided (est.)")}
        value={formatRM(totals.savedRM)}
        emphasis
        detail={
          <Detail basis={`RM ${formatFactorValue(F.electricityTariff.value)}/kWh, RM ${formatFactorValue(F.waterTariff.value)}/m³, ${days}`}>
            {lastDayText(report, today, i18n) ?? resolvedActions(totals.resolvedCount, i18n)}
          </Detail>
        }
      />
      <KpiCard
        label={t("Electricity avoided")}
        value={formatKwh(totals.avoidedKWh)}
        detail={<Detail basis={`${days}; 1 kWh = ${GJ_PER_KWH} GJ`}>≈ {formatNumber(totals.avoidedGJ)} GJ</Detail>}
      />
      <KpiCard
        label={t("Water avoided")}
        value={formatM3(totals.avoidedM3)}
        detail={
          <Detail basis={days}>
            {totals.waterActions === 1 ? t("1 leak repair") : t("{n} leak repairs", { n: formatNumber(totals.waterActions) })}
          </Detail>
        }
      />
      <KpiCard
        label={t("Emissions avoided")}
        value={formatTco2e(totals.avoidedTCO2e)}
        detail={
          <Detail basis={t("{factor} kgCO₂e/kWh grid factor", { factor: formatFactorValue(F.gridEmissionFactor.value) })}>
            {t("electricity only")}
          </Detail>
        }
      />
    </KpiGrid>
  );
}

function TargetPanel({ report }: { report: SavingsReport }) {
  const { t, tx, rich, formatRMMillions } = useI18n();
  const { target, coverage } = report;
  return (
    <CardSection
      title={t("Progress toward the annual target")}
      sources={["reported", "synthetic"]}
      className="flex-[3_1_520px] print:break-inside-avoid"
      description={
        rich("Target: {percent} utility reduction across all {n} ICQS complexes = {amount}", {
          percent: `${SAVINGS_TARGET.lowerPercent}–${SAVINGS_TARGET.upperPercent}%`,
          n: coverage.portfolioComplexCount,
          amount: (
            <strong className="text-ink">
              {t("{lower} – {upper} per year", {
                lower: formatRMMillions(target.lowerTargetRM),
                upper: formatRMMillions(target.upperTargetRM),
              })}
            </strong>
          ),
        })
      }
    >
      <TargetProgressBar progress={target} />
      <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <span>
          <strong className="font-display text-lg">{t("{rm} / yr", { rm: formatRMMillions(target.runRateRMPerYear, 2) })}</strong>{" "}
          {t("annualised run-rate from resolved actions")}
        </span>
        <span className="text-muted">
          {t("{share} of the lower target · pilot covers {n} of {total} complexes ({spend} of spend)", {
            share: formatShare(target.shareOfLowerTarget),
            n: coverage.pilotComplexCount,
            total: coverage.portfolioComplexCount,
            spend: formatShare(coverage.shareOfSpend),
          })}
        </span>
      </div>
      <p className="m-0 text-[13px] text-muted">
        {tx(report.disclaimer)}:{" "}
        {t(
          "the run-rate takes the actions resolved in this period and counts each one's {n} days of savings as a daily rate × 365, however long the period is.",
          { n: F.durationAvoided.value },
        )}
      </p>
    </CardSection>
  );
}

const TH = "border-b border-border bg-page px-3 py-2.5 font-semibold";
const TD = "border-b border-divider px-3 py-3 align-top";

function ActionsTable({ report, today }: { report: SavingsReport; today: string }) {
  const { t, txTitle, formatDayMonth } = useI18n();
  const { actions, totals } = report;
  const isNew = (a: ResolvedAction) => a.resolvedOn === today && report.range.to === today;
  const totalAvoided = [
    totals.avoidedKWh > 0 || totals.avoidedM3 === 0 ? formatKwh(totals.avoidedKWh) : null,
    totals.avoidedM3 > 0 ? formatM3(totals.avoidedM3) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <CardSection title={t("Resolved actions")} className="print:break-inside-avoid">
      <div className="relative overflow-x-auto print:overflow-visible" tabIndex={0} role="region" aria-label={t("Resolved actions")}>
        <table className="w-full min-w-[820px] border-collapse text-sm print:min-w-0">
          <caption className="sr-only">{t("Resolved actions in this period, with totals")}</caption>
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.04em] text-muted">
              <th scope="col" className={TH}>{t("Work order")}</th>
              <th scope="col" className={TH}>{t("Complex")}</th>
              <th scope="col" className={TH}>{t("Resolved")}</th>
              <th scope="col" className={`${TH} text-right`}>{t("Avoided")}</th>
              <th scope="col" className={`${TH} text-right`}>{t("Cost avoided")}</th>
              <th scope="col" className={`${TH} text-right`}>tCO₂e</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {actions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted">
                  {t(EMPTY_ACTIONS)}
                </td>
              </tr>
            ) : (
              actions.map((a) => (
                <tr key={a.workOrderId} className={`print:break-inside-avoid ${isNew(a) ? "bg-[#f2f9f7]" : ""}`}>
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <Link href={workOrderHref(a.label)} className="font-semibold">
                      {a.label} · {txTitle(a.title)}
                    </Link>
                    {isNew(a) ? (
                      <>
                        {" "}
                        <strong className="ml-1 text-xs font-semibold text-primary-hover">{t("New")}</strong>
                      </>
                    ) : null}
                  </th>
                  <td className={TD}>{a.complexShortName}</td>
                  <td className={TD}>{formatDayMonth(a.resolvedOn)}</td>
                  <td className={`${TD} text-right`}>{avoidedText(a)}</td>
                  <td className={`${TD} text-right`}>{formatRM(a.savedRM)}</td>
                  <td className={`${TD} text-right`}>{a.utility === "water" ? MISSING : formatNumber(a.avoidedTCO2e, 1)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot className="tabular-nums">
            <tr className="font-bold">
              <th scope="row" colSpan={3} className="px-3 py-3 text-left">
                {t("Total")}
              </th>
              <td className="px-3 py-3 text-right">{totalAvoided}</td>
              <td className="px-3 py-3 text-right">{formatRM(totals.savedRM)}</td>
              <td className="px-3 py-3 text-right">{formatNumber(totals.avoidedTCO2e, 1)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </CardSection>
  );
}

function Assumptions({ report }: { report: SavingsReport }) {
  const { t, tx } = useI18n();
  return (
    <CardSection title={t("Assumptions behind these numbers")} className="flex-[1_1_480px] print:break-inside-avoid">
      <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-5 gap-y-2.5 text-sm">
        {report.assumptions.map((line) => {
          const { name, value, caveat, source } = splitAssumption(line);
          return (
            <div key={line} className="contents">
              <dt className="text-muted">{tx(name)}</dt>
              <dd className="m-0">
                {tx(value)}
                {caveat ? <span className="font-semibold text-warning"> · {tx(caveat)}</span> : null}
                {source ? <span className="text-muted"> · {tx(source)}</span> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </CardSection>
  );
}

function PolicyAlignment({ report }: { report: SavingsReport }) {
  const { t, tx } = useI18n();
  return (
    <CardSection title={t("Policy alignment")} className="flex-[1_1_480px] print:break-inside-avoid">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {report.policyNotes.map((note) => (
          <li key={note.id} className="flex flex-col gap-1 rounded-[10px] border border-divider px-4 py-3.5">
            <span className="font-semibold">{note.title}</span>
            <span className="text-sm text-ink-soft">{tx(note.text)}</span>
          </li>
        ))}
      </ul>
    </CardSection>
  );
}

// -------------------------------------------------------------------- screen

export function ReportScreen({
  report,
  period,
  role,
  today,
}: {
  report: SavingsReport;
  period: ReportPeriod;
  role: Role;
  /** The demo clock's local date, "YYYY-MM-DD". */
  today: string;
}) {
  const i18n = useI18n();
  const { t, formatDate } = i18n;
  return (
    <div data-print-report="" className="flex flex-col gap-6">
      {role === "Reviewer" ? <ReadOnlyBanner /> : null}
      <PageHeading title={t("Savings & policy report")} description={reportSubtitle(report, i18n)} sources={["synthetic"]} actions={<PrintButton />} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodSelector period={period} />
        <p className="m-0 hidden text-sm text-muted print:block">{t("Generated {date}", { date: formatDate(today) })} · {t(PERIOD_LABELS[period])}</p>
      </div>
      <Kpis report={report} today={today} />
      <div className="flex flex-wrap items-stretch gap-6">
        <TargetPanel report={report} />
      </div>
      <ActionsTable report={report} today={today} />
      <div className="flex flex-wrap items-start gap-6">
        <Assumptions report={report} />
        <PolicyAlignment report={report} />
      </div>
    </div>
  );
}
