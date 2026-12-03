import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  SEED_FILE_SCHEMAS,
  SEED_FILES,
  type SeedFile,
  type SeedFileData,
  type SeedWorkOrder,
} from "../data/seed-schemas";
import type { Reading } from "../domain/types";
import type { Db } from "./client";
import {
  complexes,
  meters,
  portfolio,
  readings,
  teams,
  workOrderEvents,
  workOrderNotes,
  workOrderResolutions,
  workOrders,
  workOrderSteps,
} from "./schema";

// Loads the seed in data/ into Postgres (ticket GI-11, ARCHITECTURE.md 8.2).
//
// Every file is validated with its zod schema before anything is written, so
// a bad file stops the load with no rows changed. The writes then run in one
// transaction and are upserts on each table's key, so loading twice leaves the
// same rows. Work orders created in the app are left alone; `resetDemo()`
// (src/db/reset.ts) is what removes them.
//
// Relative imports, so `tsx scripts/load-seed.ts` runs without tsconfig paths.

/** Readings per insert: 3 parameters each, well under Postgres's 65,535. */
export const READINGS_BATCH_SIZE = 5_000;

/** The parsed seed, ready to write. `anomaly-labels.json` has no table. */
export interface Seed {
  portfolio: SeedFileData<"portfolio.json">;
  complexes: SeedFileData<"complexes.json">;
  meters: SeedFileData<"meters.json">;
  teams: SeedFileData<"teams.json">;
  readings: Reading[];
  workOrders: SeedWorkOrder[];
}

/** Raw (JSON-parsed, not yet validated) contents of every seed file. */
export type RawSeedFiles = Record<SeedFile, unknown>;

/** One or more seed files failed their zod schema. */
export class SeedValidationError extends Error {
  constructor(readonly problems: readonly { file: SeedFile; issues: string[] }[]) {
    super(
      `Seed validation failed, nothing was written:\n${problems
        .map((p) => `  data/${p.file}:\n${p.issues.map((i) => `    - ${i}`).join("\n")}`)
        .join("\n")}`,
    );
    this.name = "SeedValidationError";
  }
}

const MAX_ISSUES_PER_FILE = 5;

type Validated<F extends SeedFile> = { ok: true; data: SeedFileData<F> } | { ok: false; issues: string[] };

function validate<F extends SeedFile>(file: F, raw: unknown): Validated<F> {
  const result = SEED_FILE_SCHEMAS[file].safeParse(raw);
  if (result.success) return { ok: true, data: result.data as SeedFileData<F> };
  const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  return {
    ok: false,
    issues:
      issues.length > MAX_ISSUES_PER_FILE
        ? [...issues.slice(0, MAX_ISSUES_PER_FILE), `…and ${issues.length - MAX_ISSUES_PER_FILE} more`]
        : issues,
  };
}

/** Validates every seed file. Throws SeedValidationError naming each bad file. */
export function parseSeed(raw: RawSeedFiles): Seed {
  const problems: { file: SeedFile; issues: string[] }[] = [];
  const parsed: Partial<{ [F in SeedFile]: SeedFileData<F> }> = {};
  for (const file of SEED_FILES) {
    const result = validate(file, raw[file]);
    if (result.ok) (parsed as Record<SeedFile, unknown>)[file] = result.data;
    else problems.push({ file, issues: result.issues });
  }
  if (problems.length > 0) throw new SeedValidationError(problems);
  const p = parsed as { [F in SeedFile]: SeedFileData<F> };
  return {
    portfolio: p["portfolio.json"],
    complexes: p["complexes.json"],
    meters: p["meters.json"],
    teams: p["teams.json"],
    readings: [...p["readings/bsi-johor.json"], ...p["readings/ksab.json"], ...p["readings/bkh.json"]],
    workOrders: p["work-orders.json"],
  };
}

/** Validates data/work-orders.json alone (what Reset demo reloads). */
export function parseSeedWorkOrders(raw: unknown): SeedWorkOrder[] {
  const result = validate("work-orders.json", raw);
  if (!result.ok) throw new SeedValidationError([{ file: "work-orders.json", issues: result.issues }]);
  return result.data;
}

/** The highest seeded display number (30 → the next order is WO-031). */
export function lastSeededNumber(orders: readonly SeedWorkOrder[]): number {
  return orders.reduce((max, o) => Math.max(max, o.workOrder.number), 0);
}

// ------------------------------------------------------------------ writing

/** The app's database or an open transaction on it. */
export type DbExecutor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** `set` for an upsert: every column except the key takes the incoming value. */
function updateFromExcluded(table: PgTable, keys: readonly string[]): Record<string, SQL> {
  const set: Record<string, SQL> = {};
  for (const [property, column] of Object.entries(getTableColumns(table))) {
    if (!keys.includes(property)) set[property] = sql.raw(`excluded."${column.name}"`);
  }
  return set;
}

const toDate = (iso: string) => new Date(iso);
const toDateOrNull = (iso: string | null) => (iso === null ? null : new Date(iso));

/** Upserts the portfolio, complexes, meters, teams and readings. */
export async function writeReferenceData(tx: DbExecutor, seed: Seed): Promise<void> {
  await tx
    .insert(portfolio)
    .values({ id: 1, ...seed.portfolio })
    .onConflictDoUpdate({ target: portfolio.id, set: updateFromExcluded(portfolio, ["id"]) });

  if (seed.complexes.length > 0) {
    await tx
      .insert(complexes)
      .values(seed.complexes)
      .onConflictDoUpdate({ target: complexes.id, set: updateFromExcluded(complexes, ["id"]) });
  }
  if (seed.meters.length > 0) {
    await tx
      .insert(meters)
      .values(seed.meters)
      .onConflictDoUpdate({ target: meters.id, set: updateFromExcluded(meters, ["id"]) });
  }
  if (seed.teams.length > 0) {
    await tx
      .insert(teams)
      .values(seed.teams)
      .onConflictDoUpdate({ target: teams.id, set: updateFromExcluded(teams, ["id"]) });
  }

  for (let i = 0; i < seed.readings.length; i += READINGS_BATCH_SIZE) {
    const batch = seed.readings.slice(i, i + READINGS_BATCH_SIZE).map((r) => ({
      meterId: r.meterId,
      timestamp: toDate(r.timestamp),
      value: r.value,
    }));
    await tx
      .insert(readings)
      .values(batch)
      .onConflictDoUpdate({
        target: [readings.meterId, readings.timestamp],
        set: { value: sql.raw(`excluded."value"`) },
      });
  }
}

/** Upserts the seeded work orders with their steps, notes, events and resolutions. */
export async function writeWorkOrders(tx: DbExecutor, orders: readonly SeedWorkOrder[]): Promise<void> {
  if (orders.length === 0) return;

  await tx
    .insert(workOrders)
    .values(
      orders.map(({ workOrder: wo }) => ({
        ...wo,
        createdAt: toDate(wo.createdAt),
        startedAt: toDateOrNull(wo.startedAt),
        resolvedAt: toDateOrNull(wo.resolvedAt),
        updatedAt: toDate(wo.updatedAt),
      })),
    )
    .onConflictDoUpdate({ target: workOrders.id, set: updateFromExcluded(workOrders, ["id"]) });

  const steps = orders.flatMap((o) => o.steps);
  if (steps.length > 0) {
    await tx
      .insert(workOrderSteps)
      .values(steps.map((s) => ({ ...s, doneAt: toDateOrNull(s.doneAt) })))
      .onConflictDoUpdate({ target: workOrderSteps.id, set: updateFromExcluded(workOrderSteps, ["id"]) });
  }

  const notes = orders.flatMap((o) => o.notes);
  if (notes.length > 0) {
    await tx
      .insert(workOrderNotes)
      .values(notes.map((n) => ({ ...n, createdAt: toDate(n.createdAt) })))
      .onConflictDoUpdate({ target: workOrderNotes.id, set: updateFromExcluded(workOrderNotes, ["id"]) });
  }

  const events = orders.flatMap((o) => o.events);
  if (events.length > 0) {
    await tx
      .insert(workOrderEvents)
      .values(events.map((e) => ({ ...e, at: toDate(e.at) })))
      .onConflictDoUpdate({ target: workOrderEvents.id, set: updateFromExcluded(workOrderEvents, ["id"]) });
  }

  const resolutions = orders.flatMap((o) => (o.resolution ? [o.resolution] : []));
  if (resolutions.length > 0) {
    await tx
      .insert(workOrderResolutions)
      .values(resolutions)
      .onConflictDoUpdate({
        target: workOrderResolutions.workOrderId,
        set: updateFromExcluded(workOrderResolutions, ["workOrderId"]),
      });
  }
}

/**
 * Moves the work-order number sequence so the next order gets the number after
 * the highest one in use, and never one of the seeded numbers (31 after a
 * fresh seed). Never moves it backwards past orders created in the app.
 */
export async function moveWorkOrderSequence(tx: DbExecutor, lastSeeded: number): Promise<void> {
  await tx.execute(sql`
    select setval(
      pg_get_serial_sequence('work_orders', 'number'),
      greatest(${lastSeeded}::integer, coalesce((select max(number) from work_orders), 0))
    )
  `);
}

export interface SeedCounts {
  complexes: number;
  meters: number;
  teams: number;
  readings: number;
  workOrders: number;
}

/**
 * Validates every seed file, then writes the whole seed in one transaction.
 * A validation error is thrown before the database is touched.
 */
export async function loadSeed(db: Db, raw: RawSeedFiles): Promise<SeedCounts> {
  const seed = parseSeed(raw);
  await db.transaction(async (tx) => {
    await writeReferenceData(tx, seed);
    await writeWorkOrders(tx, seed.workOrders);
    await moveWorkOrderSequence(tx, lastSeededNumber(seed.workOrders));
  });
  return {
    complexes: seed.complexes.length,
    meters: seed.meters.length,
    teams: seed.teams.length,
    readings: seed.readings.length,
    workOrders: seed.workOrders.length,
  };
}

/** True when the branch already holds reference data (used by `--if-empty`). */
export async function isSeeded(db: Db): Promise<boolean> {
  const rows = await db.select({ id: complexes.id }).from(complexes).limit(1);
  return rows.length > 0;
}

// ------------------------------------------------------------------- guards

export interface SeedOptions {
  /** Load even on production. */
  force: boolean;
  /** Load only when the branch has no reference data yet. */
  ifEmpty: boolean;
}

/**
 * Why `npm run db:seed` must not run here, or null when it may. On production
 * it runs only with `--if-empty` (the first deploy seeds an empty `main`) or
 * `--force`, so a deploy never overwrites the live demo state.
 */
export function seedRefusal(
  env: Record<string, string | undefined>,
  options: SeedOptions,
): string | null {
  if (env.VERCEL_ENV === "production" && !options.force && !options.ifEmpty) {
    return "Refusing to seed production. Use --if-empty to seed only an empty database, or --force.";
  }
  return null;
}
