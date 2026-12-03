import { describe, expect, it } from "vitest";
import { WorkOrderStatusSchema, type WorkOrderStatus } from "@/domain/enums";
import { createWorkOrderInputSchema } from "@/domain/inputs";
import { hourOfWeek } from "@/domain/time";
import {
  AnomalySchema,
  HOURS_PER_WEEK,
  WorkOrderEventSchema,
  WorkOrderSchema,
  WorkOrderStepSchema,
  type Baseline,
  type Reading,
} from "@/domain/types";
import {
  InvalidTransitionError,
  RECOVERY_WINDOW_HOURS,
  WORK_ORDER_TRANSITIONS,
  assertTransition,
  buildWorkOrder,
  canResolve,
  canTransition,
  transitionWorkOrder,
  verifyRecovery,
} from "@/domain/workOrder";
import { NOW, WO_ID, detectedAnomaly, workOrder } from "./fixtures";

// GI-09: the work-order state machine (ARCHITECTURE.md section 5.2).

const STATUSES = WorkOrderStatusSchema.options;
const ALLOWED: [WorkOrderStatus, WorkOrderStatus][] = [
  ["Open", "InProgress"],
  ["InProgress", "Open"],
  ["InProgress", "Resolved"],
];
const isAllowed = (from: WorkOrderStatus, to: WorkOrderStatus) =>
  ALLOWED.some(([f, t]) => f === from && t === to);
const ALL_PAIRS = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const));
const REJECTED = ALL_PAIRS.filter(([from, to]) => !isAllowed(from, to));

describe("assertTransition", () => {
  it("the transition table is exactly the diagram", () => {
    const listed = STATUSES.flatMap((from) =>
      WORK_ORDER_TRANSITIONS[from].map((to) => [from, to]),
    );
    expect(listed).toEqual(ALLOWED);
  });

  it.each(ALLOWED)("allows %s → %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it("rejects 6 of the 9 status pairs", () => {
    expect(REJECTED).toHaveLength(6);
  });

  it.each(REJECTED)("rejects %s → %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => assertTransition(from, to)).toThrow(InvalidTransitionError);
  });

  it("rejects Open → Resolved: work has to start first", () => {
    expect(() => assertTransition("Open", "Resolved")).toThrow(
      "A work order cannot go from Open to Resolved",
    );
  });

  it.each(STATUSES)("a resolved order cannot go to %s", (to) => {
    expect(() => assertTransition("Resolved", to)).toThrow(
      "A resolved work order cannot change status",
    );
  });

  it("the error carries both statuses", () => {
    try {
      assertTransition("Open", "Open");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidTransitionError);
      expect(e).toMatchObject({ from: "Open", to: "Open", name: "InvalidTransitionError" });
    }
  });
});

describe("transitionWorkOrder", () => {
  const open = WorkOrderSchema.parse(workOrder);
  const lead = { actorRole: "MaintenanceLead" as const };

  it("starts, reopens, starts again and resolves, keeping the schema valid", () => {
    const started = transitionWorkOrder(open, "InProgress", {
      ...lead,
      now: "2026-12-02T10:00:00+08:00",
    });
    expect(started.order).toMatchObject({
      status: "InProgress",
      startedAt: "2026-12-02T10:00:00+08:00",
      resolvedAt: null,
      updatedAt: "2026-12-02T10:00:00+08:00",
    });
    expect(started.event).toEqual({
      workOrderId: WO_ID,
      fromStatus: "Open",
      toStatus: "InProgress",
      actorRole: "MaintenanceLead",
      at: "2026-12-02T10:00:00+08:00",
    });

    const reopened = transitionWorkOrder(started.order, "Open", {
      ...lead,
      now: "2026-12-02T11:00:00+08:00",
    });
    expect(reopened.order.status).toBe("Open");
    expect(reopened.order.startedAt).toBe("2026-12-02T10:00:00+08:00");

    const restarted = transitionWorkOrder(reopened.order, "InProgress", {
      ...lead,
      now: "2026-12-02T12:00:00+08:00",
    });
    expect(restarted.order.startedAt).toBe("2026-12-02T10:00:00+08:00");

    const resolved = transitionWorkOrder(restarted.order, "Resolved", {
      ...lead,
      now: "2026-12-02T15:30:00Z",
    });
    expect(resolved.order).toMatchObject({
      status: "Resolved",
      resolvedAt: "2026-12-02T23:30:00+08:00",
    });

    for (const step of [started, reopened, restarted, resolved]) {
      expect(() => WorkOrderSchema.parse(step.order)).not.toThrow();
      expect(() => WorkOrderEventSchema.parse({ id: "e1", ...step.event })).not.toThrow();
    }
  });

  it("does not change the order it was given", () => {
    const copy = structuredClone(open);
    transitionWorkOrder(open, "InProgress", { ...lead, now: NOW });
    expect(open).toEqual(copy);
  });

  it("rejects Open → Resolved without touching the order", () => {
    expect(() => transitionWorkOrder(open, "Resolved", { ...lead, now: NOW })).toThrow(
      InvalidTransitionError,
    );
    expect(open.status).toBe("Open");
  });

  it.each(STATUSES)("a resolved order cannot change to %s", (to) => {
    const resolved = WorkOrderSchema.parse({
      ...workOrder,
      status: "Resolved",
      startedAt: "2026-12-02T10:00:00+08:00",
      resolvedAt: "2026-12-02T16:00:00+08:00",
    });
    expect(() => transitionWorkOrder(resolved, to, { ...lead, now: NOW })).toThrow(
      InvalidTransitionError,
    );
  });
});

describe("buildWorkOrder", () => {
  const anomaly = AnomalySchema.parse({ ...detectedAnomaly, label: "A-101" });
  const input = createWorkOrderInputSchema(NOW).parse({
    anomalyId: anomaly.id,
    title: "  Inspect AHU-3 filters and VSD  ",
    assigneeTeamId: "mech-a",
    dueDate: "2026-12-05",
    steps: ["Check filter pressure drop", "Check the VSD speed", "Check the damper"],
  });
  const context = { id: WO_ID, now: NOW, raisedByRole: "FacilityManager" as const };

  it("builds an Open order from the anomaly and the form", () => {
    const { order } = buildWorkOrder(anomaly, input, context);
    expect(order).toEqual({
      id: WO_ID,
      anomalyId: anomaly.id,
      anomalyLabel: "A-101",
      complexId: "bsi-johor",
      meterId: "bsi-ahu-3",
      title: "Inspect AHU-3 filters and VSD",
      severity: "critical",
      status: "Open",
      assigneeTeamId: "mech-a",
      dueDate: "2026-12-05",
      raisedByRole: "FacilityManager",
      createdAt: NOW,
      startedAt: null,
      resolvedAt: null,
      updatedAt: NOW,
    });
    expect(() => WorkOrderSchema.parse({ ...order, number: 32 })).not.toThrow();
  });

  it("copies the steps in order, none done", () => {
    const { steps } = buildWorkOrder(anomaly, input, context);
    expect(steps.map((s) => [s.position, s.text])).toEqual([
      [0, "Check filter pressure drop"],
      [1, "Check the VSD speed"],
      [2, "Check the damper"],
    ]);
    for (const step of steps) {
      expect(step).toMatchObject({ workOrderId: WO_ID, doneAt: null, doneByRole: null, note: null });
      expect(() => WorkOrderStepSchema.parse({ id: "s", ...step })).not.toThrow();
    }
  });

  it("records the creation event with no previous status", () => {
    const { event } = buildWorkOrder(anomaly, input, context);
    expect(event).toEqual({
      workOrderId: WO_ID,
      fromStatus: null,
      toStatus: "Open",
      actorRole: "FacilityManager",
      at: NOW,
    });
  });

  it("takes severity from the anomaly, not anything the caller sends", () => {
    const low = AnomalySchema.parse({ ...detectedAnomaly, label: "A-102", severity: "low" });
    expect(buildWorkOrder(low, input, context).order.severity).toBe("low");
  });

  it("rejects a form for another anomaly", () => {
    expect(() =>
      buildWorkOrder(anomaly, { ...input, anomalyId: "other-anomaly" }, context),
    ).toThrow(RangeError);
  });

  it("can be started next", () => {
    const { order } = buildWorkOrder(anomaly, input, context);
    expect(canTransition(order.status, "InProgress")).toBe(true);
    expect(canTransition(order.status, "Resolved")).toBe(false);
  });
});

describe("canResolve", () => {
  const complete = {
    summary: "Replaced clogged filters on AHU-3",
    rootCause: "clogged-filters" as const,
    resolvedOn: "2026-12-02",
  };

  it("passes for an InProgress order with every field", () => {
    expect(canResolve({ status: "InProgress" }, complete)).toEqual({ ok: true });
  });

  it("needs the order to be started", () => {
    expect(canResolve({ status: "Open" }, complete)).toEqual({
      ok: false,
      reasons: ["Start the work order before resolving it"],
    });
  });

  it("refuses an order that is already resolved", () => {
    expect(canResolve({ status: "Resolved" }, complete)).toEqual({
      ok: false,
      reasons: ["The work order is already resolved"],
    });
  });

  it.each([
    ["summary", { summary: "" }, "Add a summary of what was done"],
    ["blank summary", { summary: "   " }, "Add a summary of what was done"],
    ["root cause", { rootCause: null }, "Choose a root cause"],
    ["resolved date", { resolvedOn: undefined }, "Enter the resolved date"],
  ])("needs a %s", (_name, override, reason) => {
    expect(canResolve({ status: "InProgress" }, { ...complete, ...override })).toEqual({
      ok: false,
      reasons: [reason],
    });
  });

  it("lists every missing piece at once", () => {
    expect(canResolve({ status: "Open" }, {})).toEqual({
      ok: false,
      reasons: [
        "Start the work order before resolving it",
        "Add a summary of what was done",
        "Choose a root cause",
        "Enter the resolved date",
      ],
    });
  });
});

describe("verifyRecovery", () => {
  // NOW is 23:59:59 on 2 Dec, so the last 6 complete hours are 17:00–22:00.
  const METER = "bsi-ahu-3";
  const HOURS = [17, 18, 19, 20, 21, 22].map(
    (h) => `2026-12-02T${String(h).padStart(2, "0")}:00:00+08:00`,
  );
  const baseline: Baseline = {
    meterId: METER,
    method: "hour-of-week-median",
    windowWeeks: 4,
    weeksOfData: 4,
    expected: Array.from({ length: HOURS_PER_WEEK }, () => 200),
  };
  const series = (values: number[], meterId = METER): Reading[] =>
    values.map((value, i) => ({ meterId, timestamp: HOURS[i], value }));

  it("checks exactly the last 6 complete hours", () => {
    const { hours } = verifyRecovery(series([200, 200, 200, 200, 200, 200]), baseline, NOW);
    expect(hours).toHaveLength(RECOVERY_WINDOW_HOURS);
    expect(hours.map((h) => h.hour)).toEqual(HOURS);
  });

  it("passes when every hour is at baseline", () => {
    expect(verifyRecovery(series([200, 200, 200, 200, 200, 200]), baseline, NOW).status).toBe(
      "recovered",
    );
  });

  it("passes at exactly baseline + 10%", () => {
    expect(verifyRecovery(series([220, 220, 220, 220, 220, 220]), baseline, NOW).status).toBe(
      "recovered",
    );
  });

  it("passes when use is below baseline", () => {
    expect(verifyRecovery(series([120, 150, 90, 180, 60, 0]), baseline, NOW).status).toBe(
      "recovered",
    );
  });

  it("fails when one hour is just over baseline + 10%", () => {
    const check = verifyRecovery(series([200, 200, 200, 221, 200, 200]), baseline, NOW);
    expect(check.status).toBe("not-recovered");
    expect(check.hours.map((h) => h.withinTolerance)).toEqual([
      true, true, true, false, true, true,
    ]);
  });

  it("fails on a series still at the anomaly's level", () => {
    expect(verifyRecovery(series([278, 281, 275, 279, 280, 277]), baseline, NOW).status).toBe(
      "not-recovered",
    );
  });

  it("ignores hours outside the window", () => {
    const readings = [
      ...series([200, 200, 200, 200, 200, 200]),
      { meterId: METER, timestamp: "2026-12-02T16:00:00+08:00", value: 999 },
      { meterId: METER, timestamp: "2026-12-02T23:00:00+08:00", value: 999 },
    ];
    expect(verifyRecovery(readings, baseline, NOW).status).toBe("recovered");
  });

  it("ignores other meters' readings", () => {
    const readings = [
      ...series([200, 200, 200, 200, 200, 200]),
      ...series([999, 999, 999, 999, 999, 999], "bsi-ahu-4"),
    ];
    expect(verifyRecovery(readings, baseline, NOW).status).toBe("recovered");
  });

  it("adds up readings in the same hour", () => {
    const readings = [
      ...series([200, 200, 200, 200, 200, 200]),
      { meterId: METER, timestamp: "2026-12-02T19:30:00+08:00", value: 50 },
    ];
    const check = verifyRecovery(readings, baseline, NOW);
    expect(check.hours[2].observed).toBe(250);
    expect(check.status).toBe("not-recovered");
  });

  it("cannot say when an hour has no reading", () => {
    const check = verifyRecovery(series([200, 200, 200, 200, 200]), baseline, NOW);
    expect(check.status).toBe("insufficient-data");
    expect(check.hours[5]).toMatchObject({ observed: null, withinTolerance: false });
  });

  it("cannot say when an hour has no baseline", () => {
    const gappy: Baseline = {
      ...baseline,
      expected: baseline.expected.map((v, h) => (h === hourOfWeek(HOURS[0]) ? null : v)),
    };
    const check = verifyRecovery(series([200, 200, 200, 200, 200, 200]), gappy, NOW);
    expect(check.status).toBe("insufficient-data");
    expect(check.hours[0]).toMatchObject({ expected: null, withinTolerance: false });
  });

  it("an hour over the limit fails even with a gap elsewhere", () => {
    expect(verifyRecovery(series([300, 200, 200, 200, 200]), baseline, NOW).status).toBe(
      "not-recovered",
    );
  });

  it("uses each hour's own baseline", () => {
    const profile: Baseline = {
      ...baseline,
      expected: Array.from({ length: HOURS_PER_WEEK }, (_, h) => (h % 24 >= 20 ? 50 : 200)),
    };
    // 20:00–22:00 expect 50, so 200 there is far over.
    expect(verifyRecovery(series([200, 200, 200, 55, 55, 55]), profile, NOW).status).toBe(
      "recovered",
    );
    expect(verifyRecovery(series([200, 200, 200, 200, 200, 200]), profile, NOW).status).toBe(
      "not-recovered",
    );
  });

  it("takes the window from now, whatever offset it is written in", () => {
    const utc = "2026-12-02T15:59:59Z"; // same instant as NOW
    expect(verifyRecovery(series([200, 200, 200, 200, 200, 200]), baseline, utc).hours[0].hour)
      .toBe(HOURS[0]);
  });
});
