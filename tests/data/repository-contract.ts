import { beforeEach, describe, expect, it } from "vitest";
import {
  ActiveWorkOrderExistsError,
  StaleWorkOrderError,
  WorkOrderNotFoundError,
  WorkOrderStepNotFoundError,
  type Repositories,
} from "@/data";
import type { Role } from "@/domain/enums";
import type { Anomaly, WorkOrderResolution } from "@/domain/types";
import { buildWorkOrder, transitionWorkOrder, type BuiltWorkOrder } from "@/domain/workOrder";

// One set of behaviours every implementation of the repositories must have
// (ticket GI-12). tests/data/memory-repositories.test.ts runs it on the
// in-memory fakes; tests/integration/repositories.test.ts runs it on Postgres
// against a seeded Neon branch. Each test starts from Reset demo.
//
// Not a *.test.ts file, so Vitest only runs it through those two files.

const NOW = "2026-12-02T23:59:59+08:00";
const LATER = "2026-12-03T09:15:00+08:00";
const LATEST = "2026-12-03T16:40:00+08:00";

/** The seeded A-101, A-102 and A-105 anomalies (no seeded work order). */
const ANOMALIES = {
  a101: anomaly("A-101", "ahu-overconsumption", "bsi-ahu-3", "bsi-johor", "2026-11-27T14:00:00+08:00", "critical"),
  a102: anomaly("A-102", "off-hours-load", "bsi-lighting-lp2", "bsi-johor", "2026-11-30T22:00:00+08:00", "medium"),
  a105: anomaly("A-105", "continuous-baseload-creep", "bsi-cold-chain", "bsi-johor", "2026-11-21T00:00:00+08:00", "low"),
};

function anomaly(
  label: string,
  ruleId: Anomaly["ruleId"],
  meterId: string,
  complexId: string,
  start: string,
  severity: Anomaly["severity"],
): Anomaly {
  return {
    id: `${ruleId}:${meterId}:${start}`,
    label,
    meterId,
    complexId,
    ruleId,
    severity,
    start,
    end: null,
    observed: 278,
    expected: 202,
    excess: 76,
    likelyCause: "Test cause",
  };
}

function build(a: Anomaly, role: Role = "FacilityManager"): BuiltWorkOrder {
  return buildWorkOrder(
    a,
    {
      anomalyId: a.id,
      title: `Investigate ${a.label}`,
      assigneeTeamId: "mechanical-team-a",
      dueDate: "2026-12-09",
      steps: ["Check the schedule", "Inspect the filters", "Confirm the readings"],
      notes: undefined,
    },
    { id: crypto.randomUUID(), now: NOW, raisedByRole: role },
  );
}

export function repositoryContract(name: string, getRepos: () => Repositories): void {
  describe(`${name}: reference data`, () => {
    it("reads the portfolio row", async () => {
      expect(await getRepos().complexes.getPortfolio()).toEqual({ complexCount: 19, annualSpendRM: 26_870_000 });
    });

    it("lists only the pilot site (GI-34)", async () => {
      const complexes = await getRepos().complexes.listComplexes();
      expect(complexes.map((c) => c.id)).toEqual(["bsi-johor"]);
    });

    it("gets a complex with its meters, or null", async () => {
      const bsi = await getRepos().complexes.getComplex("bsi-johor");
      expect(bsi?.shortName).toBe("BSI Johor");
      expect(bsi?.meters.map((m) => m.id)).toEqual([
        "bsi-ahu-1",
        "bsi-ahu-3",
        "bsi-chiller-plant",
        "bsi-cold-chain",
        "bsi-lighting-lp2",
        "bsi-other-loads",
        "bsi-water-main",
      ]);
      expect(await getRepos().complexes.getComplex("nowhere")).toBeNull();
    });

    it("lists meters, all or one complex's, and gets one", async () => {
      const { complexes } = getRepos();
      expect(await complexes.listMeters()).toHaveLength(7);
      expect(await complexes.listMeters("bsi-johor")).toHaveLength(7);
      expect(await complexes.listMeters("nowhere")).toEqual([]);
      expect(await complexes.getMeter("bsi-water-main")).toMatchObject({ utility: "water", unit: "m3" });
      expect(await complexes.getMeter("no-such-meter")).toBeNull();
    });

    it("reads a meter's readings in a half-open window, oldest first, in +08:00 time", async () => {
      const window = { from: new Date("2026-12-02T00:00:00+08:00"), to: new Date("2026-12-03T00:00:00+08:00") };
      const readings = await getRepos().readings.forMeter("bsi-ahu-3", window);
      expect(readings).toHaveLength(24);
      expect(readings[0].timestamp).toBe("2026-12-02T00:00:00+08:00");
      expect(readings[23].timestamp).toBe("2026-12-02T23:00:00+08:00");
      expect(readings.every((r) => r.meterId === "bsi-ahu-3" && r.value >= 0)).toBe(true);

      // `to` is excluded: a one-hour window holds exactly one reading.
      const hour = { from: new Date("2026-12-02T05:00:00+08:00"), to: new Date("2026-12-02T06:00:00+08:00") };
      expect(await getRepos().readings.forMeter("bsi-ahu-3", hour)).toHaveLength(1);
    });

    it("reads several meters at once, by meter then time", async () => {
      const window = { from: new Date("2026-12-02T00:00:00+08:00"), to: new Date("2026-12-02T03:00:00+08:00") };
      const readings = await getRepos().readings.forMeters(["bsi-water-main", "bsi-ahu-3"], window);
      expect(readings.map((r) => `${r.meterId} ${r.timestamp.slice(11, 13)}`)).toEqual([
        "bsi-ahu-3 00",
        "bsi-ahu-3 01",
        "bsi-ahu-3 02",
        "bsi-water-main 00",
        "bsi-water-main 01",
        "bsi-water-main 02",
      ]);
      expect(await getRepos().readings.forMeters([], window)).toEqual([]);
    });
  });

  describe(`${name}: work orders`, () => {
    beforeEach(async () => {
      expect(await getRepos().workOrders.reset()).toEqual({ workOrders: 5, nextNumber: 31 });
    });

    it("lists the seeded orders newest first, and filters them", async () => {
      const store = getRepos().workOrders;
      expect((await store.list()).map((o) => o.number)).toEqual([30, 29, 27, 25, 22]);
      expect((await store.list({ status: ["Open", "InProgress"] })).map((o) => o.number)).toEqual([30, 29]);
      expect((await store.list({ complexId: "bsi-johor", status: ["Resolved"] })).map((o) => o.number)).toEqual([27, 25, 22]);
      expect(await store.list({ complexId: "nowhere" })).toEqual([]);
      expect(await store.list({ status: [] })).toEqual([]);
      const byAnomaly = await store.list({ anomalyId: "water-surge:bsi-water-main:2026-11-29T01:00:00+08:00" });
      expect(byAnomaly.map((o) => o.anomalyLabel)).toEqual(["A-103"]);
    });

    it("gets an order by id or display number, and null for unknown ones", async () => {
      const store = getRepos().workOrders;
      const wo30 = await store.getByNumber(30);
      expect(wo30).toMatchObject({ number: 30, status: "Open", anomalyLabel: "A-103" });
      expect(await store.get(wo30!.id)).toEqual(wo30);
      expect(await store.get(crypto.randomUUID())).toBeNull();
      expect(await store.get("not-a-uuid")).toBeNull();
      expect(await store.getByNumber(999)).toBeNull();
    });

    it("reads a seeded order's steps, notes, events and resolution", async () => {
      const store = getRepos().workOrders;
      const wo22 = (await store.getByNumber(22))!;
      expect((await store.steps(wo22.id)).map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
      expect(await store.notes(wo22.id)).toHaveLength(1);
      expect((await store.events(wo22.id)).map((e) => `${e.fromStatus}→${e.toStatus}`)).toEqual([
        "null→Open",
        "Open→InProgress",
        "InProgress→Resolved",
      ]);
      expect(await store.resolution(wo22.id)).toMatchObject({ workOrderId: wo22.id, rootCause: expect.any(String) });
      expect(await store.resolution((await store.getByNumber(30))!.id)).toBeNull();
    });

    it("lists teams by name", async () => {
      expect((await getRepos().workOrders.teams()).map((t) => t.name)).toEqual([
        "BMS contractor",
        "Mechanical team A",
        "Mechanical team B",
        "Plumbing contractor",
      ]);
    });

    it("creates WO-031 with its checklist, creation event and notes", async () => {
      const store = getRepos().workOrders;
      expect(await store.peekNextNumber()).toBe(31);
      const built = build(ANOMALIES.a101);
      const created = await store.create(built, [
        { workOrderId: built.order.id, author: "Facility Manager", text: "Raised from A-101", createdAt: NOW },
      ]);

      expect(created.order).toEqual({ ...built.order, number: 31 });
      expect(created.steps.map((s) => [s.position, s.text])).toEqual(built.steps.map((s) => [s.position, s.text]));
      expect(created.event).toMatchObject({ fromStatus: null, toStatus: "Open", actorRole: "FacilityManager", at: NOW });
      expect(created.notes).toEqual([expect.objectContaining({ text: "Raised from A-101" })]);

      expect(await store.get(built.order.id)).toEqual(created.order);
      expect(await store.steps(built.order.id)).toEqual(created.steps);
      expect(await store.events(built.order.id)).toEqual([created.event]);
      expect(await store.notes(built.order.id)).toEqual(created.notes);
      expect(await store.peekNextNumber()).toBe(32);
    });

    it("gives two orders created at the same time different display numbers", async () => {
      const store = getRepos().workOrders;
      const [a, b] = await Promise.all([store.create(build(ANOMALIES.a102)), store.create(build(ANOMALIES.a105))]);
      expect([a.order.number, b.order.number].sort()).toEqual([31, 32]);
    });

    it("refuses a second active order for the same anomaly and writes nothing", async () => {
      const store = getRepos().workOrders;
      await store.create(build(ANOMALIES.a101));
      const second = build(ANOMALIES.a101);
      await expect(store.create(second)).rejects.toBeInstanceOf(ActiveWorkOrderExistsError);
      expect(await store.get(second.order.id)).toBeNull();
      expect(await store.steps(second.order.id)).toEqual([]);
      expect(await store.list()).toHaveLength(6);
    });

    it("saves a status change and its event together", async () => {
      const store = getRepos().workOrders;
      const created = await store.create(build(ANOMALIES.a101));
      const started = await store.transition(
        transitionWorkOrder(created.order, "InProgress", { now: LATER, actorRole: "MaintenanceLead" }),
      );
      expect(started.order).toMatchObject({ status: "InProgress", startedAt: LATER, updatedAt: LATER, number: 31 });
      expect(started.event).toMatchObject({ fromStatus: "Open", toStatus: "InProgress", actorRole: "MaintenanceLead" });
      expect(await store.get(created.order.id)).toEqual(started.order);
      expect((await store.events(created.order.id)).map((e) => e.toStatus)).toEqual(["Open", "InProgress"]);

      const reopened = await store.transition(
        transitionWorkOrder(started.order, "Open", { now: LATEST, actorRole: "MaintenanceLead" }),
      );
      expect(reopened.order).toMatchObject({ status: "Open", startedAt: LATER });
    });

    it("writes neither the status nor the event when the event cannot be saved", async () => {
      const store = getRepos().workOrders;
      const created = await store.create(build(ANOMALIES.a101));
      const change = transitionWorkOrder(created.order, "InProgress", { now: LATER, actorRole: "MaintenanceLead" });
      // Not a role: the status update succeeds, then the event insert fails.
      const broken = { ...change, event: { ...change.event, actorRole: "Janitor" as Role } };
      await expect(store.transition(broken)).rejects.toThrow();
      expect(await store.get(created.order.id)).toEqual(created.order);
      expect(await store.events(created.order.id)).toHaveLength(1);
    });

    it("refuses a change made from a status the order has already left", async () => {
      const store = getRepos().workOrders;
      const created = await store.create(build(ANOMALIES.a101));
      const change = transitionWorkOrder(created.order, "InProgress", { now: LATER, actorRole: "MaintenanceLead" });
      await store.transition(change);
      await expect(store.transition(change)).rejects.toBeInstanceOf(StaleWorkOrderError);
      expect(await store.events(created.order.id)).toHaveLength(2);
    });

    it("refuses a change to an order that does not exist", async () => {
      const store = getRepos().workOrders;
      const ghost = { ...build(ANOMALIES.a101).order, number: 99 };
      const change = transitionWorkOrder(ghost, "InProgress", { now: LATER, actorRole: "MaintenanceLead" });
      await expect(store.transition(change)).rejects.toBeInstanceOf(WorkOrderNotFoundError);
    });

    it("resolves only through resolve(), storing the resolution with the change", async () => {
      const store = getRepos().workOrders;
      const created = await store.create(build(ANOMALIES.a101));
      const started = await store.transition(
        transitionWorkOrder(created.order, "InProgress", { now: LATER, actorRole: "MaintenanceLead" }),
      );
      const change = transitionWorkOrder(started.order, "Resolved", { now: LATEST, actorRole: "MaintenanceLead" });
      await expect(store.transition(change)).rejects.toBeInstanceOf(RangeError);

      const resolution: WorkOrderResolution = {
        workOrderId: created.order.id,
        summary: "Cleaned the filters and reset the set point",
        resolvedOn: "2026-12-03",
        rootCause: "clogged-filters",
        verified: true,
        avoidedKWh: 55_200,
        avoidedM3: 0,
        savedRM: 28_152,
        avoidedKgCO2e: 41_952,
        assumptions: ["30 days avoided"],
      };
      const resolved = await store.resolve(change, resolution);
      expect(resolved.order).toMatchObject({ status: "Resolved", resolvedAt: LATEST });
      expect(resolved.resolution).toEqual(resolution);
      expect(await store.resolution(created.order.id)).toEqual(resolution);
      expect(await store.list({ status: ["Open", "InProgress"] })).toHaveLength(2);

      const inRange = await store.listResolutions({ from: "2026-12-01", to: "2026-12-31" });
      expect(inRange.map((r) => r.workOrderId)).toEqual([created.order.id]);
      expect(await store.listResolutions()).toHaveLength(4);

      // A resolved order no longer blocks a new one for the same anomaly.
      expect((await store.create(build(ANOMALIES.a101))).order.number).toBe(32);
    });

    it("ticks and unticks a step", async () => {
      const store = getRepos().workOrders;
      const created = await store.create(build(ANOMALIES.a101));
      const step = created.steps[1];
      const ticked = await store.updateStep({
        workOrderId: created.order.id,
        stepId: step.id,
        doneAt: LATER,
        doneByRole: "MaintenanceLead",
        note: "Filters replaced",
      });
      expect(ticked).toEqual({ ...step, doneAt: LATER, doneByRole: "MaintenanceLead", note: "Filters replaced" });
      const unticked = await store.updateStep({
        workOrderId: created.order.id,
        stepId: step.id,
        doneAt: null,
        doneByRole: null,
        note: null,
      });
      expect(unticked).toEqual(step);
      expect(await store.steps(created.order.id)).toEqual(created.steps);

      const wo30 = (await store.getByNumber(30))!;
      await expect(
        store.updateStep({ workOrderId: wo30.id, stepId: step.id, doneAt: null, doneByRole: null, note: null }),
      ).rejects.toBeInstanceOf(WorkOrderStepNotFoundError);
    });

    it("adds a note, and refuses one for an unknown order", async () => {
      const store = getRepos().workOrders;
      const wo30 = (await store.getByNumber(30))!;
      const note = await store.addNote({ workOrderId: wo30.id, author: "Maintenance Lead", text: "On site", createdAt: LATER });
      expect(note).toMatchObject({ workOrderId: wo30.id, text: "On site", createdAt: LATER });
      expect((await store.notes(wo30.id)).map((n) => n.text)).toEqual(["On site"]);
      await expect(
        store.addNote({ workOrderId: crypto.randomUUID(), author: "X", text: "Lost", createdAt: LATER }),
      ).rejects.toBeInstanceOf(WorkOrderNotFoundError);
    });

    it("reset removes orders created in the app", async () => {
      const store = getRepos().workOrders;
      await store.create(build(ANOMALIES.a101));
      expect(await store.reset()).toEqual({ workOrders: 5, nextNumber: 31 });
      expect((await store.list()).map((o) => o.number)).toEqual([30, 29, 27, 25, 22]);
      expect(await store.peekNextNumber()).toBe(31);
    });
  });
}
