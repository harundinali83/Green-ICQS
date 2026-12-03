import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { afterAll, beforeAll } from "vitest";
import { readSeedFiles } from "../../scripts/load-seed";
import type { Repositories } from "@/data";
import { PostgresComplexRepository, PostgresReadingRepository, PostgresWorkOrderStore } from "@/data/postgres";
import { readDatabaseUrl } from "@/db/client";
import { resetDemo } from "@/db/reset";
import { loadSeed } from "@/db/seed";
import { repositoryContract } from "../data/repository-contract";

// GI-12: the Postgres repositories against a real, migrated Neon branch (a
// throwaway branch in CI, created and deleted with NEON_API_KEY). They pass
// the same contract as the in-memory fakes (tests/data/repository-contract.ts).
//
// These tests COMMIT: they load the seed, then each work-order test starts from
// Reset demo, and the branch is left in the seeded state. Never point this at
// production `main`.

const pool = new Pool({ connectionString: readDatabaseUrl() });
const db = drizzle({ client: pool });

const repos: Repositories = {
  complexes: new PostgresComplexRepository(db),
  readings: new PostgresReadingRepository(db),
  workOrders: new PostgresWorkOrderStore(db),
};

beforeAll(async () => {
  await loadSeed(db, readSeedFiles());
}, 120_000);

afterAll(async () => {
  await resetDemo(db, {});
  await pool.end();
}, 60_000);

repositoryContract("Postgres", () => repos);
