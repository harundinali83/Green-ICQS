// `npm run db:seed`: validates every file in data/ and loads it into the Neon
// branch that DATABASE_URL points at (ticket GI-11, ARCHITECTURE.md 8.2).
//
//   npm run db:seed                  load (upsert) the seed
//   npm run db:seed -- --if-empty    load only if the branch has no reference data
//   npm run db:seed -- --force       allow loading on production
//
// Locally DATABASE_URL comes from .env.local (the `dev` branch). On Vercel,
// `npm run vercel-build` runs `db:seed -- --if-empty` after the migrations, so
// a new, empty branch is seeded on its first deploy and a branch that already
// holds data (production `main`, or a preview that inherited it) is left alone.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { SEED_FILES } from "../src/data/seed-schemas";
import { readDatabaseUrl } from "../src/db/client";
import { isSeeded, loadSeed, seedRefusal, type RawSeedFiles, type SeedOptions } from "../src/db/seed";

export const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data");

/** Reads and JSON-parses every seed file. Validation happens in loadSeed. */
export function readSeedFiles(dir: string = DATA_DIR): RawSeedFiles {
  const raw = {} as RawSeedFiles;
  for (const file of SEED_FILES) {
    const target = path.join(dir, file);
    try {
      raw[file] = JSON.parse(readFileSync(target, "utf8"));
    } catch (error) {
      throw new Error(`Cannot read data/${file}: ${(error as Error).message}`);
    }
  }
  return raw;
}

/** Parses the command-line flags. Unknown flags are an error. */
export function parseArgs(args: readonly string[]): SeedOptions {
  const options: SeedOptions = { force: false, ifEmpty: false };
  for (const arg of args) {
    if (arg === "--force") options.force = true;
    else if (arg === "--if-empty") options.ifEmpty = true;
    else throw new Error(`Unknown option ${arg}. Use --if-empty or --force.`);
  }
  return options;
}

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL && existsSync(".env.local")) {
    process.loadEnvFile(".env.local");
  }
  const options = parseArgs(process.argv.slice(2));
  const refusal = seedRefusal(process.env, options);
  if (refusal) throw new Error(refusal);

  const raw = readSeedFiles();
  const pool = new Pool({ connectionString: readDatabaseUrl() });
  const db = drizzle({ client: pool });
  try {
    if (options.ifEmpty && (await isSeeded(db))) {
      console.log("db:seed: the database already holds seed data, nothing loaded (--if-empty).");
      return;
    }
    const started = performance.now();
    const counts = await loadSeed(db, raw);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(
      `db:seed: loaded ${counts.complexes} complexes, ${counts.meters} meters, ${counts.readings} readings, ` +
        `${counts.teams} teams and ${counts.workOrders} work orders in ${seconds} s.`,
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
