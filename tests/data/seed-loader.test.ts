import { describe, expect, it } from "vitest";
import { parseArgs, readSeedFiles } from "../../scripts/load-seed";
import type { Db } from "@/db/client";
import { resetDemo, resetRefusal } from "@/db/reset";
import {
  lastSeededNumber,
  loadSeed,
  parseSeed,
  parseSeedWorkOrders,
  seedRefusal,
  SeedValidationError,
  type RawSeedFiles,
} from "@/db/seed";

// GI-11 without a database: validation, guards and flags. The writes
// themselves run against a Neon branch in tests/integration/seed.test.ts.

/** A database that fails the test if anything touches it. */
function untouchableDb(): { db: Db; touched: () => boolean } {
  let touched = false;
  const db = new Proxy(
    {},
    {
      get() {
        touched = true;
        throw new Error("The database was used");
      },
    },
  ) as Db;
  return { db, touched: () => touched };
}

const raw = () => readSeedFiles();

describe("parseSeed", () => {
  it("validates the seed in data/", () => {
    const seed = parseSeed(raw());
    expect(seed.complexes).toHaveLength(3);
    expect(seed.meters).toHaveLength(12);
    expect(seed.readings).toHaveLength(16_128);
    expect(seed.workOrders.map((o) => o.workOrder.number)).toEqual([22, 25, 27, 29, 30]);
  });

  it("names every file that fails its schema", () => {
    const files = raw() as Record<string, unknown>;
    const complexes = structuredClone(files["complexes.json"]) as { floorAreaM2: number }[];
    complexes[0].floorAreaM2 = -1;
    const broken: RawSeedFiles = { ...raw(), "complexes.json": complexes, "teams.json": undefined };

    let error: unknown;
    try {
      parseSeed(broken);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(SeedValidationError);
    const problems = (error as SeedValidationError).problems.map((p) => p.file);
    expect(problems).toEqual(["complexes.json", "teams.json"]);
    expect((error as Error).message).toContain("nothing was written");
  });

  it("rejects a work order whose step belongs to another order", () => {
    const orders = structuredClone(raw()["work-orders.json"]) as { steps: { workOrderId: string }[] }[];
    orders[0].steps[0].workOrderId = "00000000-0000-4000-8000-000000000000";
    expect(() => parseSeedWorkOrders(orders)).toThrow(SeedValidationError);
  });
});

describe("loadSeed", () => {
  it("writes nothing when a seed file fails validation", async () => {
    const { db, touched } = untouchableDb();
    const broken: RawSeedFiles = { ...raw(), "readings/ksab.json": [{ meterId: "", value: -1 }] };
    await expect(loadSeed(db, broken)).rejects.toBeInstanceOf(SeedValidationError);
    expect(touched()).toBe(false);
  });
});

describe("work-order numbering", () => {
  it("makes WO-031 the next number after the seed", () => {
    expect(lastSeededNumber(parseSeedWorkOrders(raw()["work-orders.json"]))).toBe(30);
  });
});

describe("guards", () => {
  const prod = { VERCEL_ENV: "production" };

  it("refuses a plain db:seed on production", () => {
    expect(seedRefusal(prod, { force: false, ifEmpty: false })).toMatch(/Refusing/);
    expect(seedRefusal(prod, { force: false, ifEmpty: true })).toBeNull();
    expect(seedRefusal(prod, { force: true, ifEmpty: false })).toBeNull();
    expect(seedRefusal({ VERCEL_ENV: "preview" }, { force: false, ifEmpty: false })).toBeNull();
    expect(seedRefusal({}, { force: false, ifEmpty: false })).toBeNull();
  });

  it("allows Reset demo on production only with ALLOW_DEMO_RESET=true", () => {
    expect(resetRefusal(prod)).toMatch(/ALLOW_DEMO_RESET/);
    expect(resetRefusal({ ...prod, ALLOW_DEMO_RESET: "1" })).toMatch(/ALLOW_DEMO_RESET/);
    expect(resetRefusal({ ...prod, ALLOW_DEMO_RESET: "true" })).toBeNull();
    expect(resetRefusal({ VERCEL_ENV: "preview" })).toBeNull();
    expect(resetRefusal({})).toBeNull();
  });

  it("refuses Reset demo before touching the database", async () => {
    const { db, touched } = untouchableDb();
    await expect(resetDemo(db, prod)).rejects.toThrow(/ALLOW_DEMO_RESET/);
    expect(touched()).toBe(false);
  });
});

describe("db:seed flags", () => {
  it("parses --if-empty and --force and rejects anything else", () => {
    expect(parseArgs([])).toEqual({ force: false, ifEmpty: false });
    expect(parseArgs(["--if-empty"])).toEqual({ force: false, ifEmpty: true });
    expect(parseArgs(["--force", "--if-empty"])).toEqual({ force: true, ifEmpty: true });
    expect(() => parseArgs(["--prod"])).toThrow(/Unknown option/);
  });
});
