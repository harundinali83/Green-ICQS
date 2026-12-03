import { getDb } from "../db/client";
import { PostgresComplexRepository, PostgresReadingRepository, PostgresWorkOrderStore } from "./postgres";
import type { ComplexRepository, ReadingRepository, WorkOrderStore } from "./repositories";

// The data-access layer's front door (ticket GI-12, ARCHITECTURE.md 8.4).
// Services import repositories from here and never touch Drizzle or src/db.
//
// The app always uses the Postgres implementations, so every viewer sees one
// shared demo state. Service unit tests build the in-memory fakes from
// src/data/memory.ts instead and pass them in.

export interface Repositories {
  complexes: ComplexRepository;
  readings: ReadingRepository;
  workOrders: WorkOrderStore;
}

let instance: Repositories | undefined;

/**
 * The app's repositories, on this environment's Neon branch. Created on first
 * use, not at import, so `next build` and unit tests need no database.
 */
export function getRepositories(): Repositories {
  if (!instance) {
    const db = getDb();
    instance = {
      complexes: new PostgresComplexRepository(db),
      readings: new PostgresReadingRepository(db),
      workOrders: new PostgresWorkOrderStore(db),
    };
  }
  return instance;
}

/** Why Reset demo may not run in this environment, or null (GI-11; the button is GI-17). */
export { resetRefusal } from "../db/reset";

export * from "./errors";
export type * from "./repositories";
