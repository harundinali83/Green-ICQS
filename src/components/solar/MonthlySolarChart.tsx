import { useI18n } from "#i18n";
import { valueAxis } from "@/components/charts/chartModel";
import { SOLAR_TARGET } from "@/domain/factors";
import { formatKwh, formatNumber, formatPercent } from "@/domain/format";
import type { SolarMonth } from "@/domain/solar";

// Solar generated each month against that month's 25–35% target (GI-36). Plain
// HTML like MonthlyEmissionsChart; the monthly table holds the same figures.

const { lowerPercent, upperPercent } = SOLAR_TARGET;

export function MonthlySolarChart({ months }: { months: readonly SolarMonth[] }) {
  const { t: translate, formatMonth } = useI18n();
  const upper = (m: SolarMonth) => (m.consumptionKWh * upperPercent) / 100;
  const lower = (m: SolarMonth) => (m.consumptionKWh * lowerPercent) / 100;
  const ticks = valueAxis(Math.max(...months.flatMap((m) => [m.generatedKWh, upper(m)])) / 1000);
  const top = ticks[ticks.length - 1] * 1000;
  const height = (kWh: number) => `${(kWh / top) * 100}%`;
  const summary = translate(
    "Columns of projected solar generation by month against the {target} target. {list}. The same figures are in the Solar by month table.",
    {
      target: `${lowerPercent}–${upperPercent}%`,
      list: months
        .map((m) => `${formatMonth(m.month)} ${formatKwh(m.generatedKWh)}, ${formatPercent(m.coveragePercent)}`)
        .join("; "),
    },
  );

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-[13px] text-ink-soft">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-sm bg-primary" />
          {translate("Solar generated (MWh)")}
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3 w-4 border-y-2 border-dashed border-primary bg-primary-tint" />
          {translate("Target: {target} of the month's use", { target: `${lowerPercent}–${upperPercent}%` })}
        </li>
      </ul>
      <div role="img" aria-label={summary} className="flex gap-2 pt-3 text-xs text-muted tabular-nums">
        <div className="relative h-60 w-10 shrink-0">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: height(t * 1000) }}>
              {formatNumber(t)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-60">
            {ticks.map((t) => (
              <div
                key={t}
                className={`absolute inset-x-0 border-t ${t === 0 ? "border-chart-axis" : "border-divider"}`}
                style={{ bottom: height(t * 1000) }}
              />
            ))}
            <div className="absolute inset-0 flex">
              {months.map((m) => (
                <div key={m.month} className="group relative flex flex-1 items-end justify-center">
                  <div
                    className="absolute inset-x-0 border-y-2 border-dashed border-primary bg-primary-tint"
                    style={{ bottom: height(lower(m)), height: height(upper(m) - lower(m)) }}
                  />
                  <div className="relative w-1/2 max-w-9 rounded-t bg-primary" style={{ height: height(m.generatedKWh) }} />
                  <div
                    className={`pointer-events-none absolute top-0 z-10 hidden w-max flex-col gap-0.5 rounded-control border border-border bg-surface px-3 py-2 text-xs shadow-toast group-hover:flex ${m.month < 6 ? "left-0" : "right-0"}`}
                  >
                    <strong>{formatMonth(m.month)}</strong>
                    <span>{formatKwh(m.generatedKWh)}</span>
                    <span>{translate("{share} of use", { share: formatPercent(m.coveragePercent) })}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex">
            {months.map((m, i) => (
              <span key={m.month} className={`flex-1 text-center text-[11px] sm:text-xs ${i % 2 === 1 ? "max-sm:invisible" : ""}`}>
                {formatMonth(m.month)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
