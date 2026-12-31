import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { MONTHS_PER_YEAR, type EnergyCarbon, type EnergyMonth, type EnergyOverview } from "@/domain/energy";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatGwh, formatMonth, formatNumber, formatShare } from "@/domain/format";
import { formatFactorValue } from "@/domain/savings";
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

function summaryRows({ pilot, portfolio }: EnergyOverview): SummaryRow[] {
  return [
    { id: pilot.id, name: pilot.name, kWh: pilot.kWh, tCO2e: pilot.tCO2e, share: pilot.shareOfPortfolio },
    { id: "portfolio", name: `All ${portfolio.complexCount} ICQS complexes`, kWh: portfolio.kWh, tCO2e: portfolio.tCO2e, share: 1 },
  ];
}

export function EnergyScreen({ energy }: { energy: EnergyOverview }) {
  const { year, pilot, portfolio, months } = energy;
  const factorText = `${formatFactorValue(FACTOR.value)} ${FACTOR.unit}`;

  const summaryColumns: Column<SummaryRow>[] = [
    { key: "name", header: "Complex", rowHeader: true, cell: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "kwh", header: "kWh", numeric: true, cell: (r) => formatNumber(r.kWh) },
    { key: "co2", header: "tCO₂e", numeric: true, cell: (r) => formatNumber(r.tCO2e, 1) },
    { key: "share", header: `Share of all ${portfolio.complexCount}`, numeric: true, cell: (r) => formatShare(r.share) },
  ];

  const monthColumns: Column<EnergyMonth>[] = [
    { key: "month", header: "Month", rowHeader: true, cell: (m) => <span className="font-semibold">{formatMonth(m.month)}</span> },
    { key: "kwh", header: "kWh", numeric: true, cell: (m) => formatNumber(m.kWh) },
    { key: "co2", header: "tCO₂e", numeric: true, cell: (m) => formatNumber(m.tCO2e, 1) },
  ];

  return (
    <>
      <PageHeading
        title="Energy & carbon"
        description={`Monthly energy consumption of ${pilot.name}, ${year}, and the emissions it causes`}
        sources={["baseline"]}
      />

      <KpiGrid>
        <KpiCard label={`Energy consumption, ${year}`} value={formatGwh(pilot.kWh)} detail={`${formatNumber(pilot.kWh)} kWh`} />
        <KpiCard label={`Emissions, ${year}`} value={`${formatNumber(pilot.tCO2e)} tCO₂e`} detail={`at ${factorText}`} />
        <KpiCard
          label="Monthly average"
          value={formatGwh(pilot.kWh / MONTHS_PER_YEAR)}
          detail={`${formatNumber(pilot.tCO2e / MONTHS_PER_YEAR)} tCO₂e a month`}
        />
        <KpiCard
          label="Share of ICQS electricity"
          value={formatShare(pilot.shareOfPortfolio)}
          detail={`of all ${portfolio.complexCount} complexes`}
        />
      </KpiGrid>

      <CardSection title="Emissions by month" description={`tCO₂e from electricity, ${pilot.name}`}>
        <MonthlyEmissionsChart energy={energy} />
      </CardSection>

      <CardSection title="Compared with all ICQS complexes" description={`Energy consumption and emissions, ${year}, at ${factorText}`}>
        <DataTable
          caption="Energy consumption and emissions compared with all ICQS complexes"
          columns={summaryColumns}
          rows={summaryRows(energy)}
          rowKey={(r) => r.id}
          minWidth={0}
        />
      </CardSection>

      <CarbonCalculator presets={[{ id: pilot.id, label: `${pilot.shortName}, ${year}`, kWh: Math.round(pilot.kWh) }]} />

      <CardSection title="Monthly energy consumption" description={`${pilot.name}, ${year}`}>
        <DataTable
          caption="Monthly energy consumption and emissions"
          columns={monthColumns}
          rows={months}
          rowKey={(m) => String(m.month)}
          minWidth={0}
        />
      </CardSection>

      <CardSection title="How these figures are made">
        <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-soft">
          <li>
            <strong>Emission factor:</strong> {factorText} ({FACTOR.source}).
          </li>
          <li>Electricity only. Water, fuel and refrigerants are not counted.</li>
        </ul>
      </CardSection>
    </>
  );
}
