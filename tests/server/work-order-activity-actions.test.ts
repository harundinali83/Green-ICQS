import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import { seededRepositories } from "./seed-repos";

// GI-16: the toggleStep and addNote server actions, with the same mocks as
// the GI-14 action tests: a cookie jar for the role, a record of
// revalidations, and in-memory seeded repositories. The clock is the default
// demo date, 2 Dec 2026.

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

const revalidated: string[] = [];
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidated.push(path),
  revalidateTag: () => {},
  cacheLife: () => {},
  cacheTag: () => {},
}));

let repos: Repositories;
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data")>()),
  getRepositories: () => repos,
}));

const { ROLE_COOKIE } = await import("@/server/auth");
const { addNote, toggleStep } = await import("@/server/actions/workOrders");

const WO_029 = "0be9f773-ef33-4a08-a561-96321945f044";
const WO_022 = "7c73aa9a-b324-4dab-82fa-0b4aa67444f5";
const WO_029_STEP_2 = "3a871637-f9f6-470a-bf1c-2bc931e441ba";

function viewAs(role: "FacilityManager" | "MaintenanceLead" | "Reviewer") {
  jar.set(ROLE_COOKIE, role);
}

beforeEach(() => {
  repos = seededRepositories();
  jar.clear();
  revalidated.length = 0;
});

describe("the Reviewer is forbidden, and nothing changes", () => {
  it("toggleStep", async () => {
    viewAs("Reviewer");
    const before = await repos.workOrders.steps(WO_029);
    const result = await toggleStep({ workOrderId: WO_029, stepId: WO_029_STEP_2, done: true });
    expect(result).toMatchObject({ ok: false, error: "forbidden" });
    expect(await repos.workOrders.steps(WO_029)).toEqual(before);
    expect(revalidated).toEqual([]);
  });

  it("addNote", async () => {
    viewAs("Reviewer");
    const result = await addNote({ workOrderId: WO_029, text: "Hello" });
    expect(result).toMatchObject({ ok: false, error: "forbidden" });
    expect(await repos.workOrders.notes(WO_029)).toHaveLength(1);
    expect(revalidated).toEqual([]);
  });
});

describe("toggleStep", () => {
  it("ticks the step as the viewer's role, returns the progress and revalidates", async () => {
    viewAs("MaintenanceLead");
    const result = await toggleStep({ workOrderId: WO_029, stepId: WO_029_STEP_2, done: true, note: "Seals OK" });
    expect(result).toMatchObject({
      ok: true,
      data: { step: { doneByRole: "MaintenanceLead", note: "Seals OK" }, progress: { label: "3 of 5 done" } },
    });
    expect(revalidated).toEqual(["/"]);
  });

  it("returns field errors for bad input", async () => {
    viewAs("MaintenanceLead");
    const result = await toggleStep({ workOrderId: "nope", stepId: "", done: "yes" });
    expect(result).toMatchObject({ ok: false, error: "invalid-input" });
    if (result.ok || result.error !== "invalid-input") throw new Error("expected invalid-input");
    expect(Object.keys(result.fieldErrors ?? {}).sort()).toEqual(["done", "stepId", "workOrderId"]);
  });

  it("is read-only on a resolved order", async () => {
    viewAs("MaintenanceLead");
    const [step] = await repos.workOrders.steps(WO_022);
    const result = await toggleStep({ workOrderId: WO_022, stepId: step.id, done: false });
    expect(result).toMatchObject({ ok: false, error: "read-only" });
    expect(revalidated).toEqual([]);
  });
});

describe("addNote", () => {
  it("saves the note with the role's label when no author is given", async () => {
    viewAs("MaintenanceLead");
    const result = await addNote({ workOrderId: WO_029, text: "Contractor booked for Thursday." });
    expect(result).toMatchObject({ ok: true, data: { author: "Maintenance Lead", text: "Contractor booked for Thursday." } });
    expect(revalidated).toEqual(["/"]);
  });

  it("keeps a given team name as the author", async () => {
    viewAs("FacilityManager");
    const result = await addNote({ workOrderId: WO_029, author: "Mechanical team B", text: "On site." });
    expect(result).toMatchObject({ ok: true, data: { author: "Mechanical team B" } });
  });

  it("rejects an empty note with the form's message", async () => {
    viewAs("MaintenanceLead");
    const result = await addNote({ workOrderId: WO_029, text: "   " });
    expect(result).toMatchObject({
      ok: false,
      error: "invalid-input",
      fieldErrors: { text: ["Write a note before adding it"] },
    });
    expect(await repos.workOrders.notes(WO_029)).toHaveLength(1);
  });

  it("is read-only on a resolved order", async () => {
    viewAs("MaintenanceLead");
    expect(await addNote({ workOrderId: WO_022, text: "Late note" })).toMatchObject({ ok: false, error: "read-only" });
  });
});
