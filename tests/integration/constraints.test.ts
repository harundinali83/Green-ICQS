import { Pool, type PoolClient } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { afterAll, describe, expect, it } from "vitest";
import { readDatabaseUrl } from "@/db/client";
import * as schema from "@/db/schema";

// Runs against a real, migrated Neon branch: a throwaway branch in CI, or the
// `dev` branch locally (`npm run test:db`). Each test works inside a
// transaction that is always rolled back, so the branch is left unchanged.

const pool = new Pool({ connectionString: readDatabaseUrl() });
afterAll(() => pool.end());

type Tx = NeonDatabase<typeof schema>;

async function inRolledBackTransaction(work: (tx: Tx) => Promise<void>): Promise<void> {
  const client: PoolClient = await pool.connect();
  try {
    await client.query("begin");
    await work(drizzle({ client, schema }) as unknown as Tx);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/** The Postgres error code, whether or not Drizzle wrapped the error. */
async function pgErrorCode(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code;
  }
  throw new Error("Expected the statement to fail, but it succeeded");
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";
/** Raised by `on delete restrict`, which the schema uses for reference data. */
const RESTRICT_VIOLATION = "23001";

async function insertComplexAndMeter(tx: Tx) {
  const [complex] = await tx
    .insert(schema.complexes)
    .values({
      id: "test-complex",
      name: "Test Complex",
      shortName: "Test",
      state: "Johor",
      floorAreaM2: 1000,
      annualUtilitySpendRM: 100000,
    })
    .returning();
  const [meter] = await tx
    .insert(schema.meters)
    .values({
      id: "test-ahu-1",
      complexId: complex.id,
      name: "AHU-1",
      location: "Zone A",
      utility: "electricity",
      system: "AHU",
      unit: "kWh",
    })
    .returning();
  return { complex, meter };
}

function workOrderFor(complexId: string, meterId: string, anomalyId = "ahu-overconsumption:test-ahu-1:2026-11-30T08:00:00+08:00") {
  return {
    anomalyId,
    anomalyLabel: "A-101",
    complexId,
    meterId,
    title: "Check AHU-1 filters",
    severity: "high" as const,
    raisedByRole: "FacilityManager" as const,
  };
}

describe("migrations", () => {
  it("created all ten tables and seed_state (GI-31)", async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      "complexes",
      "meters",
      "portfolio",
      "readings",
      "seed_state",
      "teams",
      "work_order_events",
      "work_order_notes",
      "work_order_resolutions",
      "work_order_steps",
      "work_orders",
    ]);
  });
});

describe("work_orders: one active order per anomaly", () => {
  it("rejects a second open work order for the same anomaly", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { complex, meter } = await insertComplexAndMeter(tx);
      await tx.insert(schema.workOrders).values(workOrderFor(complex.id, meter.id));

      const code = await pgErrorCode(
        tx.insert(schema.workOrders).values(workOrderFor(complex.id, meter.id)),
      );
      expect(code).toBe(UNIQUE_VIOLATION);
    });
  });

  it("counts an in-progress order as active", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { complex, meter } = await insertComplexAndMeter(tx);
      await tx
        .insert(schema.workOrders)
        .values({ ...workOrderFor(complex.id, meter.id), status: "InProgress" });

      const code = await pgErrorCode(
        tx.insert(schema.workOrders).values(workOrderFor(complex.id, meter.id)),
      );
      expect(code).toBe(UNIQUE_VIOLATION);
    });
  });

  it("allows a new order once the earlier one is resolved", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { complex, meter } = await insertComplexAndMeter(tx);
      const [first] = await tx
        .insert(schema.workOrders)
        .values(workOrderFor(complex.id, meter.id))
        .returning();
      await tx
        .update(schema.workOrders)
        .set({ status: "Resolved", resolvedAt: new Date() })
        .where(eq(schema.workOrders.id, first.id));

      const [second] = await tx
        .insert(schema.workOrders)
        .values(workOrderFor(complex.id, meter.id))
        .returning();
      expect(second.number).toBeGreaterThan(first.number);
    });
  });

  it("requires resolved_at exactly when the status is Resolved", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { complex, meter } = await insertComplexAndMeter(tx);
      const code = await pgErrorCode(
        tx
          .insert(schema.workOrders)
          .values({ ...workOrderFor(complex.id, meter.id), status: "Resolved" }),
      );
      expect(code).toBe(CHECK_VIOLATION);
    });
  });
});

describe("foreign keys", () => {
  it("rejects deleting a complex that has meters", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { complex } = await insertComplexAndMeter(tx);
      const code = await pgErrorCode(
        tx.delete(schema.complexes).where(eq(schema.complexes.id, complex.id)),
      );
      expect(code).toBe(RESTRICT_VIOLATION);
    });
  });

  it("rejects a reading for a meter that does not exist", async () => {
    await inRolledBackTransaction(async (tx) => {
      const code = await pgErrorCode(
        tx
          .insert(schema.readings)
          .values({ meterId: "no-such-meter", timestamp: new Date(), value: 1 }),
      );
      expect(code).toBe(FOREIGN_KEY_VIOLATION);
    });
  });

  it("rejects a water meter metered in kWh", async () => {
    await inRolledBackTransaction(async (tx) => {
      const { complex } = await insertComplexAndMeter(tx);
      const code = await pgErrorCode(
        tx.insert(schema.meters).values({
          id: "test-water-1",
          complexId: complex.id,
          name: "Water main",
          location: "Zone B",
          utility: "water",
          system: "water-main",
          unit: "kWh",
        }),
      );
      expect(code).toBe(CHECK_VIOLATION);
    });
  });
});
