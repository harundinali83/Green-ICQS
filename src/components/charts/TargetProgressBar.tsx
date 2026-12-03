import { formatRMMillions, formatShare } from "@/domain/format";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { cssPercent, targetProgressSummary } from "./chartModel";
import { ShowData } from "./ShowData";
import type { TargetProgressBarProps } from "./types";

// Progress toward the annual target, from mockup/report.html (GI-18). The bar
// runs from RM 0 to the upper target; the band from the lower to the upper
// target is shaded with a dashed edge; the run-rate fills from the left. Every
// figure comes from `TargetProgress` (src/domain/savings.ts). Server Component.

interface Row {
  id: string;
  label: string;
  value: string;
}

const columns: Column<Row>[] = [
  { key: "label", header: "Measure", cell: (r) => r.label, rowHeader: true },
  { key: "value", header: "Value", cell: (r) => r.value, numeric: true },
];

export function TargetProgressBar({ progress, summary }: TargetProgressBarProps) {
  const lower = cssPercent(progress.lowerTargetPosition);
  const rows: Row[] = [
    { id: "run-rate", label: "Annualised run-rate", value: `${formatRMMillions(progress.runRateRMPerYear, 2)} / yr` },
    { id: "lower", label: "Lower target", value: `${formatRMMillions(progress.lowerTargetRM)} / yr` },
    { id: "upper", label: "Upper target", value: `${formatRMMillions(progress.upperTargetRM)} / yr` },
    { id: "share", label: "Share of the lower target", value: formatShare(progress.shareOfLowerTarget) },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div
          role="img"
          aria-label={summary ?? targetProgressSummary(progress)}
          className="relative h-9 overflow-hidden rounded-control bg-divider"
        >
          <div
            className="absolute inset-y-0 right-0 border-l-2 border-dashed border-primary bg-primary-tint"
            style={{ left: lower }}
          />
          <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: cssPercent(progress.barFill) }} />
        </div>
        <div className="relative h-[18px] text-xs text-muted" aria-hidden="true">
          <span className="absolute left-0">{formatRMMillions(0)}</span>
          {/* Centred under the dashed edge as in the mockup; on a phone it ends at the
              edge instead, so it never runs into the upper-target label. */}
          <span
            className="absolute -translate-x-full whitespace-nowrap pr-1 sm:-translate-x-1/2 sm:pr-0"
            style={{ left: lower }}
          >
            {formatRMMillions(progress.lowerTargetRM)}
          </span>
          <span className="absolute right-0">{formatRMMillions(progress.upperTargetRM)}</span>
        </div>
      </div>
      <ShowData>
        <DataTable caption="Progress toward the annual target" columns={columns} rows={rows} rowKey={(r) => r.id} minWidth={0} />
      </ShowData>
    </div>
  );
}
