import type { Role, Severity, WorkOrderStatus } from "@/domain/enums";

// Display labels for the closed vocabularies (GI-17). The domain keeps its
// codes ("critical", "InProgress"); people read these.

export const SEVERITY_LABELS = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
} as const satisfies Record<Severity, string>;

export const STATUS_LABELS = {
  Open: "Open",
  InProgress: "In progress",
  Resolved: "Resolved",
} as const satisfies Record<WorkOrderStatus, string>;

/** The "Viewing as" options, as in the mockups. */
export const ROLE_OPTION_LABELS = {
  FacilityManager: "Facility Manager",
  MaintenanceLead: "Maintenance Lead",
  Reviewer: "Reviewer (read-only)",
} as const satisfies Record<Role, string>;
