import { Pool } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import { afterAll, describe, expect, it } from "vitest";
import { readSeedFiles } from "../../scripts/load-seed";
import { readDatabaseUrl } from "@/db/client";
import { resetDemo } from "@/db/reset";
import * as schema from "@/db/schema";
import {
  isSeeded,
  loadSeed,
  parseSeed,
  runSeed,
  seedFingerprint,
  SeedValidationError,
  storedSeedFingerprint,
  type RawSeedFiles,
} from "@/db/seed";

// GI-11 against a real, migrated Neon branch: a throwaway branch in CI, or the
// `dev` branch locally (`npm run test:db`). Unlike constraints.test.ts these
// tests COMMIT: they load the seed and run Reset demo, so the branch ends in
// the seeded state with only the five seeded work orders. Never point this at
// production `main`.

const pool = new Pool({ connectionString: readDatabaseUrl() });
const db = drizzle({ client: pool });
afterAll(() => pool.end());

const SLOW = 120_000;
const files = readSeedFiles();
const seed = parseSeed(files);

const TABLES = {
  portfolio: "portfolio",
  complexes: "complexes",
  meters: "meters",
  readings: "readings",
  teams: "teams",
  workOrders: "work_orders",
  steps: "work_order_steps",
  notes: "work_order_notes",
  events: "work_order_events",
  resolutions: "work_order_resolutions",
} as const;

async function rowCounts(): Promise<Record<keyof typeof TABLES, number>> {
  const counts = {} as Record<keyof typeof TABLES, number>;
  for (const [key, table] of Object.entries(TABLES) as [keyof typeof TABLES, string][]) {
    const result = await db.execute<{ n: number }>(sql.raw(`select count(*)::int as n from ${table}`));
    counts[key] = result.rows[0].n;
  }
  return counts;
}

const seededCounts = {
  portfolio: 1,
  complexes: 1,
  meters: seed.meters.length,
  readings: 9_408,
  teams: seed.teams.length,
  workOrders: 5,
  steps: seed.workOrders.flatMap((o) => o.steps).length,
  notes: seed.workOrders.flatMap((o) => o.notes).length,
  events: seed.workOrders.flatMap((o) => o.events).length,
  resolutions: seed.workOrders.filter((o) => o.resolution).length,
};

/** Inserts a work order the way the app will: no number, so the sequence picks it. */
async function createWorkOrder(): Promise<number> {
  const [row] = await db
    .insert(schema.workOrders)
    .values({
      anomalyId: "test:gi-11:reset",
      anomalyLabel: "A-999",
      complexId: "bsi-johor",
      meterId: "bsi-water-main",
      title: "Created during the GI-11 test",
      severity: "low",
      raisedByRole: "FacilityManager",
    })
    .returning({ id: schema.workOrders.id, number: schema.workOrders.number });
  await db.insert(schema.workOrderNotes).values({ workOrderId: row.id, author: "Test", text: "Extra note" });
  return row.number;
}

describe("db:seed", () => {
  it(
    "loads the pilot site with all its meters and readings",
    async () => {
      await loadSeed(db, files);
      expect(await isSeeded(db)).toBe(true);
      const counts = await rowCounts();
      expect(counts.portfolio).toBe(1);
      expect(counts.complexes).toBe(1);
      expect(counts.meters).toBe(seededCounts.meters);
      expect(counts.readings).toBe(9_408);
      expect(counts.teams).toBe(seededCounts.teams);
    },
    SLOW,
  );

  it(
    "leaves the same row counts when run twice",
    async () => {
      const before = await rowCounts();
      await loadSeed(db, files);
      expect(await rowCounts()).toEqual(before);
    },
    SLOW,
  );

  it("writes nothing when a seed file fails validation", async () => {
    const before = await rowCounts();
    const broken: RawSeedFiles = { ...files, "meters.json": [{ id: "bad" }] };
    await expect(loadSeed(db, broken)).rejects.toBeInstanceOf(SeedValidationError);
    expect(await rowCounts()).toEqual(before);
  });
});

describe("db:seed --if-changed (GI-31)", () => {
  const ifChanged = { force: false, ifEmpty: false, ifChanged: true };

  /** data/ with one team renamed: a seed change a deploy should reload. */
  function changedFiles(): RawSeedFiles {
    const teams = structuredClone(files["teams.json"]) as { name: string }[];
    teams[0].name = `${teams[0].name} (GI-31 test)`;
    return { ...files, "teams.json": teams };
  }

  async function teamName(): Promise<string> {
    const [row] = await db
      .select({ name: schema.teams.name })
      .from(schema.teams)
      .where(sql`${schema.teams.id} = ${seed.teams[0].id}`);
    return row.name;
  }

  it("stores the fingerprint of the seed it loaded", async () => {
    expect(await storedSeedFingerprint(db)).toBe(seedFingerprint(files));
  });

  it("loads nothing when data/ has not changed", async () => {
    const before = await rowCounts();
    const run = await runSeed(db, files, ifChanged);
    expect(run).toEqual({ plan: { load: false, reason: "unchanged" }, counts: null });
    expect(await rowCounts()).toEqual(before);
  });

  it(
    "reloads a changed seed, stores its fingerprint and keeps work orders created in the app",
    async () => {
      // A CI branch is copied from `main`, which may hold an app-created order on a seeded anomaly.
      await resetDemo(db, {});
      const [created] = await db
        .insert(schema.workOrders)
        .values({
          anomalyId: "test:gi-31:reload",
          anomalyLabel: "A-998",
          complexId: "bsi-johor",
          meterId: "bsi-water-main",
          title: "Created during the GI-31 test",
          severity: "low",
          raisedByRole: "FacilityManager",
        })
        .returning({ id: schema.workOrders.id });

      try {
        const changed = changedFiles();
        const run = await runSeed(db, changed, ifChanged);
        expect(run.plan).toEqual({ load: true, reason: "changed" });
        expect(run.counts?.workOrders).toBe(5);
        expect(await teamName()).toMatch(/GI-31 test/);
        expect(await storedSeedFingerprint(db)).toBe(seedFingerprint(changed));

        const kept = await db
          .select({ id: schema.workOrders.id })
          .from(schema.workOrders)
          .where(sql`${schema.workOrders.id} = ${created.id}`);
        expect(kept).toHaveLength(1);

        // Back to the real seed files: changed again, so reloaded again.
        expect((await runSeed(db, files, ifChanged)).plan).toEqual({ load: true, reason: "changed" });
        expect(await teamName()).toBe(seed.teams[0].name);
        expect(await storedSeedFingerprint(db)).toBe(seedFingerprint(files));
      } finally {
        await db.delete(schema.workOrders).where(sql`${schema.workOrders.id} = ${created.id}`);
      }
    },
    SLOW,
  );
});

describe("a load over older data (GI-34)", () => {
  const orderIds = async () =>
    new Set((await db.select({ id: schema.workOrders.id }).from(schema.workOrders)).map((r) => r.id));

  /** An order created in the app, on any meter and anomaly. */
  async function appOrder(values: { anomalyId: string; complexId: string; meterId: string }): Promise<string> {
    const [row] = await db
      .insert(schema.workOrders)
      .values({ ...values, anomalyLabel: "A-997", title: "Created during the GI-34 test", severity: "low", raisedByRole: "FacilityManager" })
      .returning({ id: schema.workOrders.id });
    return row.id;
  }

  const seeded = (number: number) => {
    const order = seed.workOrders.find((o) => o.workOrder.number === number);
    if (!order) throw new Error(`WO-${number} is not in the seed`);
    return order;
  };

  it(
    "removes a complex that is no longer in the seed, with its meters, readings and orders, and keeps the rest",
    async () => {
      await resetDemo(db, {});
      const at = new Date("2026-12-02T00:00:00+08:00");
      await db.insert(schema.complexes).values({ ...seed.complexes[0], id: "old-site", name: "Old site", shortName: "Old" });
      const water = seed.meters.find((m) => m.id === "bsi-water-main")!;
      await db.insert(schema.meters).values([
        { ...water, id: "old-water-main", complexId: "old-site" },
        // A meter dropped from a complex that stays.
        { ...water, id: "bsi-old-meter" },
      ]);
      await db.insert(schema.readings).values([
        { meterId: "old-water-main", timestamp: at, value: 1 },
        { meterId: "bsi-old-meter", timestamp: at, value: 1 },
      ]);
      // WO-030 as an older seed left it: at the removed complex.
      const wo30 = seeded(30).workOrder.id;
      await db
        .update(schema.workOrders)
        .set({ complexId: "old-site", meterId: "old-water-main" })
        .where(eq(schema.workOrders.id, wo30));
      const atOldSite = await appOrder({ anomalyId: "test:gi-34:old", complexId: "old-site", meterId: "old-water-main" });
      const atOldMeter = await appOrder({ anomalyId: "test:gi-34:meter", complexId: "bsi-johor", meterId: "bsi-old-meter" });
      const kept = await appOrder({ anomalyId: "test:gi-34:kept", complexId: "bsi-johor", meterId: "bsi-water-main" });

      try {
        await loadSeed(db, files);
        expect(await rowCounts()).toEqual({ ...seededCounts, workOrders: 6 });
        const ids = await orderIds();
        expect(ids.has(kept)).toBe(true);
        expect(ids.has(atOldSite)).toBe(false);
        expect(ids.has(atOldMeter)).toBe(false);
        const [moved] = await db.select().from(schema.workOrders).where(eq(schema.workOrders.id, wo30));
        expect(moved).toMatchObject({ complexId: "bsi-johor", meterId: "bsi-water-main", status: "Open" });

        await loadSeed(db, files);
        expect(await rowCounts()).toEqual({ ...seededCounts, workOrders: 6 });
      } finally {
        await resetDemo(db, {});
      }
    },
    SLOW,
  );

  it(
    "keeps an app-created active order on a seeded order's anomaly, and skips the seeded one",
    async () => {
      await resetDemo(db, {});
      const { id, anomalyId, complexId, meterId } = seeded(30).workOrder;
      // WO-030 was resolved in the app, then a new order was raised for A-103.
      await db
        .update(schema.workOrders)
        .set({ status: "Resolved", resolvedAt: new Date("2026-12-02T10:00:00+08:00") })
        .where(eq(schema.workOrders.id, id));
      const mine = await appOrder({ anomalyId, complexId, meterId });

      try {
        expect((await loadSeed(db, files)).workOrders).toBe(4);
        const ids = await orderIds();
        expect(ids.has(mine)).toBe(true);
        expect(ids.has(id)).toBe(false);
      } finally {
        await resetDemo(db, {});
      }
      expect(await rowCounts()).toEqual(seededCounts);
    },
    SLOW,
  );

  it(
    "puts a seeded order back as seeded: notes and a resolution added in the app are gone",
    async () => {
      await resetDemo(db, {});
      const { id } = seeded(30).workOrder;
      await db.insert(schema.workOrderNotes).values({ workOrderId: id, author: "Test", text: "Added in the app" });
      const resolution = seeded(22).resolution!;
      await db.insert(schema.workOrderResolutions).values({ ...resolution, workOrderId: id });
      expect((await rowCounts()).resolutions).toBe(seededCounts.resolutions + 1);

      await loadSeed(db, files);
      expect(await rowCounts()).toEqual(seededCounts);
    },
    SLOW,
  );
});

describe("resetDemo", () => {
  it(
    "leaves only the five seeded work orders and the full seed, in under 10 seconds",
    async () => {
      // Orders created in the app after the seed take the next numbers.
      expect(await createWorkOrder()).toBeGreaterThan(30);

      await db.execute(sql`select 1`); // wake the compute, as before a presentation
      const started = performance.now();
      const result = await resetDemo(db, {});
      const elapsed = performance.now() - started;

      expect(elapsed).toBeLessThan(10_000);
      expect(result).toEqual({ workOrders: 5, nextNumber: 31 });
      expect(await rowCounts()).toEqual(seededCounts);
      const numbers = await db
        .select({ number: schema.workOrders.number })
        .from(schema.workOrders)
        .orderBy(schema.workOrders.number);
      expect(numbers.map((r) => r.number)).toEqual([22, 25, 27, 29, 30]);
    },
    SLOW,
  );

  it(
    "makes WO-031 the next order, and resets again cleanly",
    async () => {
      expect(await createWorkOrder()).toBe(31);
      await resetDemo(db, {});
      expect(await rowCounts()).toEqual(seededCounts);
    },
    SLOW,
  );
});
