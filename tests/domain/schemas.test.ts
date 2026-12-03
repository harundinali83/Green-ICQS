import { describe, expect, it } from "vitest";
import {
  ROOT_CAUSE_LABELS,
  RoleSchema,
  RootCauseSchema,
  SeveritySchema,
  WorkOrderStatusSchema,
} from "@/domain/enums";
import {
  AddNoteInputSchema,
  ChangeStatusInputSchema,
  ToggleStepInputSchema,
  createWorkOrderInputSchema,
  markResolvedInputSchema,
} from "@/domain/inputs";
import {
  AnomalySchema,
  BaselineSchema,
  ComplexSchema,
  ComplexWithMetersSchema,
  DetectedAnomalySchema,
  MeterSchema,
  PortfolioSchema,
  ReadingSchema,
  SavingsEstimateSchema,
  TeamSchema,
  WorkOrderEventSchema,
  WorkOrderNoteSchema,
  WorkOrderResolutionSchema,
  WorkOrderSchema,
  WorkOrderStepSchema,
} from "@/domain/types";
import { NOW, WO_ID, complex, detectedAnomaly, meter, reading, workOrder } from "./fixtures";

const savings = {
  workOrderId: WO_ID,
  avoidedKWh: 55_200,
  avoidedM3: 0,
  savedRM: 28_152,
  avoidedKgCO2e: 41_952,
  assumptions: ["30 days of waste avoided"],
};

const step = {
  id: "step-1",
  workOrderId: WO_ID,
  position: 0,
  text: "Check filter differential pressure",
  doneAt: null,
  doneByRole: null,
  note: null,
};

describe("enums", () => {
  it("have the values the ticket lists", () => {
    expect(SeveritySchema.options).toEqual(["low", "medium", "high", "critical"]);
    expect(WorkOrderStatusSchema.options).toEqual(["Open", "InProgress", "Resolved"]);
    expect(RoleSchema.options).toEqual(["FacilityManager", "MaintenanceLead", "Reviewer"]);
    expect(RootCauseSchema.options).toHaveLength(7);
    expect(Object.keys(ROOT_CAUSE_LABELS).sort()).toEqual([...RootCauseSchema.options].sort());
  });

  it("reject an unknown severity", () => {
    expect(SeveritySchema.safeParse("severe").success).toBe(false);
    expect(DetectedAnomalySchema.safeParse({ ...detectedAnomaly, severity: "urgent" }).success).toBe(false);
    expect(WorkOrderSchema.safeParse({ ...workOrder, severity: "Critical" }).success).toBe(false);
  });
});

describe("entity schemas accept valid records", () => {
  it.each([
    ["Portfolio", PortfolioSchema, { complexCount: 19, annualSpendRM: 26_870_000 }],
    ["Complex", ComplexSchema, complex],
    ["ComplexWithMeters", ComplexWithMetersSchema, { ...complex, meters: [meter] }],
    ["Meter", MeterSchema, meter],
    ["Reading", ReadingSchema, reading],
    ["Team", TeamSchema, { id: "mech-a", name: "Mechanical team A" }],
    [
      "Baseline",
      BaselineSchema,
      {
        meterId: "bsi-ahu-3",
        method: "hour-of-week-median",
        windowWeeks: 4,
        weeksOfData: 4,
        expected: Array.from({ length: 168 }, () => 202),
      },
    ],
    [
      "Baseline with gaps and less data than asked for",
      BaselineSchema,
      {
        meterId: "bsi-ahu-3",
        method: "hour-of-week-median",
        windowWeeks: 4,
        weeksOfData: 0.5,
        expected: Array.from({ length: 168 }, (_, h) => (h < 84 ? 202 : null)),
      },
    ],
    ["DetectedAnomaly", DetectedAnomalySchema, detectedAnomaly],
    ["Anomaly", AnomalySchema, { ...detectedAnomaly, label: "A-101" }],
    ["WorkOrder", WorkOrderSchema, workOrder],
    ["WorkOrderStep", WorkOrderStepSchema, step],
    [
      "WorkOrderNote",
      WorkOrderNoteSchema,
      { id: "note-1", workOrderId: WO_ID, author: "Maintenance Lead", text: "On site", createdAt: NOW },
    ],
    [
      "WorkOrderEvent",
      WorkOrderEventSchema,
      {
        id: "ev-1",
        workOrderId: WO_ID,
        fromStatus: null,
        toStatus: "Open",
        actorRole: "FacilityManager",
        at: NOW,
      },
    ],
    ["SavingsEstimate", SavingsEstimateSchema, savings],
    [
      "WorkOrderResolution",
      WorkOrderResolutionSchema,
      {
        ...savings,
        summary: "Replaced filters",
        resolvedOn: "2026-12-02",
        rootCause: "clogged-filters",
        verified: true,
      },
    ],
  ] as const)("%s", (_name, schema, value) => {
    const result = schema.safeParse(value);
    expect(result.error?.issues ?? []).toEqual([]);
  });
});

describe("entity schemas reject invalid records", () => {
  it("rejects a meter whose unit does not match its utility", () => {
    expect(MeterSchema.safeParse({ ...meter, unit: "m3" }).success).toBe(false);
    expect(
      MeterSchema.safeParse({ ...meter, utility: "water", system: "water-main", unit: "m3" }).success,
    ).toBe(true);
  });

  it("rejects a complex id that is not a slug", () => {
    expect(ComplexSchema.safeParse({ ...complex, id: "BSI Johor" }).success).toBe(false);
  });

  it("rejects a reading without a time-zone offset or with a negative value", () => {
    expect(ReadingSchema.safeParse({ ...reading, timestamp: "2026-12-02T14:00:00" }).success).toBe(false);
    expect(ReadingSchema.safeParse({ ...reading, value: -1 }).success).toBe(false);
  });

  it("rejects a baseline without 168 hours", () => {
    const result = BaselineSchema.safeParse({
      meterId: "m",
      method: "hour-of-week-median",
      windowWeeks: 4,
      weeksOfData: 4,
      expected: [1, 2, 3],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a baseline with more data than its window", () => {
    const result = BaselineSchema.safeParse({
      meterId: "m",
      method: "hour-of-week-median",
      windowWeeks: 4,
      weeksOfData: 5,
      expected: Array.from({ length: 168 }, () => 1),
    });
    expect(result.success).toBe(false);
  });

  it("rejects an anomaly that ends before it starts, or a bad label", () => {
    expect(
      DetectedAnomalySchema.safeParse({ ...detectedAnomaly, end: "2026-11-27T08:00:00+08:00" }).success,
    ).toBe(false);
    expect(AnomalySchema.safeParse({ ...detectedAnomaly, label: "101" }).success).toBe(false);
  });

  it("rejects an empty or blank work-order title", () => {
    expect(WorkOrderSchema.safeParse({ ...workOrder, title: "" }).success).toBe(false);
    expect(WorkOrderSchema.safeParse({ ...workOrder, title: "   " }).success).toBe(false);
  });

  it("requires resolvedAt exactly when the order is Resolved", () => {
    expect(WorkOrderSchema.safeParse({ ...workOrder, status: "Resolved" }).success).toBe(false);
    expect(WorkOrderSchema.safeParse({ ...workOrder, resolvedAt: NOW }).success).toBe(false);
    expect(
      WorkOrderSchema.safeParse({ ...workOrder, status: "Resolved", startedAt: NOW, resolvedAt: NOW })
        .success,
    ).toBe(true);
  });

  it("rejects a non-uuid work-order id and an unknown status", () => {
    expect(WorkOrderSchema.safeParse({ ...workOrder, id: "WO-031" }).success).toBe(false);
    expect(WorkOrderSchema.safeParse({ ...workOrder, status: "Closed" }).success).toBe(false);
  });

  it("requires doneAt and doneByRole together on a step", () => {
    expect(WorkOrderStepSchema.safeParse({ ...step, doneAt: NOW }).success).toBe(false);
    expect(
      WorkOrderStepSchema.safeParse({ ...step, doneAt: NOW, doneByRole: "MaintenanceLead" }).success,
    ).toBe(true);
  });

  it("rejects negative savings and an unknown root cause", () => {
    expect(SavingsEstimateSchema.safeParse({ ...savings, savedRM: -1 }).success).toBe(false);
    expect(
      WorkOrderResolutionSchema.safeParse({
        ...savings,
        summary: "x",
        resolvedOn: "2026-12-02",
        rootCause: "gremlins",
        verified: true,
      }).success,
    ).toBe(false);
  });
});

describe("form input schemas", () => {
  const createInput = {
    anomalyId: detectedAnomaly.id,
    title: "  Inspect AHU-3 overconsumption ",
    assigneeTeamId: "mech-a",
    dueDate: "2026-12-05",
    steps: ["Check filters", "Check VSD"],
    notes: "",
  };

  it("accepts a valid create-work-order payload, trims text and drops empty notes", () => {
    const parsed = createWorkOrderInputSchema(NOW).parse(createInput);
    expect(parsed.title).toBe("Inspect AHU-3 overconsumption");
    expect(parsed.notes).toBeUndefined();
  });

  it("rejects an empty title", () => {
    const result = createWorkOrderInputSchema(NOW).safeParse({ ...createInput, title: "  " });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["title"]);
  });

  it("rejects a due date in the past but accepts today", () => {
    const schema = createWorkOrderInputSchema(NOW);
    const past = schema.safeParse({ ...createInput, dueDate: "2026-12-01" });
    expect(past.success).toBe(false);
    expect(past.error?.issues[0]?.message).toBe("Due date cannot be in the past");
    expect(past.error?.issues[0]?.path).toEqual(["dueDate"]);
    expect(schema.safeParse({ ...createInput, dueDate: "2026-12-02" }).success).toBe(true);
  });

  it("uses the demo clock it is given, not the system clock", () => {
    // A year after the seed, the same due date is in the past.
    const later = createWorkOrderInputSchema("2027-12-02T10:00:00+08:00");
    expect(later.safeParse(createInput).success).toBe(false);
  });

  it("rejects a create payload with no steps or a blank step", () => {
    const schema = createWorkOrderInputSchema(NOW);
    expect(schema.safeParse({ ...createInput, steps: [] }).success).toBe(false);
    expect(schema.safeParse({ ...createInput, steps: ["Check filters", " "] }).success).toBe(false);
  });

  const resolveInput = {
    workOrderId: WO_ID,
    summary: "Replaced filters on AHU-3",
    resolvedOn: "2026-12-02",
    rootCause: "clogged-filters",
    verified: true,
  };

  it("accepts a valid mark-resolved payload", () => {
    expect(markResolvedInputSchema(NOW).safeParse(resolveInput).success).toBe(true);
  });

  it("rejects a resolved date in the future", () => {
    const result = markResolvedInputSchema(NOW).safeParse({ ...resolveInput, resolvedOn: "2026-12-03" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Resolved date cannot be in the future");
    expect(result.error?.issues[0]?.path).toEqual(["resolvedOn"]);
  });

  it("compares dates in local time (UTC+08:00)", () => {
    // 2026-12-02T16:30Z is already 3 December in Malaysia.
    const schema = markResolvedInputSchema("2026-12-02T16:30:00Z");
    expect(schema.safeParse({ ...resolveInput, resolvedOn: "2026-12-03" }).success).toBe(true);
  });

  it("rejects a resolve payload without a summary or root cause", () => {
    const schema = markResolvedInputSchema(NOW);
    expect(schema.safeParse({ ...resolveInput, summary: "" }).success).toBe(false);
    expect(schema.safeParse({ ...resolveInput, rootCause: undefined }).success).toBe(false);
  });

  it("change status covers start and reopen only", () => {
    expect(ChangeStatusInputSchema.safeParse({ workOrderId: WO_ID, to: "InProgress" }).success).toBe(true);
    expect(ChangeStatusInputSchema.safeParse({ workOrderId: WO_ID, to: "Open" }).success).toBe(true);
    expect(ChangeStatusInputSchema.safeParse({ workOrderId: WO_ID, to: "Resolved" }).success).toBe(false);
  });

  it("tick a step", () => {
    expect(ToggleStepInputSchema.safeParse({ workOrderId: WO_ID, stepId: "s1", done: true }).success).toBe(
      true,
    );
    expect(ToggleStepInputSchema.safeParse({ workOrderId: WO_ID, stepId: "", done: true }).success).toBe(
      false,
    );
  });

  it("rejects an empty note", () => {
    expect(AddNoteInputSchema.safeParse({ workOrderId: WO_ID, author: "Lead", text: "  " }).success).toBe(
      false,
    );
    expect(
      AddNoteInputSchema.safeParse({ workOrderId: WO_ID, author: "Lead", text: "Ordered parts" }).success,
    ).toBe(true);
  });

  it("a note's author is optional; blank counts as left out", () => {
    expect(AddNoteInputSchema.parse({ workOrderId: WO_ID, text: "Ordered parts" }).author).toBeUndefined();
    expect(AddNoteInputSchema.parse({ workOrderId: WO_ID, author: "  ", text: "Ordered parts" }).author).toBeUndefined();
    expect(AddNoteInputSchema.safeParse({ workOrderId: WO_ID, author: "x".repeat(101), text: "Hi" }).success).toBe(false);
  });
});
