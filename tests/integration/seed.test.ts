import { Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import { afterAll, describe, expect, it } from "vitest";
import { readSeedFiles } from "../../scripts/load-seed";
import { readDatabaseUrl } from "@/db/client";
import { resetDemo } from "@/db/reset";
import * as schema from "@/db/schema";
import { isSeeded, loadSeed, parseSeed, SeedValidationError, type RawSeedFiles } from "@/db/seed";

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
  complexes: 3,
  meters: seed.meters.length,
  readings: 16_128,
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
      complexId: "ksab",
      meterId: "ksab-water-main",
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
    "loads 3 complexes with all their meters and readings",
    async () => {
      await loadSeed(db, files);
      expect(await isSeeded(db)).toBe(true);
      const counts = await rowCounts();
      expect(counts.portfolio).toBe(1);
      expect(counts.complexes).toBe(3);
      expect(counts.meters).toBe(seededCounts.meters);
      expect(counts.readings).toBe(16_128);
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
