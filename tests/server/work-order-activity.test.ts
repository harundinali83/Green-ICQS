import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import {
  addNote,
  getActivity,
  getChecklist,
  getStatusTimeline,
  toggleStep,
  WorkOrderServiceError,
  type WorkOrderDeps,
} from "@/server/workOrders";
import { seededRepositories } from "./seed-repos";

// GI-16: the checklist, notes, activity feed and status timeline on the seed,
// with in-memory repositories in place of Postgres. None of these functions
// runs the rules, so `analyse` is never called.

const DEMO_NOW = "2026-12-02T23:59:59+08:00";

// Seeded orders (data/work-orders.json).
const WO_029 = "0be9f773-ef33-4a08-a561-96321945f044"; // In progress, 2 of 5 steps done
const WO_030 = "122f773a-34e1-41da-933a-7876ed77d289"; // Open
const WO_022 = "7c73aa9a-b324-4dab-82fa-0b4aa67444f5"; // Resolved
const WO_029_STEP_0 = "cb200809-3d67-4be1-a65f-ce4d9038ce7b"; // done, with a note
const WO_029_STEP_2 = "3a871637-f9f6-470a-bf1c-2bc931e441ba"; // not done

let d: WorkOrderDeps;

beforeEach(() => {
  d = {
    repos: seededRepositories(),
    analyse: () => {
      throw new Error("the rules are not needed here");
    },
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
    newId: randomUUID,
  };
});

async function failure(promise: Promise<unknown>): Promise<WorkOrderServiceError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WorkOrderServiceError);
  return error as WorkOrderServiceError;
}

async function firstStepOf(id: string) {
  const [step] = await d.repos.workOrders.steps(id);
  return step;
}

describe("getChecklist", () => {
  it("gives WO-029's steps in order and its progress", async () => {
    const checklist = await getChecklist(WO_029, d);
    expect(checklist.steps.map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
    expect(checklist.progress).toEqual({ done: 2, total: 5, label: "2 of 5 done" });
    expect(checklist.readOnly).toBe(false);
  });

  it("is read-only on a resolved order", async () => {
    expect((await getChecklist(WO_022, d)).readOnly).toBe(true);
  });
});

describe("toggleStep", () => {
  it("ticking records the time, note and role and updates progress", async () => {
    const { step, progress } = await toggleStep(WO_029, WO_029_STEP_2, { done: true, note: "  Seals OK  " }, "MaintenanceLead", d);
    expect(step).toMatchObject({ doneAt: "2026-12-02T23:59:59+08:00", doneByRole: "MaintenanceLead", note: "Seals OK" });
    expect(progress).toEqual({ done: 3, total: 5, label: "3 of 5 done" });
    expect((await getChecklist(WO_029, d)).progress.label).toBe("3 of 5 done");
  });

  it("unticking clears the time and role, keeps the note, and updates progress", async () => {
    const { step, progress } = await toggleStep(WO_029, WO_029_STEP_0, { done: false }, "MaintenanceLead", d);
    expect(step).toMatchObject({ doneAt: null, doneByRole: null, note: "Rise began on 24 Nov." });
    expect(progress.label).toBe("1 of 5 done");
  });

  it("a new note replaces the old one; a blank note keeps it", async () => {
    const replaced = await toggleStep(WO_029, WO_029_STEP_0, { done: false, note: "Re-checking" }, "MaintenanceLead", d);
    expect(replaced.step.note).toBe("Re-checking");
    const kept = await toggleStep(WO_029, WO_029_STEP_0, { done: true, note: "   " }, "FacilityManager", d);
    expect(kept.step.note).toBe("Re-checking");
  });

  it("ticking a step that is already done keeps its first time and role", async () => {
    const { step } = await toggleStep(WO_029, WO_029_STEP_0, { done: true }, "FacilityManager", d);
    expect(step).toMatchObject({ doneAt: "2026-11-26T11:30:00+08:00", doneByRole: "MaintenanceLead" });
  });

  it("works on an Open order", async () => {
    const first = await firstStepOf(WO_030);
    const { step } = await toggleStep(WO_030, first.id, { done: true }, "FacilityManager", d);
    expect(step.doneByRole).toBe("FacilityManager");
  });

  it("is rejected on a resolved order, and the step does not change", async () => {
    const before = await firstStepOf(WO_022);
    const error = await failure(toggleStep(WO_022, before.id, { done: before.doneAt === null }, "MaintenanceLead", d));
    expect(error.code).toBe("read-only");
    expect(await firstStepOf(WO_022)).toEqual(before);
  });

  it("rejects an unknown order or a step from another order", async () => {
    expect((await failure(toggleStep(randomUUID(), WO_029_STEP_2, { done: true }, "MaintenanceLead", d))).code).toBe(
      "not-found",
    );
    const other = await firstStepOf(WO_030);
    expect((await failure(toggleStep(WO_029, other.id, { done: true }, "MaintenanceLead", d))).code).toBe(
      "step-not-found",
    );
  });
});

describe("addNote", () => {
  it("saves the note with the demo time and the given author, newest in the feed", async () => {
    const note = await addNote(WO_029, { author: " Mechanical team B ", text: " Contractor booked. " }, "MaintenanceLead", d);
    expect(note).toMatchObject({ author: "Mechanical team B", text: "Contractor booked.", createdAt: "2026-12-02T23:59:59+08:00" });
    const [newest] = await getActivity(WO_029, d);
    expect(newest).toMatchObject({ kind: "note", id: note.id, text: "Contractor booked." });
  });

  it("uses the role's label when no author is given", async () => {
    expect((await addNote(WO_029, { text: "Checked on site" }, "MaintenanceLead", d)).author).toBe("Maintenance Lead");
    expect((await addNote(WO_029, { author: "  ", text: "Again" }, "FacilityManager", d)).author).toBe("Facility Manager");
  });

  it.each([[""], ["   "], ["\n\t"]])("rejects an empty note %j and saves nothing", async (text) => {
    const error = await failure(addNote(WO_029, { text }, "MaintenanceLead", d));
    expect(error.code).toBe("invalid-input");
    expect(error.fieldErrors).toEqual({ text: ["Write a note before adding it"] });
    expect(await d.repos.workOrders.notes(WO_029)).toHaveLength(1);
  });

  it("rejects a note or author that is too long", async () => {
    const error = await failure(addNote(WO_029, { author: "x".repeat(101), text: "y".repeat(2001) }, "MaintenanceLead", d));
    expect(Object.keys(error.fieldErrors ?? {}).sort()).toEqual(["author", "text"]);
  });

  it("is rejected on a resolved order", async () => {
    const before = await d.repos.workOrders.notes(WO_022);
    expect((await failure(addNote(WO_022, { text: "Late note" }, "MaintenanceLead", d))).code).toBe("read-only");
    expect(await d.repos.workOrders.notes(WO_022)).toEqual(before);
  });

  it("rejects an unknown order", async () => {
    expect((await failure(addNote(randomUUID(), { text: "Hello" }, "MaintenanceLead", d))).code).toBe("not-found");
  });
});

describe("getActivity", () => {
  it("shows seeded WO-029's notes and status changes, newest first, with author and time", async () => {
    expect(await getActivity(WO_029, d)).toEqual([
      {
        kind: "note",
        id: "d0a1d7e1-7b88-479a-99f4-cd62d9602b8d",
        author: "Mechanical team B",
        text: "Pump sequence change logged on 23 Nov. Waiting for the BMS contractor to review it.",
        at: "2026-11-27T15:10:00+08:00",
      },
      {
        kind: "status",
        id: "7d18e0fb-7e9b-497a-af8e-64b12c78e690",
        author: "Maintenance Lead",
        actorRole: "MaintenanceLead",
        fromStatus: "Open",
        toStatus: "InProgress",
        text: "Status changed Open → In progress.",
        at: "2026-11-26T09:00:00+08:00",
      },
      {
        kind: "status",
        id: "52f97a64-e3d9-49aa-92fd-44db12e70baa",
        author: "Facility Manager",
        actorRole: "FacilityManager",
        fromStatus: null,
        toStatus: "Open",
        text: "Created as Open.",
        at: "2026-11-25T10:15:00+08:00",
      },
    ]);
  });

  it("does not list step ticks", async () => {
    await toggleStep(WO_029, WO_029_STEP_2, { done: true, note: "Seals OK" }, "MaintenanceLead", d);
    expect(await getActivity(WO_029, d)).toHaveLength(3);
  });

  it("rejects an unknown order", async () => {
    expect((await failure(getActivity(randomUUID(), d))).code).toBe("not-found");
  });
});

describe("getStatusTimeline", () => {
  it("gives WO-029's created and started times with who did each", async () => {
    expect(await getStatusTimeline(WO_029, d)).toEqual({
      status: "InProgress",
      created: { at: "2026-11-25T10:15:00+08:00", byRole: "FacilityManager", byLabel: "Facility Manager" },
      started: { at: "2026-11-26T09:00:00+08:00", byRole: "MaintenanceLead", byLabel: "Maintenance Lead" },
      resolved: null,
    });
  });

  it("includes the resolution on a resolved order", async () => {
    const order = await d.repos.workOrders.get(WO_022);
    const timeline = await getStatusTimeline(WO_022, d);
    expect(timeline.status).toBe("Resolved");
    expect(timeline.resolved?.at).toBe(order?.resolvedAt);
    expect(timeline.started).not.toBeNull();
  });

  it("has no start on an Open order", async () => {
    const timeline = await getStatusTimeline(WO_030, d);
    expect(timeline.started).toBeNull();
    expect(timeline.resolved).toBeNull();
  });
});
