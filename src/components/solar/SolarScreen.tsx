"use client";

import { useState } from "react";
import { useI18n } from "#i18n";
import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { DEMO_FACTORS, SOLAR_FACTORS, SOLAR_TARGET } from "@/domain/factors";
import { formatGwh, formatNumber, formatPercent, formatRM, formatShare } from "@/domain/format";
import { formatFactorValue } from "@/domain/savings";
import type { SolarMonth, SolarProjection, TargetStatus } from "@/domain/solar";
import type { I18n } from "@/i18n/translator";
import type { SolarOverview } from "@/server/solar";
import { MonthlySolarChart } from "./MonthlySolarChart";

// Solar monitoring for the pilot site (GI-36). The system is planned, not
// installed, so the page is labelled "Projected" and says so at the top. The server works out
// one projection per scenario; this only picks which one to show.

const TARGET_TEXT = `${SOLAR_TARGET.lowerPercent}–${SOLAR_TARGET.upperPercent}%`;
const HOURS_PER_YEAR = 8760;

const STATUS = {
  below: { label: "Below target", className: "bg-medium-tint text-medium" },
  within: { label: "On target", className: "bg-success-tint text-success" },
  above: { label: "Above target", className: "bg-open-tint text-open" },
} as const satisfies Record<TargetStatus, { label: string; className: string }>;

function TargetStatusBadge({ status }: { status: TargetStatus }) {
  const { t } = useI18n();
  const { label, className } = STATUS[status];
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>{t(label)}</span>
  );
}

const scenarioColumns = ({ t }: I18n): Column<SolarProjection>[] => [
  { key: "coverage", header: t("Solar share"), rowHeader: true, cell: (s) => <span className="font-semibold">{s.coveragePercent}%</span> },
  { key: "kwh", header: t("kWh a year"), numeric: true, cell: (s) => formatNumber(s.generatedKWh) },
  { key: "gross", header: t("Grid bill avoided"), numeric: true, cell: (s) => formatRM(s.gridBillAvoidedRM) },
  { key: "net", header: t("Net saving (SARE)"), numeric: true, cell: (s) => formatRM(s.netSavingRM) },
  { key: "co2", header: t("tCO₂e avoided"), numeric: true, cell: (s) => formatNumber(s.avoidedTCO2e, 1) },
  { key: "size", header: t("System size"), numeric: true, cell: (s) => `${formatNumber(s.capacityMWp, 1)} MWp` },
];

const monthColumns = ({ t, formatMonth }: I18n): Column<SolarMonth>[] => [
  { key: "month", header: t("Month"), rowHeader: true, cell: (m) => <span className="font-semibold">{formatMonth(m.month)}</span> },
  { key: "use", header: t("Used (kWh)"), numeric: true, cell: (m) => formatNumber(m.consumptionKWh) },
  { key: "solar", header: t("Solar (kWh)"), numeric: true, cell: (m) => formatNumber(m.generatedKWh) },
  { key: "share", header: t("Solar share"), numeric: true, cell: (m) => formatPercent(m.coveragePercent) },
  { key: "gross", header: t("Grid bill avoided"), numeric: true, cell: (m) => formatRM(m.gridBillAvoidedRM) },
  { key: "net", header: t("Net saving (SARE)"), numeric: true, cell: (m) => formatRM(m.netSavingRM) },
  { key: "co2", header: t("tCO₂e avoided"), numeric: true, cell: (m) => formatNumber(m.avoidedTCO2e, 1) },
  { key: "status", header: t("Target"), cell: (m) => <TargetStatusBadge status={m.status} /> },
];

export function SolarScreen({ solar }: { solar: SolarOverview }) {
  const i18n = useI18n();
  const { t, tx, formatRM } = i18n;
  const { scenarios, siteName, year, consumptionKWh, irradiance } = solar;
  const [selected, setSelected] = useState(Math.floor(scenarios.length / 2));
  const shown = scenarios[selected];
  const { electricityTariff, gridEmissionFactor } = DEMO_FACTORS;
  const { sareDiscount, specificYield } = SOLAR_FACTORS;
  // What the discount implies MOHA would pay for a solar kWh.
  const solarPriceRM = electricityTariff.value * (1 - sareDiscount.value);
  const onTarget = shown.months.filter((m) => m.status !== "below").length;

  return (
    <>
      <PageHeading
        title={t("Solar")}
        description={t("What a solar system at {site} could save, measured against its {year} electricity use", {
          site: siteName,
          year,
        })}
        sources={["projected"]}
      />

      <p className="m-0 rounded-card border border-border bg-open-tint px-5 py-4 text-sm text-ink">
        <strong>{t("Planned, not installed.")}</strong>{" "}
        {t("These figures are projections. Once the system is running, its meter readings will replace them on this page.")}
      </p>

      <fieldset className="m-0 flex flex-wrap items-center gap-3 border-0 p-0">
        <legend className="mb-2 p-0 text-sm font-semibold">
          {t("Solar share of yearly electricity (target {target})", { target: TARGET_TEXT })}
        </legend>
        {scenarios.map((s, i) => (
          <label
            key={s.coveragePercent}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-4 text-[15px] ${
              i === selected ? "border-primary bg-primary-tint font-semibold" : "border-field bg-surface"
            }`}
          >
            <input
              type="radio"
              name="solar-share"
              className="size-[18px] accent-primary"
              checked={i === selected}
              onChange={() => setSelected(i)}
            />
            {s.coveragePercent}%
          </label>
        ))}
      </fieldset>

      <div aria-live="polite">
        <KpiGrid>
          <KpiCard
            label={t("Solar energy generated a year")}
            value={formatGwh(shown.generatedKWh)}
            detail={`${formatNumber(shown.generatedKWh)} kWh`}
            emphasis
          />
          <KpiCard
            label={t("Grid bill avoided a year")}
            value={formatRM(shown.gridBillAvoidedRM, { compact: true })}
            detail={t("At the average tariff, before paying for the solar power")}
          />
          <KpiCard
            label={t("Estimated net saving a year under SARE")}
            value={formatRM(shown.netSavingRM, { compact: true })}
            detail={t("Assumes solar costs {rm}/kWh; no provider has quoted yet", {
              rm: formatRM(solarPriceRM, { decimals: 3 }),
            })}
          />
          <KpiCard
            label={t("Emissions avoided a year")}
            value={`${formatNumber(shown.avoidedTCO2e)} tCO₂e`}
            detail={`${formatNumber(shown.avoidedTCO2e * 1000)} kg CO₂e`}
          />
        </KpiGrid>
      </div>

      <p className="m-0 rounded-card border border-border bg-medium-tint px-5 py-4 text-sm text-ink">
        <strong>{t("The RM figures are estimates.")}</strong>{" "}
        {t(
          "They value each solar kWh at the average tariff, which includes capacity and network charges that solar may not reduce. The net saving could be much smaller, or a loss, depending on BSI's TNB bill and the provider's price.",
        )}
      </p>

      <CardSection
        title={t("Generation by month")}
        description={t("At a {percent}% yearly share, {n} of {total} months reach the {target} target", {
          percent: shown.coveragePercent,
          n: onTarget,
          total: shown.months.length,
          target: TARGET_TEXT,
        })}
      >
        <MonthlySolarChart months={shown.months} />
      </CardSection>

      <CardSection
        title={t("The {target} target range", { target: TARGET_TEXT })}
        description={t("A year at {site}, based on {kwh} kWh for {year}, partly estimated", {
          site: siteName,
          kwh: formatNumber(consumptionKWh),
          year,
        })}
      >
        <DataTable
          caption={t("Yearly solar savings across the target range")}
          columns={scenarioColumns(i18n)}
          rows={scenarios}
          rowKey={(s) => String(s.coveragePercent)}
          minWidth={720}
        />
      </CardSection>

      <CardSection
        title={t("Solar by month")}
        description={t("At a {percent}% yearly share. Rows are rounded, so they may not add up exactly to the year.", {
          percent: shown.coveragePercent,
        })}
      >
        <DataTable
          caption={t("Solar by month")}
          columns={monthColumns(i18n)}
          rows={shown.months}
          rowKey={(m) => String(m.month)}
          minWidth={900}
        />
      </CardSection>

      <CardSection title={t("How these figures are made")}>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          <li>
            <strong>{t("Grid bill avoided:")}</strong>{" "}
            {t(
              "solar kWh × RM {tariff}/kWh ({source}). This is the average tariff, so it includes capacity and network charges. Solar may not reduce those in step with its kWh, so the bill avoided could be lower.",
              { tariff: formatFactorValue(electricityTariff.value), source: tx(electricityTariff.source) },
            )}
          </li>
          <li>
            <strong>{t("Net saving:")}</strong>{" "}
            {t(
              "under a Supply Agreement for Renewable Energy (SARE) there is no upfront cost, but MOHA pays for each solar kWh. The saving is the price difference, taken as {share} of the grid tariff ({source}). That implies a solar price of {rm}/kWh. This is a demo value: the real rate depends on the provider's offer.",
              {
                share: formatShare(sareDiscount.value),
                source: tx(sareDiscount.source),
                rm: formatRM(solarPriceRM, { decimals: 3 }),
              },
            )}
          </li>
          <li>
            <strong>{t("Emissions avoided:")}</strong> {t("solar kWh")} × {formatFactorValue(gridEmissionFactor.value)}{" "}
            {gridEmissionFactor.unit} ({tx(gridEmissionFactor.source)}).
          </li>
          <li>
            <strong>{t("Electricity use:")}</strong>{" "}
            {t(
              "January to August {year} are from the ICQS electricity report; September to December are estimated from the June–August average.",
              { year },
            )}
          </li>
          <li>
            <strong>{t("Months:")}</strong>{" "}
            {t("the yearly total is spread by average sunshine in {place} ({source}).", {
              place: irradiance.location,
              source: tx(irradiance.source),
            })}
          </li>
          <li>
            <strong>{t("System size:")}</strong> {formatNumber(specificYield.value)} {tx(specificYield.unit)} (
            {tx(specificYield.source)}).
          </li>
        </ul>
      </CardSection>

      <CardSection title={t("To confirm in the feasibility study")}>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          <li>{t("BSI's TNB tariff, and which charges on its bill solar would reduce.")}</li>
          <li>{t("The provider's price for each solar kWh.")}</li>
          <li>
            {t("Whether the roofs and car parks have room for {size} MWp of panels.", {
              size: formatNumber(shown.capacityMWp, 1),
            })}
          </li>
          <li>
            {t(
              "The SARE size limit. JKR's 2019 briefing caps a system at 75% of the building's maximum demand. That figure is not in this app; the average load is about {load} MW.",
              { load: formatNumber(consumptionKWh / HOURS_PER_YEAR / 1000, 1) },
            )}
          </li>
          <li>{t("How much midday output the building can use. These figures count all of it as used on site.")}</li>
        </ul>
      </CardSection>
    </>
  );
}
