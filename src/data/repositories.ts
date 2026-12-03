import type { Severity, WorkOrderStatus } from "../domain/enums";
import type {
  Complex,
  ComplexId,
  ComplexWithMeters,
  Meter,
  Portfolio,
  Reading,
  Team,
  WorkOrder,
  WorkOrderEvent,
  WorkOrderNote,
  WorkOrderResolution,
  WorkOrderStep,
} from "../domain/types";
import type { TimeWindow } from "../domain/time";
import {
  canTransition,
  type BuiltWorkOrder,
  type NewWorkOrder,
  type WorkOrderEventDraft,
} from "../domain/workOrder";

// The interfaces the application services (src/server) use to read and write
// data (ticket GI-12, ARCHITECTURE.md sections 3 and 8.4). Services depend on
// these, never on Drizzle: the app gets the Postgres implementations from
// src/data/index.ts, and service tests use the in-memory fakes in
// src/data/memory.ts.
//
// Every row a repository returns has passed its GI-04 zod schema.

// ------------------------------------------------------------- reference data

export interface ComplexRepository {
  /** The single portfolio row (19 complexes, RM 26.87M a year). */
  getPortfolio(): Promise<Portfolio>;
  /** Every complex, by id. */
  listComplexes(): Promise<Complex[]>;
  /** A complex with its meters, or null when there is none with that id. */
  getComplex(id: ComplexId): Promise<ComplexWithMeters | null>;
  /** Meters by id; only one complex's when `complexId` is given. */
  listMeters(complexId?: ComplexId): Promise<Meter[]>;
  getMeter(id: string): Promise<Meter | null>;
}

export interface ReadingRepository {
  /** A meter's readings in the half-open window [from, to), oldest first. */
  forMeter(meterId: string, window: TimeWindow): Promise<Reading[]>;
  /** Several meters' readings in [from, to), by meter id then time. */
  forMeters(meterIds: readonly string[], window: TimeWindow): Promise<Reading[]>;
}

// ---------------------------------------------------------------- work orders

export interface WorkOrderFilter {
  status?: readonly WorkOrderStatus[];
  complexId?: ComplexId;
  severity?: Severity;
  anomalyId?: string;
}

/** Resolutions whose `resolvedOn` falls in [from, to], both "YYYY-MM-DD". */
export interface LocalDateRange {
  from: string;
  to: string;
}

/** A new order as saved: its display number, checklist and creation event. */
export interface CreatedWorkOrder {
  order: WorkOrder;
  steps: WorkOrderStep[];
  event: WorkOrderEvent;
  notes: WorkOrderNote[];
}

/** What `transitionWorkOrder` returns: the moved order and its event. */
export interface WorkOrderChange {
  order: NewWorkOrder;
  event: WorkOrderEventDraft;
}

/** Ticking (doneAt and doneByRole set) or unticking (both null) a step. */
export interface StepUpdate {
  workOrderId: string;
  stepId: string;
  doneAt: string | null;
  doneByRole: WorkOrderStep["doneByRole"];
  note: string | null;
}

export type WorkOrderNoteDraft = Omit<WorkOrderNote, "id">;

export interface ResetResult {
  /** Work orders left: the seeded ones. */
  workOrders: number;
  /** The display number the next new order gets (31 → "WO-031"). */
  nextNumber: number;
}

/**
 * Work orders and everything attached to them, plus the teams they are
 * assigned to. The full form of the `WorkOrderStore` in ARCHITECTURE.md 8.4.
 */
export interface WorkOrderStore {
  /** Orders matching every given filter, newest (highest number) first. */
  list(filter?: WorkOrderFilter): Promise<WorkOrder[]>;
  get(id: string): Promise<WorkOrder | null>;
  /** By display number: 31 for "WO-031". */
  getByNumber(number: number): Promise<WorkOrder | null>;

  /**
   * Saves a new Open order with its checklist, creation event and any notes,
   * in one transaction. The database gives it the next display number, so two
   * orders created at the same time never share one.
   *
   * Throws `ActiveWorkOrderExistsError` when the anomaly already has an Open
   * or InProgress order.
   */
  create(built: BuiltWorkOrder, notes?: readonly WorkOrderNoteDraft[]): Promise<CreatedWorkOrder>;

  /**
   * Saves a start or reopen and its event in one transaction. The change is
   * saved only if the order is still in `event.fromStatus`; otherwise it
   * throws `StaleWorkOrderError` (or `WorkOrderNotFoundError`). Resolving
   * goes through `resolve`, which also stores the resolution.
   */
  transition(change: WorkOrderChange): Promise<{ order: WorkOrder; event: WorkOrderEvent }>;

  /** Like `transition` to Resolved, and stores the resolution in the same transaction. */
  resolve(
    change: WorkOrderChange,
    resolution: WorkOrderResolution,
  ): Promise<{ order: WorkOrder; event: WorkOrderEvent; resolution: WorkOrderResolution }>;

  /** The checklist, by position. */
  steps(workOrderId: string): Promise<WorkOrderStep[]>;
  /** Ticks or unticks one step. Throws `WorkOrderStepNotFoundError`. */
  updateStep(update: StepUpdate): Promise<WorkOrderStep>;

  /** Notes, oldest first. */
  notes(workOrderId: string): Promise<WorkOrderNote[]>;
  /** Throws `WorkOrderNotFoundError` when the order does not exist. */
  addNote(note: WorkOrderNoteDraft): Promise<WorkOrderNote>;

  /** Status changes, oldest first. */
  events(workOrderId: string): Promise<WorkOrderEvent[]>;

  resolution(workOrderId: string): Promise<WorkOrderResolution | null>;
  /** Every stored resolution, or only those resolved within `range`. */
  listResolutions(range?: LocalDateRange): Promise<WorkOrderResolution[]>;

  /** Teams, by name. */
  teams(): Promise<Team[]>;

  /**
   * The number the next new order will probably get, for showing before it is
   * saved. Never use it to assign a number: `create` does that.
   */
  peekNextNumber(): Promise<number>;

  /** "Reset demo": back to the seeded work orders. */
  reset(): Promise<ResetResult>;
}

// ------------------------------------------------- checks shared by both stores

/**
 * Rejects a change that does not describe one allowed move of one order, before
 * anything is written. Returns the status the order must still be in.
 */
export function checkChange(change: WorkOrderChange, resolving: boolean): WorkOrderStatus {
  const { order, event } = change;
  if (event.workOrderId !== order.id) {
    throw new RangeError("The event belongs to a different work order.");
  }
  if (event.fromStatus === null) {
    throw new RangeError("A status change needs the status it moves from; creation uses create().");
  }
  if (event.toStatus !== order.status) {
    throw new RangeError("The event's new status does not match the order's.");
  }
  if (!canTransition(event.fromStatus, event.toStatus)) {
    throw new RangeError(`${event.fromStatus} → ${event.toStatus} is not an allowed status change.`);
  }
  if (resolving !== (event.toStatus === "Resolved")) {
    throw new RangeError(
      resolving ? "resolve() is only for moving to Resolved." : "Use resolve() to move an order to Resolved.",
    );
  }
  return event.fromStatus;
}

/** Rejects a create whose parts do not belong to the new order. */
export function checkBuilt(built: BuiltWorkOrder, notes: readonly WorkOrderNoteDraft[]): void {
  const id = built.order.id;
  const parts = [...built.steps, built.event, ...notes];
  if (parts.some((part) => part.workOrderId !== id)) {
    throw new RangeError("Every step, note and the event must belong to the new work order.");
  }
  if (built.order.status !== "Open" || built.event.fromStatus !== null || built.event.toStatus !== "Open") {
    throw new RangeError("A new work order starts Open, with a creation event.");
  }
}
