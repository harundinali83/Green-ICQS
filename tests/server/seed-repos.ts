import { readFileSync } from "node:fs";
import path from "node:path";
import { InMemoryComplexRepository, InMemoryReadingRepository, InMemoryWorkOrderStore } from "@/data/memory";
import { SEED_FILE_SCHEMAS, type SeedFile, type SeedFileData } from "@/data/seed-schemas";
import type { Repositories } from "@/data";

// In-memory repositories loaded with the seed in data/, for service tests that
// check the mockup figures without a database (GI-13).

const DATA_DIR = path.resolve(process.cwd(), "data");

export function loadSeedFile<F extends SeedFile>(file: F): SeedFileData<F> {
  return SEED_FILE_SCHEMAS[file].parse(JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"))) as SeedFileData<F>;
}

const reference = {
  portfolio: loadSeedFile("portfolio.json"),
  complexes: loadSeedFile("complexes.json"),
  meters: loadSeedFile("meters.json"),
};
const readings = [
  ...loadSeedFile("readings/bsi-johor.json"),
  ...loadSeedFile("readings/ksab.json"),
  ...loadSeedFile("readings/bkh.json"),
];
const workOrders = loadSeedFile("work-orders.json");
const teams = loadSeedFile("teams.json");

const complexRepo = new InMemoryComplexRepository(reference);
const readingRepo = new InMemoryReadingRepository(readings);

/** Seeded repositories. Reference data and readings are shared; work orders are fresh each call. */
export function seededRepositories(): Repositories {
  return {
    complexes: complexRepo,
    readings: readingRepo,
    workOrders: new InMemoryWorkOrderStore({ workOrders, teams }),
  };
}
