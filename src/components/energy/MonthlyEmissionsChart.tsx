import { valueAxis } from "@/components/charts/chartModel";
import type { EnergyMonth, EnergyOverview } from "@/domain/energy";
import { formatMonth, formatNumber, formatTco2e } from "@/domain/format";

// Stacked monthly emissions (GI-33). Plain HTML like ShareBar, so it is a
// Server Component. The complexes keep the colours of the overview's share
// bar. Hovering a month shows its figures, and the monthly table on the same page is the accessible version of the data.

const FILLS = ["bg-primary", "bg-chart-2", "bg-chart-3"] as const;

function MonthTooltip({ month, names }: { month: EnergyMonth; names: readonly string[] }) {
  // The last months open to the left, so the card stays on the page.
  const side = month.month < 6 ? "left-0" : "right-0";
  return (
    <div
      className={`pointer-events-none absolute top-0 z-10 hidden w-max flex-col gap-0.5 rounded-control border border-border bg-surface px-3 py-2 text-xs shadow-toast group-hover:flex ${side}`}
    >
      <strong>{formatMonth(month.month)}</strong>
      {month.complexes.map((c, i) => (
        <span key={c.id}>
          {names[i]}: {formatTco2e(c.tCO2e)}
        </span>
      ))}
      <span className="font-semibold">Pilot total: {formatTco2e(month.total.tCO2e)}</span>
    </div>
  );
}

export function MonthlyEmissionsChart({ energy }: { energy: EnergyOverview }) {
  const { months, complexes, year } = energy;
  const names = complexes.map((c) => c.shortName);
  const ticks = valueAxis(Math.max(...months.map((m) => m.total.tCO2e)));
  const top = ticks[ticks.length - 1];
  const summary =
    `Stacked columns of monthly emissions of the pilot complexes in ${year}. ` +
    months.map((m) => `${formatMonth(m.month)} ${formatNumber(m.total.tCO2e)} tCO₂e`).join(", ") +
    ". Figures by complex are in the Monthly energy consumption table.";

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-[13px] text-ink-soft" aria-hidden="true">
        {names.map((name, i) => (
          <li key={name} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-[2px] ${FILLS[i % FILLS.length]}`} />
            {name}
          </li>
        ))}
      </ul>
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
                  <div
                    className="flex w-3/5 max-w-10 flex-col-reverse gap-0.5 overflow-hidden rounded-t"
                    style={{ height: `${(m.total.tCO2e / top) * 100}%` }}
                  >
                    {m.complexes.map((c, i) => (
                      <div
                        key={c.id}
                        className={`min-h-0 basis-0 ${FILLS[i % FILLS.length]}`}
                        style={{ flexGrow: c.tCO2e }}
                      />
                    ))}
                  </div>
                  <MonthTooltip month={m} names={names} />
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
    </div>
  );
}
