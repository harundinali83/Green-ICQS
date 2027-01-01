import { useI18n } from "#i18n";
import { valueAxis } from "@/components/charts/chartModel";
import type { EnergyMonth, EnergyOverview } from "@/domain/energy";
import { formatNumber, formatTco2e } from "@/domain/format";

// The pilot site's emissions by month (GI-33). Plain HTML like ShareBar, so it
// is a Server Component. Hovering a month shows its figure, and the monthly
// table on the same page is the accessible version of the data.

function MonthTooltip({ month }: { month: EnergyMonth }) {
  const { formatMonth } = useI18n();
  // The last months open to the left, so the card stays on the page.
  const side = month.month < 6 ? "left-0" : "right-0";
  return (
    <div
      className={`pointer-events-none absolute top-0 z-10 hidden w-max flex-col gap-0.5 rounded-control border border-border bg-surface px-3 py-2 text-xs shadow-toast group-hover:flex ${side}`}
    >
      <strong>{formatMonth(month.month)}</strong>
      <span>{formatTco2e(month.tCO2e)}</span>
    </div>
  );
}

export function MonthlyEmissionsChart({ energy }: { energy: EnergyOverview }) {
  const { t, formatMonth } = useI18n();
  const { months, pilot, year } = energy;
  const ticks = valueAxis(Math.max(...months.map((m) => m.tCO2e)));
  const top = ticks[ticks.length - 1];
  const summary = t(
    "Columns of monthly emissions of {site} in {year}. {list}. The same figures are in the Monthly energy consumption table.",
    {
      site: pilot.name,
      year,
      list: months.map((m) => `${formatMonth(m.month)} ${formatNumber(m.tCO2e)} tCO₂e`).join(", "),
    },
  );

  return (
    <div role="img" aria-label={summary} className="flex gap-2 pt-3 text-xs text-muted tabular-nums">
      <div className="relative h-60 w-10 shrink-0">
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>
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
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex">
            {months.map((m) => (
              <div key={m.month} className="group relative flex flex-1 items-end justify-center hover:bg-page/60">
                <div className="w-3/5 max-w-10 rounded-t bg-primary" style={{ height: `${(m.tCO2e / top) * 100}%` }} />
                <MonthTooltip month={m} />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1.5 flex">
          {/* On a phone only every other month is labelled, so the names don't run together. */}
          {months.map((m, i) => (
            <span key={m.month} className={`flex-1 text-center text-[11px] sm:text-xs ${i % 2 === 1 ? "max-sm:invisible" : ""}`}>
              {formatMonth(m.month)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
