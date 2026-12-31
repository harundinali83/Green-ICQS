import { describe, expect, it } from "vitest";
import { parseArgs, readSeedFiles } from "../../scripts/load-seed";
import type { Db } from "@/db/client";
import { resetDemo, resetRefusal } from "@/db/reset";
import {
  lastSeededNumber,
  loadSeed,
  parseSeed,
  parseSeedWorkOrders,
  planSeed,
  runSeed,
  seedFingerprint,
  seedRefusal,
  SeedValidationError,
  type RawSeedFiles,
} from "@/db/seed";
import { SEED_FILES } from "@/data/seed-schemas";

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
    expect(seed.complexes).toHaveLength(1);
    expect(seed.meters).toHaveLength(7);
    expect(seed.readings).toHaveLength(9_408);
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

  it.each(["complexes.json", "meters.json"] as const)("refuses an empty %s, which would delete every complex or meter (GI-34)", (file) => {
    expect(() => parseSeed({ ...raw(), [file]: [] })).toThrow(/must not be empty/);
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
    const broken: RawSeedFiles = { ...raw(), "readings/bsi-johor.json": [{ meterId: "", value: -1 }] };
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
    const plain = { force: false, ifEmpty: false, ifChanged: false };
    expect(seedRefusal(prod, plain)).toMatch(/Refusing/);
    expect(seedRefusal(prod, { ...plain, ifEmpty: true })).toBeNull();
    expect(seedRefusal(prod, { ...plain, ifChanged: true })).toBeNull();
    expect(seedRefusal(prod, { ...plain, force: true })).toBeNull();
    expect(seedRefusal({ VERCEL_ENV: "preview" }, plain)).toBeNull();
    expect(seedRefusal({}, plain)).toBeNull();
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
  it("parses --if-empty, --if-changed and --force and rejects anything else", () => {
    expect(parseArgs([])).toEqual({ force: false, ifEmpty: false, ifChanged: false });
    expect(parseArgs(["--if-empty"])).toEqual({ force: false, ifEmpty: true, ifChanged: false });
    expect(parseArgs(["--if-changed"])).toEqual({ force: false, ifEmpty: false, ifChanged: true });
    expect(parseArgs(["--force", "--if-empty"])).toEqual({ force: true, ifEmpty: true, ifChanged: false });
    expect(() => parseArgs(["--prod"])).toThrow(/Unknown option/);
  });

  it("rejects --if-empty and --if-changed together", () => {
    expect(() => parseArgs(["--if-empty", "--if-changed"])).toThrow(/not both/);
  });
});

describe("seedFingerprint (GI-31)", () => {
  it("is the same for the same seed files", () => {
    expect(seedFingerprint(raw())).toBe(seedFingerprint(raw()));
    expect(seedFingerprint(raw())).toMatch(/^[0-9a-f]{64}$/);
  });

  it("does not depend on formatting, only on the parsed values", () => {
    const reparsed = JSON.parse(JSON.stringify(raw(), null, 2)) as RawSeedFiles;
    expect(seedFingerprint(reparsed)).toBe(seedFingerprint(raw()));
  });

  it("changes when any seed file changes", () => {
    const base = seedFingerprint(raw());
    for (const file of SEED_FILES) {
      const files = raw();
      const changed = structuredClone(files[file]) as unknown[] | Record<string, unknown>;
      if (Array.isArray(changed)) changed.pop();
      else changed.changedByTest = true;
      expect(seedFingerprint({ ...files, [file]: changed }), file).not.toBe(base);
    }
  });

  it("changes when a value inside a work order changes", () => {
    const files = raw();
    const orders = structuredClone(files["work-orders.json"]) as { resolution: { savedRM: number } | null }[];
    const resolved = orders.find((o) => o.resolution)!;
    resolved.resolution!.savedRM += 1;
    expect(seedFingerprint({ ...files, "work-orders.json": orders })).not.toBe(seedFingerprint(files));
  });
});

describe("planSeed (GI-31)", () => {
  const none = { force: false, ifEmpty: false, ifChanged: false };
  const ifEmpty = { ...none, ifEmpty: true };
  const ifChanged = { ...none, ifChanged: true };
  const empty = { seeded: false, storedFingerprint: null };
  const current = { seeded: true, storedFingerprint: "abc" };
  const stale = { seeded: true, storedFingerprint: "old" };
  const beforeGi31 = { seeded: true, storedFingerprint: null };

  it("always loads with no flag", () => {
    expect(planSeed(none, current, "abc")).toEqual({ load: true, reason: "requested" });
  });

  it("--if-empty loads only into an empty branch", () => {
    expect(planSeed(ifEmpty, empty, "abc")).toEqual({ load: true, reason: "empty" });
    expect(planSeed(ifEmpty, stale, "abc")).toEqual({ load: false, reason: "not-empty" });
  });

  it("--if-changed loads an empty branch with the full seed", () => {
    expect(planSeed(ifChanged, empty, "abc")).toEqual({ load: true, reason: "empty" });
  });

  it("--if-changed skips a branch whose fingerprint matches data/", () => {
    expect(planSeed(ifChanged, current, "abc")).toEqual({ load: false, reason: "unchanged" });
  });

  it("--if-changed reloads when the fingerprint differs or was never stored", () => {
    expect(planSeed(ifChanged, stale, "abc")).toEqual({ load: true, reason: "changed" });
    expect(planSeed(ifChanged, beforeGi31, "abc")).toEqual({ load: true, reason: "changed" });
  });
});

describe("runSeed (GI-31)", () => {
  it("validates before touching the database when it would load", async () => {
    const { db, touched } = untouchableDb();
    const broken: RawSeedFiles = { ...raw(), "teams.json": [{}] };
    await expect(runSeed(db, broken, { force: false, ifEmpty: false, ifChanged: false })).rejects.toBeInstanceOf(
      SeedValidationError,
    );
    expect(touched()).toBe(false);
  });
});
