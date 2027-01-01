import { useI18n } from "#i18n";
import { formatNumber, unitLabel } from "@/domain/format";
import { toMs } from "@/domain/time";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { bandLabelAt, bandRanges, lineChartSummary, timeTicks, toPlotPoints, valueTicks } from "./chartModel";
import { LinePlot } from "./LinePlot";
import { ShowData } from "./ShowData";
import type { ActualVsBaselineChartProps, SeriesPoint } from "./types";

// Actual vs baseline over time (GI-18), as in mockup/complex.html (shaded
// anomaly bands) and mockup/anomaly.html (shaded excess and an onset marker).
// A Server Component: the summary, legend and table render on the server; only
// the plot (LinePlot) runs in the browser, sized to its container.

const DEFAULT_HEIGHT = 300;
/** Past this height the data table scrolls under a sticky header (14 days of hours is 336 rows). */
const TABLE_MAX_HEIGHT = 360;

/** "Actual (kWh)": the table header is upper-case, but a unit keeps its own case. */
function withUnit(label: string, unit: string) {
  return (
    <>
      {label} <span className="normal-case">({unit})</span>
    </>
  );
}

function LegendSwatch({ kind }: { kind: "solid" | "dashed" | "fill" }) {
  if (kind === "solid") return <span className="h-[3px] w-5 bg-signal" />;
  if (kind === "dashed") return <span className="h-0 w-5 border-t-2 border-dashed border-chart-baseline" />;
  return <span className="size-3.5 border border-chart-excess-border bg-chart-excess" />;
}

export function ActualVsBaselineChart({
  title,
  unit,
  points,
  bands = [],
  showExcess = false,
  onset,
  actualLabel: givenActualLabel,
  expectedLabel: givenExpectedLabel,
  bandLabel: givenBandLabel,
  ticks = { kind: "days" },
  height = DEFAULT_HEIGHT,
  summary,
}: ActualVsBaselineChartProps) {
  const i18n = useI18n();
  const { t, formatShortDateTime } = i18n;
  const actualLabel = givenActualLabel ?? t("Actual");
  const expectedLabel = givenExpectedLabel ?? t("Baseline");
  const bandLabel = givenBandLabel ?? t("Anomaly periods");
  const unitText = unitLabel(unit);
  const shownBands = bandRanges(bands, points);
  const ariaLabel =
    summary ?? lineChartSummary({ title, points, bands, onset, actualLabel, expectedLabel, bandLabel }, i18n);

  const columns: Column<SeriesPoint>[] = [
    {
      key: "time",
      header: t("Time"),
      cell: (p) => <span className="whitespace-nowrap">{formatShortDateTime(p.timestamp)}</span>,
      rowHeader: true,
    },
    { key: "actual", header: withUnit(actualLabel, unitText), cell: (p) => formatNumber(p.actual), numeric: true },
    { key: "expected", header: withUnit(expectedLabel, unitText), cell: (p) => formatNumber(p.expected), numeric: true },
    ...(shownBands.length > 0
      ? [{ key: "band", header: bandLabel, cell: (p: SeriesPoint) => bandLabelAt(p.timestamp, bands) }]
      : []),
  ];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[13px] text-ink-soft" aria-hidden="true">
        <li className="flex items-center gap-2">
          <LegendSwatch kind="solid" />
          {actualLabel}
        </li>
        <li className="flex items-center gap-2">
          <LegendSwatch kind="dashed" />
          {expectedLabel}
        </li>
        {showExcess ? (
          <li className="flex items-center gap-2">
            <LegendSwatch kind="fill" />
            {t("Excess")}
          </li>
        ) : null}
        {shownBands.length > 0 ? (
          <li className="flex items-center gap-2">
            <LegendSwatch kind="fill" />
            {bandLabel}
          </li>
        ) : null}
        {onset ? (
          <li className="flex items-center gap-2">
            <span className="h-3.5 w-0 border-l-2 border-dashed border-chart-onset" />
            {onset.label} {formatShortDateTime(onset.at)}
          </li>
        ) : null}
      </ul>

      <div role="img" aria-label={ariaLabel} className="plot-trace min-w-0" style={{ height }}>
        {points.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-control bg-page text-sm text-muted">
            {t("No data for this period.")}
          </div>
        ) : (
          <LinePlot
            data={toPlotPoints(points)}
            ticks={timeTicks(points, ticks)}
            yTicks={valueTicks(points)}
            tickKind={ticks}
            bands={shownBands}
            onset={onset ? { t: toMs(onset.at), label: onset.label } : null}
            showExcess={showExcess}
            unit={unitText}
            actualLabel={actualLabel}
            expectedLabel={expectedLabel}
            height={height}
          />
        )}
      </div>

      <ShowData>
        <DataTable
          caption={t("{title}: {actual} and {expected} by hour", {
            title,
            actual: actualLabel.toLowerCase(),
            expected: expectedLabel.toLowerCase(),
          })}
          columns={columns}
          rows={points}
          rowKey={(p) => p.timestamp}
          minWidth={0}
          maxHeight={TABLE_MAX_HEIGHT}
          empty={t("No data for this period.")}
        />
      </ShowData>
    </div>
  );
}
