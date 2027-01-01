import { createHash } from "node:crypto";
import { and, eq, getTableColumns, inArray, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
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
  seedState,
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
// transaction, so loading twice leaves the same rows:
//
// - Reference data is upserted on each table's key.
// - The seeded work orders are replaced, so nothing added to them in the app
//   (notes, events, a resolution) outlives a load.
// - Complexes and meters that are no longer in the seed are deleted with their
//   readings and every work order at them, app-created ones included (GI-34).
//
// Other work orders created in the app are left alone; `resetDemo()`
// (src/db/reset.ts) is what removes them.
//
// Each load also stores a fingerprint of the seed files in `seed_state`
// (GI-31), so a deploy can reload the seed when data/ has changed since.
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

/** Files whose rows decide what a load deletes: empty, they would delete everything (GI-34). */
const NEVER_EMPTY = ["complexes.json", "meters.json"] as const satisfies readonly SeedFile[];

/** Validates every seed file. Throws SeedValidationError naming each bad file. */
export function parseSeed(raw: RawSeedFiles): Seed {
  const problems: { file: SeedFile; issues: string[] }[] = [];
  const parsed: Partial<{ [F in SeedFile]: SeedFileData<F> }> = {};
  for (const file of SEED_FILES) {
    const result = validate(file, raw[file]);
    if (result.ok) (parsed as Record<SeedFile, unknown>)[file] = result.data;
    else problems.push({ file, issues: result.issues });
  }
  for (const file of NEVER_EMPTY) {
    if (parsed[file]?.length === 0) problems.push({ file, issues: ["(root): must not be empty"] });
  }
  if (problems.length > 0) throw new SeedValidationError(problems);
  const p = parsed as { [F in SeedFile]: SeedFileData<F> };
  return {
    portfolio: p["portfolio.json"],
    complexes: p["complexes.json"],
    meters: p["meters.json"],
    teams: p["teams.json"],
    readings: p["readings/bsi-johor.json"],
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
 * Replaces the seeded work orders: deletes them by id (their steps, notes,
 * events and resolutions cascade), then inserts them as seeded. A seeded active
 * order is left out when its anomaly still has an active order. With the seeded
 * rows gone, that one was created in the app, and the app allows one active
 * order per anomaly (`work_orders_one_active_per_anomaly`). Returns how many
 * were written.
 */
export async function replaceSeededWorkOrders(tx: DbExecutor, orders: readonly SeedWorkOrder[]): Promise<number> {
  if (orders.length === 0) return 0;
  await tx.delete(workOrders).where(
    inArray(
      workOrders.id,
      orders.map((o) => o.workOrder.id),
    ),
  );
  const taken = await tx
    .select({ anomalyId: workOrders.anomalyId })
    .from(workOrders)
    .where(
      and(
        ne(workOrders.status, "Resolved"),
        inArray(
          workOrders.anomalyId,
          orders.map((o) => o.workOrder.anomalyId),
        ),
      ),
    );
  const takenIds = new Set(taken.map((t) => t.anomalyId));
  const writable = orders.filter((o) => o.workOrder.status === "Resolved" || !takenIds.has(o.workOrder.anomalyId));
  await writeWorkOrders(tx, writable);
  return writable.length;
}

/**
 * Deletes the complexes and meters that are not in the seed, with their
 * readings and every work order at them (GI-34). Children go first: the
 * foreign keys are `on delete restrict`. `parseSeed` guarantees that neither
 * list is empty.
 */
export async function pruneReferenceData(tx: DbExecutor, seed: Pick<Seed, "complexes" | "meters">): Promise<void> {
  const complexIds = seed.complexes.map((c) => c.id);
  const meterIds = seed.meters.map((m) => m.id);
  await tx
    .delete(workOrders)
    .where(or(notInArray(workOrders.complexId, complexIds), notInArray(workOrders.meterId, meterIds)));
  await tx.delete(readings).where(notInArray(readings.meterId, meterIds));
  await tx.delete(meters).where(notInArray(meters.id, meterIds));
  await tx.delete(complexes).where(notInArray(complexes.id, complexIds));
}

/**
 * Moves the work-order number sequence so the next order gets the number after
 * the highest one in use, and never one of the seeded numbers (31 after a
 * fresh seed). Never moves it backwards past orders still in the table.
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
 * SHA-256 of every seed file, in `SEED_FILES` order (GI-31). It hashes the
 * parsed JSON, not the bytes on disk, so line endings and formatting do not
 * change it; any changed value, key or file does.
 */
export function seedFingerprint(raw: RawSeedFiles): string {
  const hash = createHash("sha256");
  for (const file of SEED_FILES) {
    hash.update(file);
    hash.update("\0");
    hash.update(JSON.stringify(raw[file]) ?? "undefined");
    hash.update("\n");
  }
  return hash.digest("hex");
}

/** Records the fingerprint of the seed just loaded (the single seed_state row). */
async function writeSeedState(tx: DbExecutor, fingerprint: string): Promise<void> {
  await tx
    .insert(seedState)
    .values({ id: 1, fingerprint })
    .onConflictDoUpdate({ target: seedState.id, set: { fingerprint, loadedAt: sql`now()` } });
}

/**
 * Validates every seed file, then writes the whole seed, and its fingerprint,
 * in one transaction. A validation error is thrown before the database is
 * touched.
 */
export async function loadSeed(db: Db, raw: RawSeedFiles): Promise<SeedCounts> {
  const seed = parseSeed(raw);
  const fingerprint = seedFingerprint(raw);
  const workOrdersWritten = await db.transaction(async (tx) => {
    await writeReferenceData(tx, seed);
    const written = await replaceSeededWorkOrders(tx, seed.workOrders);
    await pruneReferenceData(tx, seed);
    await moveWorkOrderSequence(tx, lastSeededNumber(seed.workOrders));
    await writeSeedState(tx, fingerprint);
    return written;
  });
  return {
    complexes: seed.complexes.length,
    meters: seed.meters.length,
    teams: seed.teams.length,
    readings: seed.readings.length,
    workOrders: workOrdersWritten,
  };
}

/** True when the branch already holds reference data (used by `--if-empty`). */
export async function isSeeded(db: Db): Promise<boolean> {
  const rows = await db.select({ id: complexes.id }).from(complexes).limit(1);
  return rows.length > 0;
}

/** The fingerprint of the seed last loaded, or null if none was recorded. */
export async function storedSeedFingerprint(db: Db): Promise<string | null> {
  const rows = await db
    .select({ fingerprint: seedState.fingerprint })
    .from(seedState)
    .where(eq(seedState.id, 1));
  return rows[0]?.fingerprint ?? null;
}

// ------------------------------------------------------------------- planning

/** What `db:seed` will do, and why. */
export type SeedPlan =
  | { load: true; reason: "requested" | "empty" | "changed" }
  | { load: false; reason: "not-empty" | "unchanged" };

/** The branch as `db:seed` finds it. */
export interface SeedBranchState {
  /** The branch already holds reference data. */
  seeded: boolean;
  /** The fingerprint stored by the last load; null before GI-31 or on an empty branch. */
  storedFingerprint: string | null;
}

/**
 * Whether `db:seed` loads. With no flag it always loads. `--if-empty` loads
 * only into an empty branch. `--if-changed` (GI-31) also loads when the seed
 * files differ from the last load, including a branch seeded before GI-31,
 * which has no fingerprint yet.
 */
export function planSeed(options: SeedOptions, state: SeedBranchState, fingerprint: string): SeedPlan {
  if (!options.ifEmpty && !options.ifChanged) return { load: true, reason: "requested" };
  if (!state.seeded) return { load: true, reason: "empty" };
  if (options.ifEmpty) return { load: false, reason: "not-empty" };
  return state.storedFingerprint === fingerprint
    ? { load: false, reason: "unchanged" }
    : { load: true, reason: "changed" };
}

export interface SeedRun {
  plan: SeedPlan;
  /** What was loaded; null when the plan was to skip. */
  counts: SeedCounts | null;
}

/** Plans the load from the branch's state, then loads if the plan says so. */
export async function runSeed(db: Db, raw: RawSeedFiles, options: SeedOptions): Promise<SeedRun> {
  const needsState = options.ifEmpty || options.ifChanged;
  const state: SeedBranchState = needsState
    ? {
        seeded: await isSeeded(db),
        storedFingerprint: options.ifChanged ? await storedSeedFingerprint(db) : null,
      }
    : { seeded: false, storedFingerprint: null };
  const plan = planSeed(options, state, seedFingerprint(raw));
  return { plan, counts: plan.load ? await loadSeed(db, raw) : null };
}

// ------------------------------------------------------------------- guards

export interface SeedOptions {
  /** Load even on production. */
  force: boolean;
  /** Load only when the branch has no reference data yet. */
  ifEmpty: boolean;
  /** Load when the branch is empty or its seed fingerprint differs from data/ (GI-31). */
  ifChanged: boolean;
}

/**
 * Why `npm run db:seed` must not run here, or null when it may. On production
 * it runs only with `--if-empty`, `--if-changed` (what each deploy uses: it
 * reloads only when data/ has changed) or `--force`, so a deploy never
 * reloads the live demo state for nothing.
 */
export function seedRefusal(
  env: Record<string, string | undefined>,
  options: SeedOptions,
): string | null {
  if (env.VERCEL_ENV === "production" && !options.force && !options.ifEmpty && !options.ifChanged) {
    return (
      "Refusing to seed production. Use --if-empty to seed only an empty database, " +
      "--if-changed to reload only when data/ has changed, or --force."
    );
  }
  return null;
}
