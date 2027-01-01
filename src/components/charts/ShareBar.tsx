import { useI18n } from "#i18n";
import { formatRM, formatShare } from "@/domain/format";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { cssPercent, shareBarSummary } from "./chartModel";
import { ShowData } from "./ShowData";
import type { ShareBarProps, ShareSegment } from "./types";

// The stacked share bar from mockup/index.html, "Complexes by utility burden"
// (GI-18). Plain HTML, no chart library: a Server Component. The legend and
// the table print the same `formatShare` text, so they never disagree.

/** Fills for the named segments in order; the "other" segment is always grey. */
const FILLS = ["bg-signal", "bg-chart-2", "bg-chart-3"] as const;
const OTHER_FILL = "bg-chart-other border border-chart-other-border";

function fillFor(segment: ShareSegment, index: number): string {
  return segment.isOther ? OTHER_FILL : FILLS[index % FILLS.length];
}

export function ShareBar({ title, segments, summary }: ShareBarProps) {
  const i18n = useI18n();
  const { t } = i18n;
  // "Other" last, whatever order the caller gave.
  const ordered = [...segments.filter((s) => !s.isOther), ...segments.filter((s) => s.isOther)];
  const hasAmounts = ordered.some((s) => s.amountRM !== undefined);

  const columns: Column<ShareSegment>[] = [
    { key: "label", header: t("Segment"), cell: (s) => s.label, rowHeader: true },
    { key: "share", header: t("Share"), cell: (s) => formatShare(s.share), numeric: true },
    ...(hasAmounts
      ? [{ key: "amount", header: t("Amount"), cell: (s: ShareSegment) => formatRM(s.amountRM), numeric: true }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div
          role="img"
          aria-label={summary ?? shareBarSummary(title, ordered, i18n)}
          className="flex h-7 overflow-hidden rounded-md bg-divider"
        >
          {ordered.map((s, i) => (
            <div key={s.id} className={`tube tube-fill ${fillFor(s, i)}`} style={{ width: cssPercent(s.share) }} />
          ))}
        </div>
        <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-[13px] text-ink-soft" aria-hidden="true">
          {ordered.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-[2px] ${fillFor(s, i)}`} />
              {s.label} {formatShare(s.share)}
            </li>
          ))}
        </ul>
      </div>
      <ShowData>
        <DataTable caption={title} columns={columns} rows={ordered} rowKey={(s) => s.id} minWidth={0} />
      </ShowData>
    </div>
  );
}
