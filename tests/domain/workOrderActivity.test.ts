import { describe, expect, it } from "vitest";
import type { Role } from "@/domain/enums";
import type { WorkOrderEvent, WorkOrderNote } from "@/domain/types";
import { buildActivity, buildStatusTimeline, statusActions, stepProgress } from "@/domain/workOrderActivity";

// GI-16: the pure helpers behind the checklist, the feed and the timeline.

const WO = "0be9f773-ef33-4a08-a561-96321945f044";
const label = (role: Role) => `label:${role}`;

function event(id: string, fromStatus: WorkOrderEvent["fromStatus"], toStatus: WorkOrderEvent["toStatus"], at: string, actorRole: Role = "MaintenanceLead"): WorkOrderEvent {
  return { id, workOrderId: WO, fromStatus, toStatus, actorRole, at };
}

function note(id: string, at: string, text = "A note"): WorkOrderNote {
  return { id, workOrderId: WO, author: "Mechanical team B", text, createdAt: at };
}

describe("stepProgress", () => {
  it("counts done steps", () => {
    const steps = [{ doneAt: "2026-12-02T09:00:00+08:00" }, { doneAt: null }, { doneAt: "2026-12-02T10:00:00+08:00" }];
    expect(stepProgress(steps)).toEqual({ done: 2, total: 3, label: "2 of 3 done" });
  });

  it("handles an empty checklist", () => {
    expect(stepProgress([])).toEqual({ done: 0, total: 0, label: "0 of 0 done" });
  });
});

describe("buildActivity", () => {
  it("merges notes and status changes newest first, with author, time and text", () => {
    const feed = buildActivity(
      [note("n1", "2026-11-27T15:10:00+08:00")],
      [
        event("e1", null, "Open", "2026-11-25T10:15:00+08:00", "FacilityManager"),
        event("e2", "Open", "InProgress", "2026-11-26T09:00:00+08:00"),
      ],
      label,
    );
    expect(feed.map((i) => i.id)).toEqual(["n1", "e2", "e1"]);
    expect(feed[1]).toMatchObject({
      kind: "status",
      author: "label:MaintenanceLead",
      text: "Status changed Open → In progress.",
      at: "2026-11-26T09:00:00+08:00",
    });
    expect(feed[2]).toMatchObject({ text: "Created as Open.", author: "label:FacilityManager" });
    expect(feed[0]).toMatchObject({ kind: "note", author: "Mechanical team B", text: "A note" });
  });

  it("compares instants, not strings, across UTC offsets", () => {
    // 09:30Z is 17:30 in Malaysia, later than 16:00+08:00 even though "09" < "16".
    const feed = buildActivity([note("late", "2026-11-27T09:30:00Z"), note("early", "2026-11-27T16:00:00+08:00")], [], label);
    expect(feed.map((i) => i.id)).toEqual(["late", "early"]);
  });

  it("puts a note above a status change at the same instant, and keeps same-kind rows in store order", () => {
    const at = "2026-12-02T09:12:00+08:00";
    const feed = buildActivity([note("n1", at), note("n2", at)], [event("e1", null, "Open", at)], label);
    expect(feed.map((i) => i.id)).toEqual(["n2", "n1", "e1"]);
  });
});

describe("buildStatusTimeline", () => {
  const order = {
    status: "Resolved" as const,
    createdAt: "2026-11-25T10:15:00+08:00",
    startedAt: "2026-11-26T09:00:00+08:00",
    resolvedAt: "2026-11-28T16:00:00+08:00",
    raisedByRole: "FacilityManager" as const,
  };

  it("gives each stage its time and who did it", () => {
    const timeline = buildStatusTimeline(
      order,
      [
        event("e1", null, "Open", order.createdAt, "FacilityManager"),
        event("e2", "Open", "InProgress", order.startedAt),
        event("e3", "InProgress", "Open", "2026-11-26T12:00:00+08:00", "FacilityManager"),
        event("e4", "Open", "InProgress", "2026-11-27T08:00:00+08:00", "FacilityManager"),
        event("e5", "InProgress", "Resolved", order.resolvedAt),
      ],
      label,
    );
    expect(timeline).toEqual({
      status: "Resolved",
      created: { at: order.createdAt, byRole: "FacilityManager", byLabel: "label:FacilityManager" },
      // The first start, matching startedAt, not the restart after the reopen.
      started: { at: order.startedAt, byRole: "MaintenanceLead", byLabel: "label:MaintenanceLead" },
      resolved: { at: order.resolvedAt, byRole: "MaintenanceLead", byLabel: "label:MaintenanceLead" },
    });
  });

  it("leaves stages not reached yet empty", () => {
    const open = { ...order, status: "Open" as const, startedAt: null, resolvedAt: null };
    const timeline = buildStatusTimeline(open, [event("e1", null, "Open", open.createdAt, "FacilityManager")], label);
    expect(timeline.started).toBeNull();
    expect(timeline.resolved).toBeNull();
    expect(timeline.created.byRole).toBe("FacilityManager");
  });
});

describe("statusActions (GI-24)", () => {
  it("offers what the state machine allows from each status", () => {
    expect(statusActions("Open")).toEqual(["start"]);
    expect(statusActions("InProgress")).toEqual(["reopen", "resolve"]);
    expect(statusActions("Resolved")).toEqual([]);
  });
});
