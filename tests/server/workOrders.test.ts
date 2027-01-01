import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Repositories, WorkOrderStore } from "@/data";
import { kgToTonnes } from "@/domain/savings";
import type { Anomaly, ComplexId } from "@/domain/types";
import { buildWorkOrder } from "@/domain/workOrder";
import type { ComplexAnalysis } from "@/server/monitoring/analysis";
import { analyseComplex } from "@/server/monitoring/analysis";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import {
  createWorkOrder,
  listWorkOrders,
  previewSavings,
  reopenWorkOrder,
  resolveWorkOrder,
  startWork,
  WorkOrderServiceError,
  type CreateWorkOrderFields,
  type WorkOrderDeps,
  type WorkOrderTab,
} from "@/server/workOrders";
import { seededRepositories } from "./seed-repos";

// GI-14: the work-order service on the seed, with in-memory repositories in
// place of Postgres and the uncached analysis in place of the cached one.

const DEMO_NOW = "2026-12-02T23:59:59+08:00";
const A101 = "ahu-overconsumption:bsi-ahu-3:2026-11-27T14:00:00+08:00";

// Readings never change, so one analysis per complex serves every test.
const analyses = new Map<string, Promise<ComplexAnalysis | null>>();

function deps(repos: Repositories = seededRepositories()): WorkOrderDeps {
  return {
    repos,
    analyse: (id: ComplexId, now: string, days: number) => {
      const key = `${id}|${now}|${days}`;
      if (!analyses.has(key)) analyses.set(key, analyseComplex(repos, id, now, days));
      return analyses.get(key)!;
    },
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
    newId: randomUUID,
  };
}

const FORM: CreateWorkOrderFields = {
  title: "Fix AHU-3 overconsumption",
  assigneeTeamId: "mechanical-team-a",
  dueDate: "2026-12-04",
};

async function failure(promise: Promise<unknown>): Promise<WorkOrderServiceError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WorkOrderServiceError);
  return error as WorkOrderServiceError;
}

async function orderByNumber(d: WorkOrderDeps, number: number) {
  const order = await d.repos.workOrders.getByNumber(number);
  if (!order) throw new Error(`WO-${number} is not in the seed`);
  return order;
}

/** WO-031 from A-101, started by the Maintenance Lead. */
async function startedWo031(d: WorkOrderDeps) {
  const created = await createWorkOrder("A-101", FORM, "FacilityManager", d);
  await startWork(created.order.id, "MaintenanceLead", d);
  return created.order.id;
}

const RESOLVE = {
  summary: "Replaced clogged filters and reset the VSD.",
  resolvedOn: "2026-12-02",
  rootCause: "clogged-filters",
  verified: false,
} as const;

// ------------------------------------------------------------------ create

describe("createWorkOrder", () => {
  it("from A-101 gives WO-031, Open, Critical, BSI, with the playbook's 5 steps", async () => {
    const d = deps();
    const { order, steps, event } = await createWorkOrder("A-101", FORM, "FacilityManager", d);
    expect(order).toMatchObject({
      number: 31,
      status: "Open",
      severity: "critical",
      complexId: "bsi-johor",
      meterId: "bsi-ahu-3",
      anomalyId: A101,
      anomalyLabel: "A-101",
      title: FORM.title,
      assigneeTeamId: "mechanical-team-a",
      dueDate: "2026-12-04",
      raisedByRole: "FacilityManager",
    });
    expect(steps).toHaveLength(5);
    expect(steps.map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
    expect(event).toMatchObject({ fromStatus: null, toStatus: "Open", actorRole: "FacilityManager" });
  });

  it("copies the playbook exactly when no steps are sent, and the dialog's edited steps when they are", async () => {
    const d = deps();
    const fromPlaybook = await createWorkOrder(A101, FORM, "FacilityManager", d);
    const playbook = fromPlaybook.steps.map((s) => s.text);
    expect(playbook.every((t) => t.length > 0)).toBe(true);

    const d2 = deps();
    const edited = await createWorkOrder("A-101", { ...FORM, steps: ["Check filters", "Reset VSD"] }, "MaintenanceLead", d2);
    expect(edited.steps.map((s) => s.text)).toEqual(["Check filters", "Reset VSD"]);
    expect(edited.order.raisedByRole).toBe("MaintenanceLead");
  });

  it("saves the form's note as the first note, by the assigned team", async () => {
    const d = deps();
    const { order, notes } = await createWorkOrder("A-101", { ...FORM, notes: "Night shift only" }, "FacilityManager", d);
    expect(notes).toMatchObject([{ author: "Mechanical team A", text: "Night shift only", createdAt: order.createdAt }]);
    expect(await d.repos.workOrders.notes(order.id)).toHaveLength(1);
  });

  it("is rejected when the anomaly already has an active order, naming it", async () => {
    const error = await failure(createWorkOrder("A-103", FORM, "FacilityManager", deps()));
    expect(error.code).toBe("active-order-exists");
    expect(error.message).toContain("WO-030");
  });

  it("is rejected a second time for the same anomaly", async () => {
    const d = deps();
    await createWorkOrder("A-101", FORM, "FacilityManager", d);
    expect((await failure(createWorkOrder("A-101", FORM, "FacilityManager", d))).code).toBe("active-order-exists");
  });

  it("is allowed again once the anomaly's order is resolved", async () => {
    const d = deps();
    const id = await startedWo031(d);
    await resolveWorkOrder(id, RESOLVE, "MaintenanceLead", d);
    const again = await createWorkOrder("A-101", FORM, "FacilityManager", d);
    expect(again.order.number).toBe(32);
  });

  it("is rejected for an anomaly the rules do not find", async () => {
    expect((await failure(createWorkOrder("A-999", FORM, "FacilityManager", deps()))).code).toBe("anomaly-not-found");
    // A-088 has a resolved seeded order but is not in the readings.
    expect((await failure(createWorkOrder("A-088", FORM, "FacilityManager", deps()))).code).toBe("anomaly-not-found");
  });

  it("is rejected for an unknown team, with a field error", async () => {
    const error = await failure(createWorkOrder("A-101", { ...FORM, assigneeTeamId: "nobody" }, "FacilityManager", deps()));
    expect(error.code).toBe("invalid-input");
    expect(error.fieldErrors).toEqual({ assigneeTeamId: ["Choose a team from the list"] });
  });
});

// ---------------------------------------------------- start, reopen, events

describe("startWork and reopenWorkOrder", () => {
  it("move WO-030 Open → In progress → Open, each with an event naming the role", async () => {
    const d = deps();
    const wo30 = await orderByNumber(d, 30);
    const started = await startWork(wo30.id, "MaintenanceLead", d);
    expect(started.order.status).toBe("InProgress");
    expect(started.order.startedAt).not.toBeNull();
    expect(started.event).toMatchObject({ fromStatus: "Open", toStatus: "InProgress", actorRole: "MaintenanceLead" });

    const reopened = await reopenWorkOrder(wo30.id, "FacilityManager", d);
    expect(reopened.order.status).toBe("Open");
    expect(reopened.event).toMatchObject({ fromStatus: "InProgress", toStatus: "Open", actorRole: "FacilityManager" });
  });

  it("reject moves the state machine does not allow", async () => {
    const d = deps();
    const wo27 = await orderByNumber(d, 27); // Resolved
    const wo30 = await orderByNumber(d, 30); // Open
    expect((await failure(startWork(wo27.id, "MaintenanceLead", d))).code).toBe("invalid-transition");
    expect((await failure(reopenWorkOrder(wo27.id, "MaintenanceLead", d))).code).toBe("invalid-transition");
    expect((await failure(reopenWorkOrder(wo30.id, "MaintenanceLead", d))).code).toBe("invalid-transition");
  });

  it("report an unknown order as not found", async () => {
    expect((await failure(startWork(randomUUID(), "MaintenanceLead", deps()))).code).toBe("not-found");
  });

  it("report a change someone else made first as stale", async () => {
    const d = deps();
    const wo30 = await orderByNumber(d, 30);
    // This viewer read WO-030 while it was Open; another viewer starts it first.
    const staleStore: WorkOrderStore = Object.create(d.repos.workOrders, {
      get: { value: async () => wo30 },
    });
    await startWork(wo30.id, "MaintenanceLead", d);
    const error = await failure(startWork(wo30.id, "MaintenanceLead", { ...d, repos: { ...d.repos, workOrders: staleStore } }));
    expect(error.code).toBe("stale");
  });
});

describe("every status change writes an event with the role that made it", () => {
  it("create, start, reopen, start, resolve", async () => {
    const d = deps();
    const { order } = await createWorkOrder("A-101", FORM, "FacilityManager", d);
    await startWork(order.id, "MaintenanceLead", d);
    await reopenWorkOrder(order.id, "FacilityManager", d);
    await startWork(order.id, "MaintenanceLead", d);
    await resolveWorkOrder(order.id, RESOLVE, "MaintenanceLead", d);
    const events = await d.repos.workOrders.events(order.id);
    expect(events.map((e) => [e.fromStatus, e.toStatus, e.actorRole])).toEqual([
      [null, "Open", "FacilityManager"],
      ["Open", "InProgress", "MaintenanceLead"],
      ["InProgress", "Open", "FacilityManager"],
      ["Open", "InProgress", "MaintenanceLead"],
      ["InProgress", "Resolved", "MaintenanceLead"],
    ]);
  });
});

// ----------------------------------------------------------------- resolve

describe("resolveWorkOrder", () => {
  it("stores RM 25,061, 55,200 kWh and 40.8 tCO₂e for WO-031", async () => {
    const d = deps();
    const id = await startedWo031(d);
    const { order, resolution } = await resolveWorkOrder(id, RESOLVE, "MaintenanceLead", d);
    expect(order.status).toBe("Resolved");
    expect(resolution.savedRM).toBeCloseTo(25_060.8, 6);
    expect(resolution.avoidedKWh).toBeCloseTo(55_200, 6);
    expect(resolution.avoidedM3).toBe(0);
    expect(kgToTonnes(resolution.avoidedKgCO2e).toFixed(1)).toBe("40.8");
    expect(resolution.assumptions).toContain("Excess avoided: 1840 kWh/day × 30 days");
    expect(resolution.assumptions).toContain("Daily excess rounded to the nearest 10 kWh");

    const stored = await d.repos.workOrders.resolution(id);
    expect(stored).toEqual(resolution);
  });

  it("stores the form's fields and the user's tick, and returns what verifyRecovery found", async () => {
    const d = deps();
    const id = await startedWo031(d);
    const { resolution, recovery } = await resolveWorkOrder(id, { ...RESOLVE, verified: true }, "MaintenanceLead", d);
    expect(resolution).toMatchObject({
      summary: RESOLVE.summary,
      resolvedOn: "2026-12-02",
      rootCause: "clogged-filters",
      verified: true,
    });
    // A-101 is still running at the demo date, so the check says not recovered;
    // it informs the tick and never blocks resolving.
    expect(recovery?.status).toBe("not-recovered");
    expect(recovery?.hours).toHaveLength(6);
  });

  it("is rejected for an order that is not In progress", async () => {
    const d = deps();
    const { order } = await createWorkOrder("A-101", FORM, "FacilityManager", d);
    expect((await failure(resolveWorkOrder(order.id, RESOLVE, "MaintenanceLead", d))).code).toBe("invalid-transition");
    const wo27 = await orderByNumber(d, 27);
    expect((await failure(resolveWorkOrder(wo27.id, RESOLVE, "MaintenanceLead", d))).code).toBe("invalid-transition");
    expect((await d.repos.workOrders.get(order.id))?.status).toBe("Open");
  });

  it("is rejected when the rules no longer find the anomaly, and nothing is saved", async () => {
    const d = deps();
    const id = await ghostOrder(d, "InProgress");
    const error = await failure(resolveWorkOrder(id, RESOLVE, "MaintenanceLead", d));
    expect(error.code).toBe("anomaly-not-found");
    expect((await d.repos.workOrders.get(id))?.status).toBe("InProgress");
    expect(await d.repos.workOrders.resolution(id)).toBeNull();
  });
});

/** An order for an anomaly the rules do not find (e.g. after the meter was fixed). */
async function ghostOrder(d: WorkOrderDeps, status: "Open" | "InProgress"): Promise<string> {
  const ghost: Anomaly = {
    id: "ahu-overconsumption:bsi-ahu-3:2026-11-01T00:00:00+08:00",
    label: "A-150",
    ruleId: "ahu-overconsumption",
    complexId: "bsi-johor",
    meterId: "bsi-ahu-3",
    start: "2026-11-01T00:00:00+08:00",
    end: "2026-11-02T00:00:00+08:00",
    severity: "high",
    observed: 250,
    expected: 200,
    excess: 50,
    likelyCause: "Filters",
  };
  const id = randomUUID();
  const built = buildWorkOrder(
    ghost,
    { anomalyId: ghost.id, title: "Old AHU-3 issue", assigneeTeamId: "mechanical-team-a", dueDate: "2026-12-10", steps: ["Check"], notes: undefined },
    { id, now: DEMO_NOW, raisedByRole: "FacilityManager" },
  );
  await d.repos.workOrders.create(built);
  if (status === "InProgress") await startWork(id, "MaintenanceLead", d);
  return id;
}

// ----------------------------------------------------------------- preview

describe("previewSavings", () => {
  it("estimates what resolving WO-031 would store, with the recovery check for the dialog", async () => {
    const d = deps();
    const { order } = await createWorkOrder("A-101", FORM, "FacilityManager", d);
    const preview = await previewSavings(order.id, d);
    expect(preview.kind).toBe("estimate");
    if (preview.kind !== "estimate") return;
    expect(preview.perDay).toBe(1840);
    expect(preview.unit).toBe("kWh");
    expect(preview.estimate.savedRM).toBeCloseTo(25_060.8, 6);
    expect(preview.recovery?.status).toBe("not-recovered");
  });

  it("gives the stored savings of a resolved order, unchanged", async () => {
    const d = deps();
    const wo27 = await orderByNumber(d, 27);
    const preview = await previewSavings(wo27.id, d);
    expect(preview).toEqual({ kind: "stored", resolution: await d.repos.workOrders.resolution(wo27.id) });
    if (preview.kind === "stored") expect(preview.resolution.savedRM).toBeCloseTo(3_541.2, 6);
  });

  it("estimates water in m³ with no CO₂e (WO-030, A-103)", async () => {
    const d = deps();
    const preview = await previewSavings((await orderByNumber(d, 30)).id, d);
    if (preview.kind !== "estimate") throw new Error(preview.kind);
    expect(preview.unit).toBe("m3");
    expect(preview.perDay).toBe(100);
    expect(preview.estimate.avoidedM3).toBe(3_000);
    expect(preview.estimate.savedRM).toBeCloseTo(15_900, 6);
    expect(preview.estimate.avoidedKgCO2e).toBe(0);
  });

  it("says unavailable when the rules no longer find the anomaly", async () => {
    const d = deps();
    const preview = await previewSavings(await ghostOrder(d, "Open"), d);
    expect(preview).toMatchObject({ kind: "unavailable" });
  });

  it("reports an unknown order as not found", async () => {
    expect((await failure(previewSavings(randomUUID(), deps()))).code).toBe("not-found");
  });
});

// -------------------------------------------------------------------- list

describe("listWorkOrders", () => {
  it("after creating WO-031 shows the mockup's tabs: All 6, Active 3, Resolved 3", async () => {
    const d = deps();
    await createWorkOrder("A-101", FORM, "FacilityManager", d);
    const all = await listWorkOrders({}, d);
    expect(all.counts).toEqual({ all: 6, active: 3, resolved: 3 });
    expect(all.items.map((i) => i.label)).toEqual(["WO-031", "WO-030", "WO-029", "WO-027", "WO-025", "WO-022"]);

    const active = await listWorkOrders({ tab: "active" }, d);
    expect(active.items.map((i) => i.label)).toEqual(["WO-031", "WO-030", "WO-029"]);
    expect(active.items[0]).toMatchObject({
      title: FORM.title,
      anomalyLabel: "A-101",
      complexShortName: "BSI Johor",
      meterName: "AHU-3",
      severity: "critical",
      status: "Open",
      assigneeTeamName: "Mechanical team A",
      dueDate: "2026-12-04",
    });
    expect((await listWorkOrders({ tab: "resolved" }, d)).items.map((i) => i.label)).toEqual(["WO-027", "WO-025", "WO-022"]);
  });

  it("lists recently resolved orders newest first, with RM saved", async () => {
    const { recentlyResolved } = await listWorkOrders({}, deps());
    expect(recentlyResolved.map((r) => [r.label, r.complexShortName, r.resolvedOn, Math.round(r.savedRM)])).toEqual([
      ["WO-027", "BSI Johor", "2026-11-12", 3_541],
      ["WO-025", "BSI Johor", "2026-11-04", 7_355],
      ["WO-022", "BSI Johor", "2026-10-28", 3_498],
    ]);
  });

  it("puts a newly resolved order at the top of recently resolved", async () => {
    const d = deps();
    const id = await startedWo031(d);
    await resolveWorkOrder(id, RESOLVE, "MaintenanceLead", d);
    const { recentlyResolved, counts } = await listWorkOrders({}, d);
    expect(recentlyResolved[0]).toMatchObject({ label: "WO-031", resolvedOn: "2026-12-02" });
    expect(Math.round(recentlyResolved[0].savedRM)).toBe(25_061);
    expect(counts).toEqual({ all: 6, active: 2, resolved: 4 });
  });

  it("combines complex, severity and search filters", async () => {
    const d = deps();
    await createWorkOrder("A-101", FORM, "FacilityManager", d);
    const bsi = await listWorkOrders({ complexId: "bsi-johor" }, d);
    expect(bsi.items.map((i) => i.label)).toEqual(["WO-031", "WO-030", "WO-029", "WO-027", "WO-025", "WO-022"]);
    expect(bsi.counts).toEqual({ all: 6, active: 3, resolved: 3 });
    const elsewhere = await listWorkOrders({ complexId: "other-site" }, d);
    expect(elsewhere.items).toEqual([]);
    expect(elsewhere.recentlyResolved).toEqual([]);

    const bsiCritical = await listWorkOrders({ complexId: "bsi-johor", severity: "critical" }, d);
    expect(bsiCritical.items.map((i) => i.label)).toEqual(["WO-031", "WO-030"]);

    const ahu = await listWorkOrders({ search: "ahu" }, d);
    expect(ahu.items.map((i) => i.label)).toEqual(["WO-031", "WO-025"]);
    const criticalAhu = await listWorkOrders({ search: "ahu", complexId: "bsi-johor", severity: "critical" }, d);
    expect(criticalAhu.items.map((i) => i.label)).toEqual(["WO-031"]);
    expect(criticalAhu.recentlyResolved).toEqual([]);
  });

  it("searches by WO number, anomaly label, title and equipment", async () => {
    const d = deps();
    const labels = async (search: string) => (await listWorkOrders({ search }, d)).items.map((i) => i.label);
    expect(await labels("WO-030")).toEqual(["WO-030"]);
    expect(await labels("A-104")).toEqual(["WO-029"]);
    expect(await labels("cistern")).toEqual(["WO-022"]);
    expect(await labels("water main")).toEqual(["WO-030", "WO-022"]);
    expect(await labels("   ")).toHaveLength(5);
    expect(await labels("no such thing")).toEqual([]);
  });

  it("has counts per tab that match each tab's list, for every filter combination", async () => {
    const d = deps();
    await createWorkOrder("A-101", FORM, "FacilityManager", d);
    const tabs: WorkOrderTab[] = ["all", "active", "resolved"];
    for (const complexId of [undefined, "bsi-johor", "other-site"] as const) {
      for (const severity of [undefined, "critical", "high", "medium", "low"] as const) {
        for (const search of [undefined, "ahu", "wo-02"]) {
          const lists = await Promise.all(tabs.map((tab) => listWorkOrders({ tab, complexId, severity, search }, d)));
          for (const list of lists) {
            expect(list.counts[list.tab]).toBe(list.items.length);
            expect(list.counts).toEqual(lists[0].counts);
          }
          expect(lists[0].counts.all).toBe(lists[0].counts.active + lists[0].counts.resolved);
        }
      }
    }
  });
});
