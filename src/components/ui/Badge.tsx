import type { ReactNode } from "react";
import type { Severity, WorkOrderStatus } from "@/domain/enums";
import { SEVERITY_LABELS, STATUS_LABELS } from "./labels";

// Pills from the mockups (GI-17). The label is always written out, so
// severity and status never rely on colour alone. Every pair is ≥ 5.5:1.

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

/** "Critical", "High", …; `children` replaces the text, e.g. "1 Critical". */
export function SeverityBadge({ severity, children }: { severity: Severity; children?: ReactNode }) {
  return <span className={`${BASE} ${SEVERITY_CLASSES[severity]}`}>{children ?? SEVERITY_LABELS[severity]}</span>;
}

/** "Open", "In progress", "Resolved". */
export function StatusBadge({ status }: { status: WorkOrderStatus }) {
  return <span className={`${BASE} ${STATUS_CLASSES[status]}`}>{STATUS_LABELS[status]}</span>;
}
