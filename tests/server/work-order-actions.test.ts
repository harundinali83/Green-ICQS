import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import { kgToTonnes } from "@/domain/savings";
import { seededRepositories } from "./seed-repos";

// GI-14: the work-order server actions. next/headers is a cookie jar (the
// role), next/cache records revalidations, and @/data hands out in-memory
// repositories loaded with the seed, so the real actions run without a request
// or a database. The clock is the default demo date, 2 Dec 2026.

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
const actions = await import("@/server/actions/workOrders");
const { createWorkOrder, reopenWorkOrder, resolveWorkOrder, startWork } = actions;

function viewAs(role: "FacilityManager" | "MaintenanceLead" | "Reviewer") {
  jar.set(ROLE_COOKIE, role);
}

const FORM = {
  anomalyId: "A-101",
  title: "Fix AHU-3 overconsumption",
  assigneeTeamId: "mechanical-team-a",
  dueDate: "2026-12-04",
};

const RESOLVE = {
  summary: "Replaced clogged filters and reset the VSD.",
  resolvedOn: "2026-12-02",
  rootCause: "clogged-filters",
  verified: true,
};

async function wo(number: number) {
  const order = await repos.workOrders.getByNumber(number);
  if (!order) throw new Error(`WO-${number} is not in the seed`);
  return order;
}

/** Creates WO-031 and starts it, as the Facility Manager and Maintenance Lead. */
async function startedWo031(): Promise<string> {
  viewAs("FacilityManager");
  const created = await createWorkOrder(FORM);
  if (!created.ok) throw new Error(created.message);
  viewAs("MaintenanceLead");
  const started = await startWork({ workOrderId: created.data.id });
  if (!started.ok) throw new Error(started.message);
  return created.data.id;
}

beforeEach(() => {
  repos = seededRepositories();
  jar.clear();
  revalidated.length = 0;
});

describe("the Reviewer gets forbidden from every work-order action, and nothing changes", () => {
  it("createWorkOrder", async () => {
    viewAs("Reviewer");
    expect(await createWorkOrder(FORM)).toMatchObject({ ok: false, error: "forbidden" });
    expect(await repos.workOrders.list()).toHaveLength(5);
  });

  it("startWork", async () => {
    const wo30 = await wo(30);
    viewAs("Reviewer");
    expect(await startWork({ workOrderId: wo30.id })).toMatchObject({ ok: false, error: "forbidden" });
    expect((await wo(30)).status).toBe("Open");
  });

  it("reopenWorkOrder", async () => {
    const wo29 = await wo(29);
    viewAs("Reviewer");
    expect(await reopenWorkOrder({ workOrderId: wo29.id })).toMatchObject({ ok: false, error: "forbidden" });
    expect((await wo(29)).status).toBe("InProgress");
  });

  it("resolveWorkOrder", async () => {
    const wo29 = await wo(29);
    viewAs("Reviewer");
    expect(await resolveWorkOrder({ ...RESOLVE, workOrderId: wo29.id })).toMatchObject({ ok: false, error: "forbidden" });
    expect((await wo(29)).status).toBe("InProgress");
    expect(revalidated).toEqual([]);
  });

  it("checks the role before the input", async () => {
    viewAs("Reviewer");
    expect(await createWorkOrder({})).toMatchObject({ ok: false, error: "forbidden" });
  });
});

describe("createWorkOrder", () => {
  it("creates WO-031 from A-101 with the playbook's 5 steps, and revalidates the pages", async () => {
    viewAs("FacilityManager");
    const result = await createWorkOrder(FORM);
    expect(result).toMatchObject({ ok: true, data: { number: 31, label: "WO-031" } });
    if (!result.ok) return;
    const order = await repos.workOrders.get(result.data.id);
    expect(order).toMatchObject({ status: "Open", severity: "critical", complexId: "bsi-johor", raisedByRole: "FacilityManager" });
    expect(await repos.workOrders.steps(result.data.id)).toHaveLength(5);
    expect(revalidated).toEqual(["/"]);
  });

  it("returns field errors the form can show", async () => {
    viewAs("FacilityManager");
    const result = await createWorkOrder({ anomalyId: "A-101", title: " ", dueDate: "2026-12-01", steps: [] });
    expect(result).toMatchObject({ ok: false, error: "invalid-input" });
    if (result.ok || result.error !== "invalid-input") return;
    expect(result.fieldErrors).toEqual({
      title: ["Enter a title"],
      assigneeTeamId: ["Choose a team"],
      dueDate: ["Due date cannot be in the past"],
      steps: ["Add at least one step"],
    });
    expect(revalidated).toEqual([]);
  });

  it("refuses a second active order for A-103, naming WO-030", async () => {
    viewAs("FacilityManager");
    const result = await createWorkOrder({ ...FORM, anomalyId: "A-103" });
    expect(result).toMatchObject({ ok: false, error: "active-order-exists" });
    if (!result.ok) expect(result.message).toContain("WO-030");
  });
});

describe("startWork and reopenWorkOrder", () => {
  it("move WO-030 and record the Maintenance Lead on each event", async () => {
    const wo30 = await wo(30);
    viewAs("MaintenanceLead");
    expect(await startWork({ workOrderId: wo30.id })).toEqual({ ok: true, data: { id: wo30.id, status: "InProgress" } });
    expect(await reopenWorkOrder({ workOrderId: wo30.id })).toEqual({ ok: true, data: { id: wo30.id, status: "Open" } });
    const events = await repos.workOrders.events(wo30.id);
    expect(events.slice(-2).map((e) => [e.toStatus, e.actorRole])).toEqual([
      ["InProgress", "MaintenanceLead"],
      ["Open", "MaintenanceLead"],
    ]);
  });

  it("reject a malformed id and an invalid move", async () => {
    viewAs("MaintenanceLead");
    expect(await startWork({ workOrderId: "WO-030" })).toMatchObject({
      ok: false,
      error: "invalid-input",
      fieldErrors: { workOrderId: ["Unknown work order"] },
    });
    expect(await startWork({ workOrderId: (await wo(27)).id })).toMatchObject({ ok: false, error: "invalid-transition" });
  });
});

describe("resolveWorkOrder", () => {
  it("stores RM 25,061, 55,200 kWh and 40.8 tCO₂e for WO-031", async () => {
    const id = await startedWo031();
    const result = await resolveWorkOrder({ ...RESOLVE, workOrderId: id });
    expect(result).toMatchObject({ ok: true, data: { id, status: "Resolved" } });
    const stored = await repos.workOrders.resolution(id);
    expect(stored?.savedRM).toBeCloseTo(25_060.8, 6);
    expect(stored?.avoidedKWh).toBeCloseTo(55_200, 6);
    expect(kgToTonnes(stored?.avoidedKgCO2e ?? 0).toFixed(1)).toBe("40.8");
    expect(stored?.verified).toBe(true);
  });

  it("records each role on its event: Facility Manager creates, Maintenance Lead starts and resolves", async () => {
    const id = await startedWo031();
    await resolveWorkOrder({ ...RESOLVE, workOrderId: id });
    const events = await repos.workOrders.events(id);
    expect(events.map((e) => [e.toStatus, e.actorRole])).toEqual([
      ["Open", "FacilityManager"],
      ["InProgress", "MaintenanceLead"],
      ["Resolved", "MaintenanceLead"],
    ]);
  });

  it("returns field errors without a root cause or summary, and leaves the order In progress", async () => {
    const id = await startedWo031();
    const result = await resolveWorkOrder({ workOrderId: id, resolvedOn: "2026-12-02", summary: "  " });
    expect(result).toMatchObject({
      ok: false,
      error: "invalid-input",
      fieldErrors: {
        summary: ["Add a summary of what was done"],
        rootCause: ["Choose a root cause"],
      },
    });
    expect((await repos.workOrders.get(id))?.status).toBe("InProgress");
    expect(await repos.workOrders.resolution(id)).toBeNull();
  });

  it("rejects a resolved date in the future and a missing one", async () => {
    const id = await startedWo031();
    const future = await resolveWorkOrder({ ...RESOLVE, workOrderId: id, resolvedOn: "2026-12-03" });
    expect(future).toMatchObject({ fieldErrors: { resolvedOn: ["Resolved date cannot be in the future"] } });
    const missing = await resolveWorkOrder({ ...RESOLVE, workOrderId: id, resolvedOn: undefined });
    expect(missing).toMatchObject({ fieldErrors: { resolvedOn: ["Enter the resolved date"] } });
  });

  it("treats a missing tick as not verified", async () => {
    const id = await startedWo031();
    expect(await resolveWorkOrder({ ...RESOLVE, verified: undefined, workOrderId: id })).toMatchObject({ ok: true });
    expect((await repos.workOrders.resolution(id))?.verified).toBe(false);
  });

  it("refuses to resolve an Open order", async () => {
    viewAs("MaintenanceLead");
    const result = await resolveWorkOrder({ ...RESOLVE, workOrderId: (await wo(30)).id });
    expect(result).toMatchObject({ ok: false, error: "invalid-transition" });
  });
});
