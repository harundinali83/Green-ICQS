import type { ReactNode } from "react";
import { useI18n } from "#i18n";
import type { Severity, WorkOrderStatus } from "@/domain/enums";
import { DATA_SOURCE_LABELS, SEVERITY_LABELS, STATUS_LABELS, type DataSource } from "./labels";

// Severity and status pills from the mockups (GI-17), and the quieter
// data-source label (GI-35). The label is always written out, so nothing
// relies on colour alone. Every text pair is ≥ 5.5:1.

const BASE = "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold";

const SEVERITY_CLASSES = {
  critical: "bg-critical-tint text-critical",
  high: "bg-high-tint text-high",
  medium: "bg-medium-tint text-medium",
  low: "bg-low-tint text-low",
} as const satisfies Record<Severity, string>;

const STATUS_CLASSES = {
  Open: "bg-open-tint text-open",
  InProgress: "bg-medium-tint text-medium",
  Resolved: "bg-success-tint text-success",
} as const satisfies Record<WorkOrderStatus, string>;

const DATA_SOURCE_CLASSES = {
  baseline: "bg-open",
  reported: "bg-primary",
  synthetic: "border border-muted",
  projected: "border border-dashed border-primary",
} as const satisfies Record<DataSource, string>;

/**
 * "Demo baseline", "Reported", "Synthetic": where a figure comes from (GI-33).
 * A quiet note with a dot, not a pill, so it is never read as a severity.
 */
export function DataSourceBadge({ source }: { source: DataSource }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">
      <span aria-hidden="true" className={`size-[7px] rounded-full ${DATA_SOURCE_CLASSES[source]}`} />
      {t(DATA_SOURCE_LABELS[source])}
    </span>
  );
}

/** One badge per source, for a card or section that mixes them. */
export function DataSourceBadges({ sources }: { sources: readonly DataSource[] }) {
  const { t } = useI18n();
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      <span className="sr-only">{t("Data:")} </span>
      {sources.map((s) => (
        <DataSourceBadge key={s} source={s} />
      ))}
    </span>
  );
}

/** "Critical", "High", …; `children` replaces the text, e.g. "1 Critical". */
export function SeverityBadge({ severity, children }: { severity: Severity; children?: ReactNode }) {
  const { t } = useI18n();
  return <span className={`${BASE} ${SEVERITY_CLASSES[severity]}`}>{children ?? t(SEVERITY_LABELS[severity])}</span>;
}

/** "Open", "In progress", "Resolved". */
export function StatusBadge({ status }: { status: WorkOrderStatus }) {
  const { t } = useI18n();
  return <span className={`${BASE} ${STATUS_CLASSES[status]}`}>{t(STATUS_LABELS[status])}</span>;
}
