import { CardSection, KpiCard, KpiGrid } from "@/components/ui/Card";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeading } from "@/components/ui/PageHeading";
import { MONTHS_PER_YEAR, type EnergyCarbon, type EnergyMonth, type EnergyOverview } from "@/domain/energy";
import { DEMO_FACTORS } from "@/domain/factors";
import { formatGwh, formatMonth, formatNumber, formatShare } from "@/domain/format";
import { formatFactorValue } from "@/domain/savings";
import { CarbonCalculator } from "./CarbonCalculator";
import { MonthlyEmissionsChart } from "./MonthlyEmissionsChart";

// Monthly electricity and carbon of the pilot complexes (GI-33). Presentational:
// every figure comes from `getEnergyOverview`; the calculator runs in the
// browser on the same domain functions.

const FACTOR = DEMO_FACTORS.gridEmissionFactor;

interface SummaryRow extends EnergyCarbon {
  id: string;
  name: string;
  share: number;
  total?: boolean;
}

/** kWh with the tonnes under it. */
function Amount({ value, strong }: { value: EnergyCarbon; strong?: boolean }) {
  return (
    <span className={strong ? "font-semibold" : undefined}>
      {formatNumber(value.kWh)} kWh
      <span className="block text-[13px] font-normal text-muted">{formatNumber(value.tCO2e, 1)} tCO₂e</span>
    </span>
  );
}

function summaryRows({ complexes, pilot, portfolio }: EnergyOverview): SummaryRow[] {
  return [
    ...complexes.map((c) => ({ id: c.id, name: c.name, kWh: c.kWh, tCO2e: c.tCO2e, share: c.shareOfPortfolio })),
    { id: "pilot", name: `${complexes.length} pilot complexes`, kWh: pilot.kWh, tCO2e: pilot.tCO2e, share: pilot.shareOfPortfolio, total: true },
    { id: "portfolio", name: `All ${portfolio.complexCount} ICQS complexes`, kWh: portfolio.kWh, tCO2e: portfolio.tCO2e, share: 1, total: true },
  ];
}

export function EnergyScreen({ energy }: { energy: EnergyOverview }) {
  const { year, complexes, pilot, portfolio, months } = energy;
  const factorText = `${formatFactorValue(FACTOR.value)} ${FACTOR.unit}`;
  const weight = (r: SummaryRow) => (r.total ? "font-semibold" : undefined);

  const summaryColumns: Column<SummaryRow>[] = [
    { key: "name", header: "Complex", rowHeader: true, cell: (r) => <span className="font-semibold">{r.name}</span> },
    { key: "kwh", header: "kWh", numeric: true, cell: (r) => <span className={weight(r)}>{formatNumber(r.kWh)}</span> },
    { key: "co2", header: "tCO₂e", numeric: true, cell: (r) => <span className={weight(r)}>{formatNumber(r.tCO2e, 1)}</span> },
    { key: "share", header: `Share of all ${portfolio.complexCount}`, numeric: true, cell: (r) => formatShare(r.share) },
  ];

  const monthColumns: Column<EnergyMonth>[] = [
    {
      key: "month",
      header: "Month",
      rowHeader: true,
      cell: (m) => <span className="font-semibold">{formatMonth(m.month)}</span>,
    },
    ...complexes.map(
      (c, i): Column<EnergyMonth> => ({
        key: c.id,
        header: c.shortName,
        numeric: true,
        cell: (m) => <Amount value={m.complexes[i]} />,
      }),
    ),
    { key: "total", header: "Pilot total", numeric: true, cell: (m) => <Amount value={m.total} strong /> },
  ];

  return (
    <>
      <PageHeading
        title="Energy & carbon"
        description={`Monthly energy consumption of the ${complexes.length} pilot complexes, ${year}, and the emissions it causes`}
        sources={["baseline"]}
      />

      <KpiGrid>
        <KpiCard label={`Energy consumption, ${year} (pilot)`} value={formatGwh(pilot.kWh)} detail={`${formatNumber(pilot.kWh)} kWh`} />
        <KpiCard label={`Emissions, ${year} (pilot)`} value={`${formatNumber(pilot.tCO2e)} tCO₂e`} detail={`at ${factorText}`} />
        <KpiCard
          label="Monthly average (pilot)"
          value={formatGwh(pilot.kWh / MONTHS_PER_YEAR)}
          detail={`${formatNumber(pilot.tCO2e / MONTHS_PER_YEAR)} tCO₂e a month`}
        />
        <KpiCard
          label="Share of ICQS electricity"
          value={formatShare(pilot.shareOfPortfolio)}
          detail={`${complexes.length} of ${portfolio.complexCount} complexes`}
        />
      </KpiGrid>

      <CardSection title="Emissions by month" description="tCO₂e from electricity, by complex">
        <MonthlyEmissionsChart energy={energy} />
      </CardSection>

      <CardSection title="By complex" description={`Energy consumption and emissions, ${year}, at ${factorText}`}>
        <DataTable
          caption="Energy consumption and emissions by complex"
          columns={summaryColumns}
          rows={summaryRows(energy)}
          rowKey={(r) => r.id}
        />
      </CardSection>

      <CarbonCalculator
        presets={complexes.map((c) => ({ id: c.id, label: `${c.shortName}, ${year}`, kWh: Math.round(c.kWh) }))}
      />

      <CardSection title="Monthly energy consumption" description="kWh, with tCO₂e underneath">
        <DataTable
          caption="Monthly energy consumption and emissions by complex"
          columns={monthColumns}
          rows={months}
          rowKey={(m) => String(m.month)}
          minWidth={760}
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
