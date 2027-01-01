import { useI18n } from "#i18n";
import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { MONTHS_PER_YEAR, type EnergyCarbon, type EnergyMonth, type EnergyOverview } from "@/domain/energy";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatGwh, formatNumber, formatShare } from "@/domain/format";
import { formatFactorValue } from "@/domain/savings";
import type { I18n } from "@/i18n/translator";
import { CarbonCalculator } from "./CarbonCalculator";
import { MonthlyEmissionsChart } from "./MonthlyEmissionsChart";

// Monthly electricity and carbon of the pilot site, Bangunan Sultan Iskandar
// (GI-33). Presentational: every figure comes from `getEnergyOverview`; the
// calculator runs in the browser on the same domain functions.

const FACTOR = DEMO_FACTORS.gridEmissionFactor;

interface SummaryRow extends EnergyCarbon {
  id: string;
  name: string;
  share: number;
}

function summaryRows({ pilot, portfolio }: EnergyOverview, { t }: I18n): SummaryRow[] {
  return [
    { id: pilot.id, name: pilot.name, kWh: pilot.kWh, tCO2e: pilot.tCO2e, share: pilot.shareOfPortfolio },
    { id: "portfolio", name: t("All {n} ICQS complexes", { n: portfolio.complexCount }), kWh: portfolio.kWh, tCO2e: portfolio.tCO2e, share: 1 },
  ];
}

export function EnergyScreen({ energy }: { energy: EnergyOverview }) {
  const i18n = useI18n();
  const { t, tx, formatMonth } = i18n;
  const { year, pilot, portfolio, months } = energy;
  const factorText = `${formatFactorValue(FACTOR.value)} ${FACTOR.unit}`;

  const summaryColumns: Column<SummaryRow>[] = [
    { key: "name", header: t("Complex"), rowHeader: true, cell: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "kwh", header: "kWh", numeric: true, cell: (r) => formatNumber(r.kWh) },
    { key: "co2", header: "tCO₂e", numeric: true, cell: (r) => formatNumber(r.tCO2e, 1) },
    { key: "share", header: t("Share of all {n}", { n: portfolio.complexCount }), numeric: true, cell: (r) => formatShare(r.share) },
  ];

  const monthColumns: Column<EnergyMonth>[] = [
    { key: "month", header: t("Month"), rowHeader: true, cell: (m) => <span className="font-semibold">{formatMonth(m.month)}</span> },
    { key: "kwh", header: "kWh", numeric: true, cell: (m) => formatNumber(m.kWh) },
    { key: "co2", header: "tCO₂e", numeric: true, cell: (m) => formatNumber(m.tCO2e, 1) },
  ];

  return (
    <>
      <PageHeading
        title={t("Energy & carbon")}
        description={t("Monthly energy consumption of {site}, {year}, and the emissions it causes", { site: pilot.name, year })}
        sources={["baseline"]}
      />

      <KpiGrid>
        <KpiCard label={t("Energy consumption, {year}", { year })} value={formatGwh(pilot.kWh)} detail={`${formatNumber(pilot.kWh)} kWh`} />
        <KpiCard label={t("Emissions, {year}", { year })} value={`${formatNumber(pilot.tCO2e)} tCO₂e`} detail={t("at {factor}", { factor: factorText })} />
        <KpiCard
          label={t("Monthly average")}
          value={formatGwh(pilot.kWh / MONTHS_PER_YEAR)}
          detail={t("{n} tCO₂e a month", { n: formatNumber(pilot.tCO2e / MONTHS_PER_YEAR) })}
        />
        <KpiCard
          label={t("Share of ICQS electricity")}
          value={formatShare(pilot.shareOfPortfolio)}
          detail={t("of all {n} complexes", { n: portfolio.complexCount })}
        />
      </KpiGrid>

      <CardSection title={t("Emissions by month")} description={t("tCO₂e from electricity, {site}", { site: pilot.name })}>
        <MonthlyEmissionsChart energy={energy} />
      </CardSection>

      <CardSection
        title={t("Compared with all ICQS complexes")}
        description={t("Energy consumption and emissions, {year}, at {factor}", { year, factor: factorText })}
      >
        <DataTable
          caption={t("Energy consumption and emissions compared with all ICQS complexes")}
          columns={summaryColumns}
          rows={summaryRows(energy, i18n)}
          rowKey={(r) => r.id}
          minWidth={0}
        />
      </CardSection>

      <CarbonCalculator presets={[{ id: pilot.id, label: `${pilot.shortName}, ${year}`, kWh: Math.round(pilot.kWh) }]} />

      <CardSection title={t("Monthly energy consumption")} description={`${pilot.name}, ${year}`}>
        <DataTable
          caption={t("Monthly energy consumption and emissions")}
          columns={monthColumns}
          rows={months}
          rowKey={(m) => String(m.month)}
          minWidth={0}
        />
      </CardSection>

      <CardSection title={t("How these figures are made")}>
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          <li>
            <strong>{t("Emission factor:")}</strong> {factorText} ({tx(FACTOR.source)}).
          </li>
          <li>{t("Electricity only. Water, fuel and refrigerants are not counted.")}</li>
        </ul>
      </CardSection>
    </>
  );
}
