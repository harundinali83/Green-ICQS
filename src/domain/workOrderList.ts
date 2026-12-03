import type { WorkOrderStatus } from "./enums";
import { localDate, type Instant } from "./time";

// Flags on the work-orders list (GI-23). Pure: "now" is the demo clock, passed
// in by the service, so the list shows the same flags on any day.
//
// Rules agreed for GI-23 on 3 Dec 2026 (the decision date, not the demo clock):
// - "New": created on the same Kuala Lumpur calendar day as `now`.
// - "Overdue": an Open or In progress order whose due date is before today
//   (KL date of `now`). Due today is not overdue; a resolved order never is;
//   an order with no due date never is.

/** Longest search text the list uses; anything after it is ignored. */
export const WORK_ORDER_SEARCH_MAX_LENGTH = 100;

/** True when the order was created on the local day of `now`. */
export function isNewWorkOrder(createdAt: Instant, now: Instant): boolean {
  return localDate(createdAt) === localDate(now);
}

/** True when an Open or In progress order's due date (YYYY-MM-DD) is before today. */
export function isOverdue(dueDate: string | null, status: WorkOrderStatus, now: Instant): boolean {
  if (dueDate === null || status === "Resolved") return false;
  return dueDate < localDate(now);
}
