import { describe, expect, it } from "vitest";
import { isNewWorkOrder, isOverdue } from "@/domain/workOrderList";

// GI-23: the "New" and "Overdue" flags on the work-orders list.

const NOW = "2026-12-02T23:59:59+08:00";

describe("isNewWorkOrder", () => {
  it("is new on the demo clock's local day", () => {
    expect(isNewWorkOrder("2026-12-02T00:00:00+08:00", NOW)).toBe(true);
    expect(isNewWorkOrder("2026-12-02T09:12:00+08:00", NOW)).toBe(true);
  });

  it("is not new the day before, in local time", () => {
    expect(isNewWorkOrder("2026-12-01T23:59:59+08:00", NOW)).toBe(false);
    // 1 Dec 16:30 UTC is 2 Dec 00:30 in Kuala Lumpur.
    expect(isNewWorkOrder("2026-12-01T16:30:00Z", NOW)).toBe(true);
    expect(isNewWorkOrder("2026-11-29T08:40:00+08:00", NOW)).toBe(false);
  });
});

describe("isOverdue", () => {
  it("is overdue when an active order's due date is before today", () => {
    expect(isOverdue("2026-12-01", "Open", NOW)).toBe(true);
    expect(isOverdue("2026-12-01", "InProgress", NOW)).toBe(true);
  });

  it("is not overdue when due today or later", () => {
    expect(isOverdue("2026-12-02", "Open", NOW)).toBe(false);
    expect(isOverdue("2026-12-05", "InProgress", NOW)).toBe(false);
  });

  it("is never overdue when resolved or with no due date", () => {
    expect(isOverdue("2026-10-30", "Resolved", NOW)).toBe(false);
    expect(isOverdue(null, "Open", NOW)).toBe(false);
  });
});
