import type { Role, RootCause, WorkOrderStatus } from "./enums";
import type { CreateWorkOrderInput } from "./inputs";
import { expectedFor } from "./baseline";
import { toLocalIso, toMs, type Instant } from "./time";
import type {
  Anomaly,
  Baseline,
  Reading,
  WorkOrder,
  WorkOrderEvent,
  WorkOrderStep,
} from "./types";

// The work-order state machine (ARCHITECTURE.md section 5.2, GI-09):
//
//   [*] --> Open --> InProgress --> Resolved --> [*]
//                <-- (reopen)  --
//
// Pure: ids and `now` come from the caller, never from the clock or a random
// source. The work-order number, step ids and event ids are given by the
// database, so the drafts below leave them out.

// ---------------------------------------------------------------- transitions

/** Every allowed transition. Anything not listed here is rejected. */
export const WORK_ORDER_TRANSITIONS = {
  Open: ["InProgress"],
  InProgress: ["Open", "Resolved"],
  Resolved: [],
} as const satisfies Record<WorkOrderStatus, readonly WorkOrderStatus[]>;

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: WorkOrderStatus,
    readonly to: WorkOrderStatus,
  ) {
    super(
      from === "Resolved"
        ? `A resolved work order cannot change status (tried Resolved → ${to})`
        : `A work order cannot go from ${from} to ${to}`,
    );
    this.name = "InvalidTransitionError";
  }
}

/** True when the state machine allows `from → to`. */
export function canTransition(from: WorkOrderStatus, to: WorkOrderStatus): boolean {
  return (WORK_ORDER_TRANSITIONS[from] as readonly WorkOrderStatus[]).includes(to);
}

/** Throws `InvalidTransitionError` unless the state machine allows `from → to`. */
export function assertTransition(from: WorkOrderStatus, to: WorkOrderStatus): void {
  if (!canTransition(from, to)) {
    throw new InvalidTransitionError(from, to);
  }
}

/** A step or event before the database gives it an id. */
export type WorkOrderStepDraft = Omit<WorkOrderStep, "id">;
export type WorkOrderEventDraft = Omit<WorkOrderEvent, "id">;
/** A work order before the database gives it its display number. */
export type NewWorkOrder = Omit<WorkOrder, "number">;

/**
 * Moves a work order to `to`, after `assertTransition`. Returns the updated
 * order and the event for the activity feed; the input is not changed.
 *
 * - `startedAt` is set the first time the order goes to InProgress and kept
 *   after a reopen (the events keep the full history).
 * - `resolvedAt` is set on Resolved, so it is set exactly when the status is
 *   Resolved, as `WorkOrderSchema` requires.
 */
export function transitionWorkOrder<T extends NewWorkOrder>(
  order: T,
  to: WorkOrderStatus,
  context: { now: Instant; actorRole: Role },
): { order: T; event: WorkOrderEventDraft } {
  assertTransition(order.status, to);
  const at = toLocalIso(context.now);
  return {
    order: {
      ...order,
      status: to,
      startedAt: to === "InProgress" && order.startedAt === null ? at : order.startedAt,
      resolvedAt: to === "Resolved" ? at : null,
      updatedAt: at,
    },
    event: {
      workOrderId: order.id,
      fromStatus: order.status,
      toStatus: to,
      actorRole: context.actorRole,
      at,
    },
  };
}

// --------------------------------------------------------------------- create

export interface BuildWorkOrderContext {
  /** The new order's uuid, made by the caller. */
  id: string;
  now: Instant;
  raisedByRole: Role;
}

export interface BuiltWorkOrder {
  order: NewWorkOrder;
  /** The checklist, in the order the form listed it. */
  steps: WorkOrderStepDraft[];
  /** The creation event: `fromStatus` is null. */
  event: WorkOrderEventDraft;
}

/**
 * Builds a new Open work order from an anomaly and the create form.
 *
 * Severity, complex, meter and the anomaly's id and label always come from the
 * anomaly. The title and steps come from the form: the dialog prefills them
 * from the anomaly and its rule's playbook, and the user may edit them. The
 * form's optional note is saved by the work-order service (GI-14), not here.
 *
 * Throws when the form names a different anomaly.
 */
export function buildWorkOrder(
  anomaly: Anomaly,
  input: CreateWorkOrderInput,
  context: BuildWorkOrderContext,
): BuiltWorkOrder {
  if (input.anomalyId !== anomaly.id) {
    throw new RangeError(
      `The form is for anomaly ${input.anomalyId}, not ${anomaly.id}`,
    );
  }
  const at = toLocalIso(context.now);
  const order: NewWorkOrder = {
    id: context.id,
    anomalyId: anomaly.id,
    anomalyLabel: anomaly.label,
    complexId: anomaly.complexId,
    meterId: anomaly.meterId,
    title: input.title,
    severity: anomaly.severity,
    status: "Open",
    assigneeTeamId: input.assigneeTeamId,
    dueDate: input.dueDate,
    raisedByRole: context.raisedByRole,
    createdAt: at,
    startedAt: null,
    resolvedAt: null,
    updatedAt: at,
  };
  return {
    order,
    steps: input.steps.map((text, position) => ({
      workOrderId: context.id,
      position,
      text,
      doneAt: null,
      doneByRole: null,
      note: null,
    })),
    event: {
      workOrderId: context.id,
      fromStatus: null,
      toStatus: "Open",
      actorRole: context.raisedByRole,
      at,
    },
  };
}

// -------------------------------------------------------------------- resolve

/** What the resolve dialog has filled in so far. */
export interface ResolveFields {
  summary?: string | null;
  rootCause?: RootCause | null;
  /** "YYYY-MM-DD"; `markResolvedInputSchema` checks it is not in the future. */
  resolvedOn?: string | null;
}

export type CanResolveResult = { ok: true } | { ok: false; reasons: string[] };

/**
 * Whether a work order can be resolved with these fields: it must be
 * InProgress and have a summary, a root cause and a resolved date. Recovery
 * (`verifyRecovery`) is not required; it only informs the "verified" tick.
 * Every missing piece is listed, so the dialog can show them all at once.
 */
export function canResolve(
  order: Pick<WorkOrder, "status">,
  fields: ResolveFields,
): CanResolveResult {
  const reasons: string[] = [];
  if (!canTransition(order.status, "Resolved")) {
    reasons.push(
      order.status === "Resolved"
        ? "The work order is already resolved"
        : "Start the work order before resolving it",
    );
  }
  if (!fields.summary?.trim()) reasons.push("Add a summary of what was done");
  if (!fields.rootCause) reasons.push("Choose a root cause");
  if (!fields.resolvedOn) reasons.push("Enter the resolved date");
  return reasons.length === 0 ? { ok: true } : { ok: false, reasons };
}

// ------------------------------------------------------------------- recovery

/** Use counts as recovered at or below expected × (1 + this). */
export const RECOVERY_TOLERANCE = 0.1;
/** How many complete hours before `now` are checked. */
export const RECOVERY_WINDOW_HOURS = 6;

const HOUR_MS = 60 * 60 * 1000;
/** Absorbs float error, so exactly expected × 1.10 counts as within tolerance. */
const EPSILON = 1e-9;

export interface RecoveryHour {
  /** Start of the hour, local ISO. */
  hour: string;
  /** Use in that hour, or null when there is no reading. */
  observed: number | null;
  /** The baseline for that hour, or null when it has none. */
  expected: number | null;
  withinTolerance: boolean;
}

export interface RecoveryCheck {
  /**
   * "recovered": every hour is at or below expected × 1.10.
   * "not-recovered": at least one hour is above it.
   * "insufficient-data": an hour has no reading or no baseline, and no hour
   * is above the limit, so the check cannot say.
   */
  status: "recovered" | "not-recovered" | "insufficient-data";
  hours: RecoveryHour[];
}

/**
 * Checks whether a meter's use is back to normal: each of the last
 * `RECOVERY_WINDOW_HOURS` complete local hours before `now` must be at or
 * below its baseline × (1 + `RECOVERY_TOLERANCE`). Use below the baseline
 * counts as recovered. Readings in the same hour are added up; readings of
 * other meters are ignored.
 */
export function verifyRecovery(
  readings: readonly Reading[],
  baseline: Baseline,
  now: Instant,
): RecoveryCheck {
  // Malaysia is a whole-hour offset from UTC, so UTC hours are local hours.
  const windowEnd = Math.floor(toMs(now) / HOUR_MS) * HOUR_MS;
  const windowStart = windowEnd - RECOVERY_WINDOW_HOURS * HOUR_MS;

  const observedByHour = new Map<number, number>();
  for (const reading of readings) {
    if (reading.meterId !== baseline.meterId) continue;
    const ms = toMs(reading.timestamp);
    if (ms < windowStart || ms >= windowEnd) continue;
    const hourStart = Math.floor(ms / HOUR_MS) * HOUR_MS;
    observedByHour.set(hourStart, (observedByHour.get(hourStart) ?? 0) + reading.value);
  }

  const hours: RecoveryHour[] = [];
  for (let start = windowStart; start < windowEnd; start += HOUR_MS) {
    const observed = observedByHour.get(start) ?? null;
    const expected = expectedFor(baseline, new Date(start));
    hours.push({
      hour: toLocalIso(new Date(start)),
      observed,
      expected,
      withinTolerance:
        observed !== null && expected !== null && observed <= expected * (1 + RECOVERY_TOLERANCE) + EPSILON,
    });
  }

  const overLimit = hours.some(
    (h) => h.observed !== null && h.expected !== null && !h.withinTolerance,
  );
  const status = overLimit
    ? "not-recovered"
    : hours.every((h) => h.withinTolerance)
      ? "recovered"
      : "insufficient-data";
  return { status, hours };
}
