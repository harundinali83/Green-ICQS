"use client";

import { useState } from "react";
import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { DEMO_FACTORS, SOLAR_FACTORS, SOLAR_TARGET } from "@/domain/factors";
import { formatGwh, formatMonth, formatNumber, formatPercent, formatRM, formatShare } from "@/domain/format";
import { formatFactorValue } from "@/domain/savings";
import type { SolarMonth, SolarProjection, TargetStatus } from "@/domain/solar";
import type { SolarOverview } from "@/server/solar";
import { MonthlySolarChart } from "./MonthlySolarChart";

// Solar monitoring for the pilot site (GI-36). The system is planned, not
// installed, so the page is labelled "Projected" and says so at the top. The server works out
// one projection per scenario; this only picks which one to show.

const TARGET_TEXT = `${SOLAR_TARGET.lowerPercent}–${SOLAR_TARGET.upperPercent}%`;
const HOURS_PER_YEAR = 8760;

const STATUS: Record<TargetStatus, { label: string; className: string }> = {
  below: { label: "Below target", className: "bg-medium-tint text-medium" },
  within: { label: "On target", className: "bg-success-tint text-success" },
  above: { label: "Above target", className: "bg-open-tint text-open" },
};

function TargetStatusBadge({ status }: { status: TargetStatus }) {
  const { label, className } = STATUS[status];
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${className}`}>{label}</span>
  );
}

const scenarioColumns: Column<SolarProjection>[] = [
  { key: "coverage", header: "Solar share", rowHeader: true, cell: (s) => <span className="font-semibold">{s.coveragePercent}%</span> },
  { key: "kwh", header: "kWh a year", numeric: true, cell: (s) => formatNumber(s.generatedKWh) },
  { key: "gross", header: "Grid bill avoided", numeric: true, cell: (s) => formatRM(s.gridBillAvoidedRM) },
  { key: "net", header: "Net saving (SARE)", numeric: true, cell: (s) => formatRM(s.netSavingRM) },
  { key: "co2", header: "tCO₂e avoided", numeric: true, cell: (s) => formatNumber(s.avoidedTCO2e, 1) },
  { key: "size", header: "System size", numeric: true, cell: (s) => `${formatNumber(s.capacityMWp, 1)} MWp` },
];

const monthColumns: Column<SolarMonth>[] = [
  { key: "month", header: "Month", rowHeader: true, cell: (m) => <span className="font-semibold">{formatMonth(m.month)}</span> },
  { key: "use", header: "Used (kWh)", numeric: true, cell: (m) => formatNumber(m.consumptionKWh) },
  { key: "solar", header: "Solar (kWh)", numeric: true, cell: (m) => formatNumber(m.generatedKWh) },
  { key: "share", header: "Solar share", numeric: true, cell: (m) => formatPercent(m.coveragePercent) },
  { key: "gross", header: "Grid bill avoided", numeric: true, cell: (m) => formatRM(m.gridBillAvoidedRM) },
  { key: "net", header: "Net saving (SARE)", numeric: true, cell: (m) => formatRM(m.netSavingRM) },
  { key: "co2", header: "tCO₂e avoided", numeric: true, cell: (m) => formatNumber(m.avoidedTCO2e, 1) },
  { key: "status", header: "Target", cell: (m) => <TargetStatusBadge status={m.status} /> },
];

export function SolarScreen({ solar }: { solar: SolarOverview }) {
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
        title="Solar"
        description={`What a solar system at ${siteName} could save, measured against its ${year} electricity use`}
        sources={["projected"]}
      />

      <p className="m-0 rounded-card border border-border bg-open-tint px-5 py-4 text-sm text-ink">
        <strong>Planned, not installed.</strong> These figures are projections. Once the system is running, its meter readings
        will replace them on this page.
      </p>

      <fieldset className="m-0 flex flex-wrap items-center gap-3 border-0 p-0">
        <legend className="mb-2 p-0 text-sm font-semibold">Solar share of yearly electricity (target {TARGET_TEXT})</legend>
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
            label="Solar energy generated a year"
            value={formatGwh(shown.generatedKWh)}
            detail={`${formatNumber(shown.generatedKWh)} kWh`}
            emphasis
          />
          <KpiCard
            label="Grid bill avoided a year"
            value={formatRM(shown.gridBillAvoidedRM, { compact: true })}
            detail="At the average tariff, before paying for the solar power"
          />
          <KpiCard
            label="Estimated net saving a year under SARE"
            value={formatRM(shown.netSavingRM, { compact: true })}
            detail={`Assumes solar costs ${formatRM(solarPriceRM, { decimals: 3 })}/kWh; no provider has quoted yet`}
          />
          <KpiCard
            label="Emissions avoided a year"
            value={`${formatNumber(shown.avoidedTCO2e)} tCO₂e`}
            detail={`${formatNumber(shown.avoidedTCO2e * 1000)} kg CO₂e`}
          />
        </KpiGrid>
      </div>

      <p className="m-0 rounded-card border border-border bg-medium-tint px-5 py-4 text-sm text-ink">
        <strong>The RM figures are estimates.</strong> They value each solar kWh at the average tariff, which includes capacity
        and network charges that solar may not reduce. The net saving could be much smaller, or a loss, depending on BSI&apos;s
        TNB bill and the provider&apos;s price.
      </p>

      <CardSection
        title="Generation by month"
        description={`At a ${shown.coveragePercent}% yearly share, ${onTarget} of ${shown.months.length} months reach the ${TARGET_TEXT} target`}
      >
        <MonthlySolarChart months={shown.months} />
      </CardSection>

      <CardSection title={`The ${TARGET_TEXT} target range`} description={`A year at ${siteName}, based on ${formatNumber(consumptionKWh)} kWh for ${year}, partly estimated`}>
        <DataTable
          caption="Yearly solar savings across the target range"
          columns={scenarioColumns}
          rows={scenarios}
          rowKey={(s) => String(s.coveragePercent)}
          minWidth={720}
        />
      </CardSection>

      <CardSection
        title="Solar by month"
        description={`At a ${shown.coveragePercent}% yearly share. Rows are rounded, so they may not add up exactly to the year.`}
      >
        <DataTable
          caption="Solar by month"
          columns={monthColumns}
          rows={shown.months}
          rowKey={(m) => String(m.month)}
          minWidth={900}
        />
      </CardSection>

      <CardSection title="How these figures are made">
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          <li>
            <strong>Grid bill avoided:</strong> solar kWh × RM {formatFactorValue(electricityTariff.value)}/kWh ({electricityTariff.source}).
            This is the average tariff, so it includes capacity and network charges. Solar may not reduce those in step with its
            kWh, so the bill avoided could be lower.
          </li>
          <li>
            <strong>Net saving:</strong> under a Supply Agreement for Renewable Energy (SARE) there is no upfront cost, but MOHA
            pays for each solar kWh. The saving is the price difference, taken as {formatShare(sareDiscount.value)} of the grid
            tariff ({sareDiscount.source}). That implies a solar price of {formatRM(solarPriceRM, { decimals: 3 })}/kWh. This is a demo value: the real rate depends on the provider&apos;s offer.
          </li>
          <li>
            <strong>Emissions avoided:</strong> solar kWh × {formatFactorValue(gridEmissionFactor.value)} {gridEmissionFactor.unit} (
            {gridEmissionFactor.source}).
          </li>
          <li>
            <strong>Electricity use:</strong> January to August {year} are from the ICQS electricity report; September to December
            are estimated from the June–August average.
          </li>
          <li>
            <strong>Months:</strong> the yearly total is spread by average sunshine in {irradiance.location} ({irradiance.source}).
          </li>
          <li>
            <strong>System size:</strong> {formatNumber(specificYield.value)} {specificYield.unit} ({specificYield.source}).
          </li>
        </ul>
      </CardSection>

      <CardSection title="To confirm in the feasibility study">
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          <li>BSI&apos;s TNB tariff, and which charges on its bill solar would reduce.</li>
          <li>The provider&apos;s price for each solar kWh.</li>
          <li>Whether the roofs and car parks have room for {formatNumber(shown.capacityMWp, 1)} MWp of panels.</li>
          <li>
            The SARE size limit. JKR&apos;s 2019 briefing caps a system at 75% of the building&apos;s maximum demand. That figure is not
            in this app; the average load is about {formatNumber(consumptionKWh / HOURS_PER_YEAR / 1000, 1)} MW.
          </li>
          <li>How much midday output the building can use. These figures count all of it as used on site.</li>
        </ul>
      </CardSection>
    </>
  );
}
