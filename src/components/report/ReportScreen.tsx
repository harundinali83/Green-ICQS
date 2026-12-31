import Link from "next/link";
import type { ReactNode } from "react";
import { TargetProgressBar } from "@/components/charts";
import { workOrderHref } from "@/components/complex/complexQuery";
import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { PageHeading } from "@/components/ui/PageHeading";
import type { Role } from "@/domain/enums";
import { DEMO_FACTORS, GJ_PER_KWH, SAVINGS_TARGET } from "@/domain/factors";
import { formatFactorValue } from "@/domain/savings";
import {
  formatDate,
  formatDateRange,
  formatDayMonth,
  formatKwh,
  formatM3,
  formatNumber,
  formatRM,
  formatRMMillions,
  formatShare,
  formatTco2e,
  MISSING,
} from "@/domain/format";
import type { ResolvedAction, SavingsReport } from "@/domain/report";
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

function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/** "+RM 25,061 from WO-031 today", or "… on 2 Dec" when the period ends earlier. */
export function lastDayText(report: SavingsReport, today: string): string | null {
  const { savedRM, labels } = report.resolvedOnLastDay;
  if (labels.length === 0) return null;
  const when = report.range.to === today ? "today" : `on ${formatDayMonth(report.range.to)}`;
  return `+${formatRM(savedRM)} from ${labels.join(", ")} ${when}`;
}

/** "Pilot complexes · 1 Oct – 2 Dec 2026 · 4 resolved actions · MVP estimates on synthetic data". */
export function reportSubtitle(report: SavingsReport): string {
  return [
    "Pilot complexes",
    formatDateRange(report.range.from, report.range.to),
    plural(report.totals.resolvedCount, "resolved action"),
    report.disclaimer,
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
  return (
    <div role="note" className="flex items-center gap-2.5 rounded-[10px] bg-open-tint px-4 py-2.5 text-sm text-open print:hidden">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <span>
        <strong>Read-only view.</strong> {READ_ONLY_BANNER}
      </span>
    </div>
  );
}

const SEGMENT = "inline-flex min-h-11 items-center rounded-control px-3.5 py-2 text-sm no-underline";

function PeriodSelector({ period }: { period: ReportPeriod }) {
  return (
    <nav aria-label="Report period" className="print:hidden">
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
                {PERIOD_LABELS[p]}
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
  return (
    <span className="flex flex-col gap-0.5">
      {children ? <span>{children}</span> : null}
      <span className="text-xs">Basis: {basis}</span>
    </span>
  );
}

function Kpis({ report, today }: { report: SavingsReport; today: string }) {
  const t = report.totals;
  const days = `${F.durationAvoided.value} days of excess avoided per action`;
  return (
    <KpiGrid>
      <KpiCard
        label="Cost avoided (est.)"
        value={formatRM(t.savedRM)}
        emphasis
        detail={
          <Detail basis={`RM ${formatFactorValue(F.electricityTariff.value)}/kWh, RM ${formatFactorValue(F.waterTariff.value)}/m³, ${days}`}>
            {lastDayText(report, today) ?? plural(t.resolvedCount, "resolved action")}
          </Detail>
        }
      />
      <KpiCard
        label="Electricity avoided"
        value={formatKwh(t.avoidedKWh)}
        detail={<Detail basis={`${days}; 1 kWh = ${GJ_PER_KWH} GJ`}>≈ {formatNumber(t.avoidedGJ)} GJ</Detail>}
      />
      <KpiCard
        label="Water avoided"
        value={formatM3(t.avoidedM3)}
        detail={<Detail basis={days}>{plural(t.waterActions, "leak repair")}</Detail>}
      />
      <KpiCard
        label="Emissions avoided"
        value={formatTco2e(t.avoidedTCO2e)}
        detail={<Detail basis={`${formatFactorValue(F.gridEmissionFactor.value)} kgCO₂e/kWh grid factor`}>electricity only</Detail>}
      />
    </KpiGrid>
  );
}

function TargetPanel({ report }: { report: SavingsReport }) {
  const { target, coverage } = report;
  return (
    <CardSection
      title="Progress toward the annual target"
      sources={["reported", "synthetic"]}
      className="flex-[3_1_520px] print:break-inside-avoid"
      description={
        <>
          Target: {SAVINGS_TARGET.lowerPercent}–{SAVINGS_TARGET.upperPercent}% utility reduction across all{" "}
          {coverage.portfolioComplexCount} ICQS complexes ={" "}
          <strong className="text-ink">
            {formatRMMillions(target.lowerTargetRM)} – {formatRMMillions(target.upperTargetRM)} per year
          </strong>
        </>
      }
    >
      <TargetProgressBar progress={target} />
      <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <span>
          <strong className="font-display text-lg">{formatRMMillions(target.runRateRMPerYear, 2)} / yr</strong>{" "}
          annualised run-rate from resolved actions
        </span>
        <span className="text-muted">
          {formatShare(target.shareOfLowerTarget)} of the lower target · pilot covers {coverage.pilotComplexCount} of{" "}
          {coverage.portfolioComplexCount} complexes ({formatShare(coverage.shareOfSpend)} of spend)
        </span>
      </div>
      <p className="m-0 text-[13px] text-muted">
        {report.disclaimer}: the run-rate takes the actions resolved in this period and counts each one&apos;s{" "}
        {F.durationAvoided.value} days of savings as a daily rate × 365, however long the period is.
      </p>
    </CardSection>
  );
}

function ByComplex({ report }: { report: SavingsReport }) {
  const max = Math.max(0, ...report.byComplex.map((c) => c.savedRM));
  return (
    <CardSection title="Savings by complex" className="flex-[2_1_360px] print:break-inside-avoid">
      {report.byComplex.length === 0 ? (
        <p className="m-0 text-sm text-muted">No savings in this period.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {report.byComplex.map((c) => (
            <li key={c.complexId} className="flex flex-col gap-1">
              <div className="flex justify-between gap-3 text-sm">
                <span className="font-semibold">{c.shortName}</span>
                <span className="tabular-nums">
                  {formatRM(c.savedRM)} · {plural(c.actions, "action")}
                </span>
              </div>
              <div className="h-3 rounded-md bg-divider" aria-hidden="true">
                <div className="h-full rounded-md bg-primary" style={{ width: `${max > 0 ? (c.savedRM / max) * 100 : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </CardSection>
  );
}

const TH = "border-b border-border px-3 py-2.5 font-semibold";
const TD = "border-b border-divider px-3 py-3 align-top";

function ActionsTable({ report, today }: { report: SavingsReport; today: string }) {
  const { actions, totals } = report;
  const isNew = (a: ResolvedAction) => a.resolvedOn === today && report.range.to === today;
  const totalAvoided = [
    totals.avoidedKWh > 0 || totals.avoidedM3 === 0 ? formatKwh(totals.avoidedKWh) : null,
    totals.avoidedM3 > 0 ? formatM3(totals.avoidedM3) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <CardSection title="Resolved actions" className="print:break-inside-avoid">
      <div className="overflow-x-auto print:overflow-visible" tabIndex={0} role="region" aria-label="Resolved actions">
        <table className="w-full min-w-[820px] border-collapse text-sm print:min-w-0">
          <caption className="sr-only">Resolved actions in this period, with totals</caption>
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.04em] text-muted">
              <th scope="col" className={TH}>Work order</th>
              <th scope="col" className={TH}>Complex</th>
              <th scope="col" className={TH}>Resolved</th>
              <th scope="col" className={`${TH} text-right`}>Avoided</th>
              <th scope="col" className={`${TH} text-right`}>Cost avoided</th>
              <th scope="col" className={`${TH} text-right`}>tCO₂e</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {actions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-muted">
                  {EMPTY_ACTIONS}
                </td>
              </tr>
            ) : (
              actions.map((a) => (
                <tr key={a.workOrderId} className={`print:break-inside-avoid ${isNew(a) ? "bg-[#f2f9f7]" : ""}`}>
                  <th scope="row" className={`${TD} text-left font-normal`}>
                    <Link href={workOrderHref(a.label)} className="font-semibold">
                      {a.label} · {a.title}
                    </Link>
                    {isNew(a) ? (
                      <>
                        {" "}
                        <strong className="ml-1 text-xs font-semibold text-primary-hover">New</strong>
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
                Total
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
  return (
    <CardSection title="Assumptions behind these numbers" className="flex-[1_1_480px] print:break-inside-avoid">
      <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-5 gap-y-2.5 text-sm">
        {report.assumptions.map((line) => {
          const { name, value, caveat, source } = splitAssumption(line);
          return (
            <div key={line} className="contents">
              <dt className="text-muted">{name}</dt>
              <dd className="m-0">
                {value}
                {caveat ? <span className="font-semibold text-warning"> · {caveat}</span> : null}
                {source ? <span className="text-muted"> · {source}</span> : null}
              </dd>
            </div>
          );
        })}
      </dl>
    </CardSection>
  );
}

function PolicyAlignment({ report }: { report: SavingsReport }) {
  return (
    <CardSection title="Policy alignment" className="flex-[1_1_480px] print:break-inside-avoid">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {report.policyNotes.map((note) => (
          <li key={note.id} className="flex flex-col gap-1 rounded-[10px] border border-divider px-4 py-3.5">
            <span className="font-semibold">{note.title}</span>
            <span className="text-sm text-ink-soft">{note.text}</span>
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
  return (
    <div data-print-report="" className="flex flex-col gap-6">
      {role === "Reviewer" ? <ReadOnlyBanner /> : null}
      <PageHeading title="Savings & policy report" description={reportSubtitle(report)} sources={["synthetic"]} actions={<PrintButton />} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodSelector period={period} />
        <p className="m-0 hidden text-sm text-muted print:block">Generated {formatDate(today)} · {PERIOD_LABELS[period]}</p>
      </div>
      <Kpis report={report} today={today} />
      <div className="flex flex-wrap items-stretch gap-6">
        <TargetPanel report={report} />
        <ByComplex report={report} />
      </div>
      <ActionsTable report={report} today={today} />
      <div className="flex flex-wrap items-start gap-6">
        <Assumptions report={report} />
        <PolicyAlignment report={report} />
      </div>
    </div>
  );
}
