import { and, asc, desc, eq, gte, inArray, lt, lte, sql, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../db/client";
import { resetDemo } from "../db/reset";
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
} from "../db/schema";
import { toLocalIso, type TimeWindow } from "../domain/time";
import {
  ComplexSchema,
  MeterSchema,
  PortfolioSchema,
  ReadingSchema,
  TeamSchema,
  WorkOrderEventSchema,
  WorkOrderNoteSchema,
  WorkOrderResolutionSchema,
  WorkOrderSchema,
  WorkOrderStepSchema,
  type Complex,
  type ComplexId,
  type ComplexWithMeters,
  type Meter,
  type Portfolio,
  type Reading,
  type Team,
  type WorkOrder,
  type WorkOrderEvent,
  type WorkOrderNote,
  type WorkOrderResolution,
  type WorkOrderStep,
} from "../domain/types";
import type { BuiltWorkOrder } from "../domain/workOrder";
import {
  ActiveWorkOrderExistsError,
  InvalidRowError,
  StaleWorkOrderError,
  WorkOrderNotFoundError,
  WorkOrderStepNotFoundError,
} from "./errors";
import {
  checkBuilt,
  checkChange,
  type ComplexRepository,
  type CreatedWorkOrder,
  type LocalDateRange,
  type ReadingRepository,
  type ResetResult,
  type StepUpdate,
  type WorkOrderChange,
  type WorkOrderFilter,
  type WorkOrderNoteDraft,
  type WorkOrderStore,
} from "./repositories";

// The repositories on Neon Postgres, through Drizzle (ticket GI-12). Every row
// is converted to its domain shape (timestamptz Date → "+08:00" ISO string)
// and parsed by its GI-04 zod schema before it is returned.

/** The app's database or an open transaction on it. */
type Executor = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

// --------------------------------------------------------------- row parsing

function parseRow<S extends z.ZodType>(schema: S, table: string, raw: unknown): z.infer<S> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    // Paths and messages only: never the row's values.
    throw new InvalidRowError(
      table,
      result.error.issues.map((i) => `${i.path.join(".") || "(row)"}: ${i.message}`),
    );
  }
  return result.data;
}

const iso = (d: Date) => toLocalIso(d);
const isoOrNull = (d: Date | null) => (d === null ? null : toLocalIso(d));
const toDate = (s: string) => new Date(s);
const toDateOrNull = (s: string | null) => (s === null ? null : new Date(s));

type WorkOrderRow = typeof workOrders.$inferSelect;
type StepRow = typeof workOrderSteps.$inferSelect;
type NoteRow = typeof workOrderNotes.$inferSelect;
type EventRow = typeof workOrderEvents.$inferSelect;
type ResolutionRow = typeof workOrderResolutions.$inferSelect;

const toWorkOrder = (r: WorkOrderRow): WorkOrder =>
  parseRow(WorkOrderSchema, "work_orders", {
    ...r,
    createdAt: iso(r.createdAt),
    startedAt: isoOrNull(r.startedAt),
    resolvedAt: isoOrNull(r.resolvedAt),
    updatedAt: iso(r.updatedAt),
  });

const toStep = (r: StepRow): WorkOrderStep =>
  parseRow(WorkOrderStepSchema, "work_order_steps", { ...r, doneAt: isoOrNull(r.doneAt) });

const toNote = (r: NoteRow): WorkOrderNote =>
  parseRow(WorkOrderNoteSchema, "work_order_notes", { ...r, createdAt: iso(r.createdAt) });

const toEvent = (r: EventRow): WorkOrderEvent =>
  parseRow(WorkOrderEventSchema, "work_order_events", { ...r, at: iso(r.at) });

const toResolution = (r: ResolutionRow): WorkOrderResolution =>
  parseRow(WorkOrderResolutionSchema, "work_order_resolutions", r);

/** The Postgres error code and constraint, whether or not Drizzle wrapped the error. */
function pgError(error: unknown): { code?: string; constraint?: string } {
  const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
  return { code: e?.cause?.code ?? e?.code, constraint: e?.cause?.constraint ?? e?.constraint };
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const ONE_ACTIVE_PER_ANOMALY = "work_orders_one_active_per_anomaly";

// ------------------------------------------------------------- reference data

export class PostgresComplexRepository implements ComplexRepository {
  constructor(private readonly db: Db) {}

  async getPortfolio(): Promise<Portfolio> {
    const [row] = await this.db
      .select({ complexCount: portfolio.complexCount, annualSpendRM: portfolio.annualSpendRM })
      .from(portfolio)
      .where(eq(portfolio.id, 1));
    if (!row) throw new Error("The portfolio row is missing; run npm run db:seed.");
    return parseRow(PortfolioSchema, "portfolio", row);
  }

  async listComplexes(): Promise<Complex[]> {
    const rows = await this.db.select().from(complexes).orderBy(asc(complexes.id));
    return rows.map((r) => parseRow(ComplexSchema, "complexes", r));
  }

  async getComplex(id: ComplexId): Promise<ComplexWithMeters | null> {
    const [row] = await this.db.select().from(complexes).where(eq(complexes.id, id));
    if (!row) return null;
    return { ...parseRow(ComplexSchema, "complexes", row), meters: await this.listMeters(id) };
  }

  async listMeters(complexId?: ComplexId): Promise<Meter[]> {
    const rows = await this.db
      .select()
      .from(meters)
      .where(complexId === undefined ? undefined : eq(meters.complexId, complexId))
      .orderBy(asc(meters.id));
    return rows.map((r) => parseRow(MeterSchema, "meters", r));
  }

  async getMeter(id: string): Promise<Meter | null> {
    const [row] = await this.db.select().from(meters).where(eq(meters.id, id));
    return row ? parseRow(MeterSchema, "meters", row) : null;
  }
}

export class PostgresReadingRepository implements ReadingRepository {
  constructor(private readonly db: Db) {}

  forMeter(meterId: string, window: TimeWindow): Promise<Reading[]> {
    return this.forMeters([meterId], window);
  }

  async forMeters(meterIds: readonly string[], window: TimeWindow): Promise<Reading[]> {
    if (meterIds.length === 0) return [];
    const rows = await this.db
      .select()
      .from(readings)
      .where(
        and(
          inArray(readings.meterId, [...meterIds]),
          gte(readings.timestamp, window.from),
          lt(readings.timestamp, window.to),
        ),
      )
      .orderBy(asc(readings.meterId), asc(readings.timestamp));
    return rows.map((r) =>
      parseRow(ReadingSchema, "readings", { ...r, timestamp: iso(r.timestamp) }),
    );
  }
}

// ---------------------------------------------------------------- work orders

export class PostgresWorkOrderStore implements WorkOrderStore {
  constructor(private readonly db: Db) {}

  async list(filter: WorkOrderFilter = {}): Promise<WorkOrder[]> {
    const conditions: SQL[] = [];
    if (filter.status) {
      if (filter.status.length === 0) return [];
      conditions.push(inArray(workOrders.status, [...filter.status]));
    }
    if (filter.complexId !== undefined) conditions.push(eq(workOrders.complexId, filter.complexId));
    if (filter.severity !== undefined) conditions.push(eq(workOrders.severity, filter.severity));
    if (filter.anomalyId !== undefined) conditions.push(eq(workOrders.anomalyId, filter.anomalyId));
    const rows = await this.db
      .select()
      .from(workOrders)
      .where(and(...conditions))
      .orderBy(desc(workOrders.number));
    return rows.map(toWorkOrder);
  }

  async get(id: string): Promise<WorkOrder | null> {
    if (!isUuid(id)) return null; // a uuid column rejects other text with an error
    const [row] = await this.db.select().from(workOrders).where(eq(workOrders.id, id));
    return row ? toWorkOrder(row) : null;
  }

  async getByNumber(number: number): Promise<WorkOrder | null> {
    if (!Number.isInteger(number) || number < 1 || number > INT_MAX) return null;
    const [row] = await this.db.select().from(workOrders).where(eq(workOrders.number, number));
    return row ? toWorkOrder(row) : null;
  }

  async create(built: BuiltWorkOrder, notes: readonly WorkOrderNoteDraft[] = []): Promise<CreatedWorkOrder> {
    checkBuilt(built, notes);
    const o = built.order;
    try {
      return await this.db.transaction(async (tx) => {
        // No `number`: the identity column gives the next one.
        const [orderRow] = await tx
          .insert(workOrders)
          .values({
            ...o,
            createdAt: toDate(o.createdAt),
            startedAt: toDateOrNull(o.startedAt),
            resolvedAt: toDateOrNull(o.resolvedAt),
            updatedAt: toDate(o.updatedAt),
          })
          .returning();
        const stepRows =
          built.steps.length === 0
            ? []
            : await tx
                .insert(workOrderSteps)
                .values(built.steps.map((s) => ({ ...s, doneAt: toDateOrNull(s.doneAt) })))
                .returning();
        const [eventRow] = await insertEvent(tx, built.event);
        const noteRows =
          notes.length === 0
            ? []
            : await tx
                .insert(workOrderNotes)
                .values(notes.map((n) => ({ ...n, createdAt: toDate(n.createdAt) })))
                .returning();
        return {
          order: toWorkOrder(orderRow),
          steps: stepRows.map(toStep).sort((a, b) => a.position - b.position),
          event: toEvent(eventRow),
          notes: noteRows.map(toNote),
        };
      });
    } catch (error) {
      const { code, constraint } = pgError(error);
      if (code === UNIQUE_VIOLATION && constraint === ONE_ACTIVE_PER_ANOMALY) {
        throw new ActiveWorkOrderExistsError(o.anomalyId);
      }
      throw error;
    }
  }

  async transition(change: WorkOrderChange): Promise<{ order: WorkOrder; event: WorkOrderEvent }> {
    const from = checkChange(change, false);
    return this.db.transaction(async (tx) => {
      const order = await updateStatus(tx, change, from);
      const [eventRow] = await insertEvent(tx, change.event);
      return { order, event: toEvent(eventRow) };
    });
  }

  async resolve(
    change: WorkOrderChange,
    resolution: WorkOrderResolution,
  ): Promise<{ order: WorkOrder; event: WorkOrderEvent; resolution: WorkOrderResolution }> {
    const from = checkChange(change, true);
    if (resolution.workOrderId !== change.order.id) {
      throw new RangeError("The resolution belongs to a different work order.");
    }
    return this.db.transaction(async (tx) => {
      const order = await updateStatus(tx, change, from);
      const [eventRow] = await insertEvent(tx, change.event);
      const [resolutionRow] = await tx.insert(workOrderResolutions).values(resolution).returning();
      return { order, event: toEvent(eventRow), resolution: toResolution(resolutionRow) };
    });
  }

  async steps(workOrderId: string): Promise<WorkOrderStep[]> {
    if (!isUuid(workOrderId)) return [];
    const rows = await this.db
      .select()
      .from(workOrderSteps)
      .where(eq(workOrderSteps.workOrderId, workOrderId))
      .orderBy(asc(workOrderSteps.position));
    return rows.map(toStep);
  }

  async updateStep(update: StepUpdate): Promise<WorkOrderStep> {
    if (!isUuid(update.workOrderId) || !isUuid(update.stepId)) {
      throw new WorkOrderStepNotFoundError(update.workOrderId, update.stepId);
    }
    const [row] = await this.db
      .update(workOrderSteps)
      .set({ doneAt: toDateOrNull(update.doneAt), doneByRole: update.doneByRole, note: update.note })
      .where(and(eq(workOrderSteps.id, update.stepId), eq(workOrderSteps.workOrderId, update.workOrderId)))
      .returning();
    if (!row) throw new WorkOrderStepNotFoundError(update.workOrderId, update.stepId);
    return toStep(row);
  }

  async notes(workOrderId: string): Promise<WorkOrderNote[]> {
    if (!isUuid(workOrderId)) return [];
    const rows = await this.db
      .select()
      .from(workOrderNotes)
      .where(eq(workOrderNotes.workOrderId, workOrderId))
      .orderBy(asc(workOrderNotes.createdAt), asc(workOrderNotes.id));
    return rows.map(toNote);
  }

  async addNote(note: WorkOrderNoteDraft): Promise<WorkOrderNote> {
    if (!isUuid(note.workOrderId)) throw new WorkOrderNotFoundError(note.workOrderId);
    try {
      const [row] = await this.db
        .insert(workOrderNotes)
        .values({ ...note, createdAt: toDate(note.createdAt) })
        .returning();
      return toNote(row);
    } catch (error) {
      if (pgError(error).code === FOREIGN_KEY_VIOLATION) throw new WorkOrderNotFoundError(note.workOrderId);
      throw error;
    }
  }

  async events(workOrderId: string): Promise<WorkOrderEvent[]> {
    if (!isUuid(workOrderId)) return [];
    const rows = await this.db
      .select()
      .from(workOrderEvents)
      .where(eq(workOrderEvents.workOrderId, workOrderId))
      .orderBy(asc(workOrderEvents.at), asc(workOrderEvents.id));
    return rows.map(toEvent);
  }

  async resolution(workOrderId: string): Promise<WorkOrderResolution | null> {
    if (!isUuid(workOrderId)) return null;
    const [row] = await this.db
      .select()
      .from(workOrderResolutions)
      .where(eq(workOrderResolutions.workOrderId, workOrderId));
    return row ? toResolution(row) : null;
  }

  async listResolutions(range?: LocalDateRange): Promise<WorkOrderResolution[]> {
    const rows = await this.db
      .select()
      .from(workOrderResolutions)
      .where(
        range
          ? and(gte(workOrderResolutions.resolvedOn, range.from), lte(workOrderResolutions.resolvedOn, range.to))
          : undefined,
      )
      .orderBy(asc(workOrderResolutions.resolvedOn), asc(workOrderResolutions.workOrderId));
    return rows.map(toResolution);
  }

  async teams(): Promise<Team[]> {
    const rows = await this.db.select().from(teams).orderBy(asc(teams.name));
    return rows.map((r) => parseRow(TeamSchema, "teams", r));
  }

  async peekNextNumber(): Promise<number> {
    const result = await this.db.execute<{ next: number }>(sql`
      select (case when is_called then last_value + 1 else last_value end)::int as next
      from work_orders_number_seq
    `);
    return result.rows[0].next;
  }

  async reset(): Promise<ResetResult> {
    return resetDemo(this.db);
  }
}

// ------------------------------------------------------------------- helpers

const INT_MAX = 2_147_483_647;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (s: string) => UUID.test(s);

function insertEvent(tx: Executor, event: WorkOrderChange["event"]) {
  return tx
    .insert(workOrderEvents)
    .values({ ...event, at: toDate(event.at) })
    .returning();
}

/**
 * Writes the order's new status and times, only if it is still in `from`.
 * Throws when it has gone or another change got there first.
 */
async function updateStatus(tx: Executor, change: WorkOrderChange, from: WorkOrder["status"]): Promise<WorkOrder> {
  const o = change.order;
  if (!isUuid(o.id)) throw new WorkOrderNotFoundError(o.id);
  const [row] = await tx
    .update(workOrders)
    .set({
      status: o.status,
      startedAt: toDateOrNull(o.startedAt),
      resolvedAt: toDateOrNull(o.resolvedAt),
      updatedAt: toDate(o.updatedAt),
    })
    .where(and(eq(workOrders.id, o.id), eq(workOrders.status, from)))
    .returning();
  if (row) return toWorkOrder(row);
  const [exists] = await tx.select({ id: workOrders.id }).from(workOrders).where(eq(workOrders.id, o.id));
  throw exists ? new StaleWorkOrderError(o.id, from) : new WorkOrderNotFoundError(o.id);
}
