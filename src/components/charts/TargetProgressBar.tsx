import { useI18n } from "#i18n";
import { formatShare } from "@/domain/format";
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

export function TargetProgressBar({ progress, summary }: TargetProgressBarProps) {
  const i18n = useI18n();
  const { t, formatRMMillions } = i18n;
  const perYear = (rm: string) => t("{rm} / yr", { rm });
  const columns: Column<Row>[] = [
    { key: "label", header: t("Measure"), cell: (r) => r.label, rowHeader: true },
    { key: "value", header: t("Value"), cell: (r) => r.value, numeric: true },
  ];
  const lower = cssPercent(progress.lowerTargetPosition);
  const rows: Row[] = [
    { id: "run-rate", label: t("Annualised run-rate"), value: perYear(formatRMMillions(progress.runRateRMPerYear, 2)) },
    { id: "lower", label: t("Lower target"), value: perYear(formatRMMillions(progress.lowerTargetRM)) },
    { id: "upper", label: t("Upper target"), value: perYear(formatRMMillions(progress.upperTargetRM)) },
    { id: "share", label: t("Share of the lower target"), value: formatShare(progress.shareOfLowerTarget) },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <div
          role="img"
          aria-label={summary ?? targetProgressSummary(progress, i18n)}
          className="relative h-9 overflow-hidden rounded-control bg-divider"
        >
          <div
            className="absolute inset-y-0 right-0 border-l-2 border-dashed border-gold bg-gold-tint"
            style={{ left: lower }}
          />
          <div className="absolute inset-y-0 left-0 bg-signal tube tube-fill" style={{ width: cssPercent(progress.barFill) }} />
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
        <DataTable caption={t("Progress toward the annual target")} columns={columns} rows={rows} rowKey={(r) => r.id} minWidth={0} />
      </ShowData>
    </div>
  );
}
