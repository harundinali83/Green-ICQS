import { randomUUID } from "node:crypto";
import {
  ActiveWorkOrderExistsError,
  StaleWorkOrderError,
  WorkOrderNotFoundError,
  WorkOrderStepNotFoundError,
  type CreatedWorkOrder,
} from "@/data";
import { anomalyTitle } from "@/domain/anomalyTitle";
import { formatWorkOrderLabel, parseWorkOrderLabel } from "@/domain/displayIds";
import type { MeterUnit, Role, RootCause, RuleId, Severity, WorkOrderStatus } from "@/domain/enums";
import { DEMO_FACTORS } from "@/domain/factors";
import { linkedWorkOrder } from "@/domain/monitoring";
import { estimateSavings, roundDailyExcess, STORED_EXCESS_ROUNDING } from "@/domain/savings";
import { toLocalIso } from "@/domain/time";
import { isNewWorkOrder, isOverdue, WORK_ORDER_SEARCH_MAX_LENGTH } from "@/domain/workOrderList";
import type {
  ComplexId,
  SavingsEstimate,
  Team,
  WorkOrder,
  WorkOrderEvent,
  WorkOrderNote,
  WorkOrderResolution,
  WorkOrderStep,
} from "@/domain/types";
import {
  buildActivity,
  buildStatusTimeline,
  stepProgress,
  type ActivityItem,
  type StatusTimeline,
  type StepProgress,
} from "@/domain/workOrderActivity";
import {
  buildWorkOrder,
  canTransition,
  InvalidTransitionError,
  RECOVERY_WINDOW_HOURS,
  transitionWorkOrder,
  verifyRecovery,
  type RecoveryCheck,
} from "@/domain/workOrder";
import { ROLE_LABELS } from "./auth";
import {
  defaultMonitoringDeps,
  findAnomaly,
  type ComplexOption,
  type FoundAnomaly,
  type MonitoringDeps,
} from "./monitoring";

// The work-order service (ticket GI-14): create, list, start, reopen and
// resolve work orders, and preview their savings. It combines the store with
// the GI-09 state machine and the GI-05 savings formulas, and takes the role
// as an argument: the server actions (./actions/workOrders.ts) get it from
// `authorize()`, so these functions run in tests without a request.
//
// Expected failures (unknown order, anomaly already has an order, someone
// else moved it first, ...) throw `WorkOrderServiceError`, which the actions
// turn into a result the forms can show.
//
// GI-16 adds the checklist, notes, the activity feed and the status timeline
// at the end of the file.

// ------------------------------------------------------------------ wiring

export interface WorkOrderDeps extends MonitoringDeps {
  /** A new work order's uuid. */
  newId: () => string;
}

export function defaultWorkOrderDeps(): WorkOrderDeps {
  return { ...defaultMonitoringDeps(), newId: randomUUID };
}

/** Orders listed under "Recently resolved" on the work-orders screen. */
export const RECENTLY_RESOLVED_LIMIT = 5;

const HOUR_MS = 60 * 60 * 1000;

// ------------------------------------------------------------------ errors

export type WorkOrderErrorCode =
  /** No work order with that id. */
  | "not-found"
  /** The rules no longer find the order's anomaly, so there is nothing to build on or measure. */
  | "anomaly-not-found"
  /** The anomaly already has an Open or In progress order. */
  | "active-order-exists"
  /** The state machine does not allow the move (e.g. resolving an Open order). */
  | "invalid-transition"
  /** Another viewer changed the order after it was read. */
  | "stale"
  /** The order is resolved, so its steps and notes can no longer change. */
  | "read-only"
  /** No checklist step with that id on the order. */
  | "step-not-found"
  /** A field is wrong; `fieldErrors` says which. */
  | "invalid-input";

export class WorkOrderServiceError extends Error {
  constructor(
    readonly code: WorkOrderErrorCode,
    message: string,
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "WorkOrderServiceError";
  }
}

/** Repository and state-machine errors → `WorkOrderServiceError`; anything else is rethrown. */
function translate(error: unknown): never {
  if (error instanceof WorkOrderServiceError) throw error;
  if (error instanceof WorkOrderNotFoundError) {
    throw new WorkOrderServiceError("not-found", "This work order no longer exists.");
  }
  if (error instanceof WorkOrderStepNotFoundError) {
    throw new WorkOrderServiceError("step-not-found", "This step is no longer on the work order.");
  }
  if (error instanceof StaleWorkOrderError) {
    throw new WorkOrderServiceError(
      "stale",
      "Someone else changed this work order. Reload it to see its current status.",
    );
  }
  if (error instanceof ActiveWorkOrderExistsError) {
    throw new WorkOrderServiceError("active-order-exists", "This anomaly already has an active work order.");
  }
  if (error instanceof InvalidTransitionError) {
    throw new WorkOrderServiceError("invalid-transition", error.message);
  }
  throw error;
}

async function getOrder(id: string, deps: WorkOrderDeps): Promise<WorkOrder> {
  const order = await deps.repos.workOrders.get(id);
  if (!order) throw new WorkOrderServiceError("not-found", "This work order no longer exists.");
  return order;
}

// ------------------------------------------------------------------ create

export interface CreateWorkOrderFields {
  title: string;
  assigneeTeamId: string;
  /** "YYYY-MM-DD"; the action checks it is not in the past. */
  dueDate: string;
  /**
   * The checklist from the dialog, which prefills it from the playbook and
   * lets the user edit it. Left out, the anomaly's playbook is used.
   */
  steps?: readonly string[];
  /** Saved as the order's first note, by the assigned team. */
  notes?: string;
}

/**
 * Creates an Open work order from a live anomaly. Severity, complex, meter and
 * the anomaly label come from the anomaly; the event records `actorRole`.
 */
export async function createWorkOrder(
  anomalyIdOrLabel: string,
  fields: CreateWorkOrderFields,
  actorRole: Role,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<CreatedWorkOrder> {
  const [found, teams] = await Promise.all([findAnomaly(anomalyIdOrLabel, deps), deps.repos.workOrders.teams()]);
  if (!found) {
    throw new WorkOrderServiceError("anomaly-not-found", "This anomaly is no longer detected.");
  }
  const team = teams.find((t) => t.id === fields.assigneeTeamId);
  if (!team) {
    throw new WorkOrderServiceError("invalid-input", "Choose a team from the list.", {
      assigneeTeamId: ["Choose a team from the list"],
    });
  }

  const { anomaly } = found;
  // The store's partial unique index is the real guard against a race; this
  // check gives the usual case a message that names the existing order.
  const existing = linkedWorkOrder(anomaly.id, await deps.repos.workOrders.list({ anomalyId: anomaly.id }));
  if (existing && existing.status !== "Resolved") {
    throw new WorkOrderServiceError(
      "active-order-exists",
      `${anomaly.label} already has an active work order, ${formatWorkOrderLabel(existing.number)}.`,
    );
  }

  const steps = fields.steps === undefined || fields.steps.length === 0 ? found.playbook : [...fields.steps];
  const built = buildWorkOrder(
    anomaly,
    {
      anomalyId: anomaly.id,
      title: fields.title,
      assigneeTeamId: team.id,
      dueDate: fields.dueDate,
      steps,
      notes: fields.notes,
    },
    { id: deps.newId(), now: found.now, raisedByRole: actorRole },
  );
  const notes = fields.notes
    ? [{ workOrderId: built.order.id, author: team.name, text: fields.notes, createdAt: built.order.createdAt }]
    : [];
  try {
    return await deps.repos.workOrders.create(built, notes);
  } catch (error) {
    translate(error);
  }
}

/** The teams a work order can be assigned to, by name (the create dialog, GI-22). */
export function listTeams(deps: WorkOrderDeps = defaultWorkOrderDeps()): Promise<Team[]> {
  return deps.repos.workOrders.teams();
}

// ------------------------------------------------------------- start, reopen

export interface StatusChange {
  order: WorkOrder;
  event: WorkOrderEvent;
}

async function move(id: string, to: "InProgress" | "Open", actorRole: Role, deps: WorkOrderDeps) {
  try {
    const order = await getOrder(id, deps);
    return await deps.repos.workOrders.transition(transitionWorkOrder(order, to, { now: deps.now(), actorRole }));
  } catch (error) {
    translate(error);
  }
}

/** Open → In progress. */
export function startWork(id: string, actorRole: Role, deps: WorkOrderDeps = defaultWorkOrderDeps()): Promise<StatusChange> {
  return move(id, "InProgress", actorRole, deps);
}

/** In progress → Open ("Move back to Open"). A resolved order stays resolved. */
export function reopenWorkOrder(
  id: string,
  actorRole: Role,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<StatusChange> {
  return move(id, "Open", actorRole, deps);
}

// ----------------------------------------------------------------- savings

/** The daily excess a resolution stores savings on, rounded, and the estimate it gives. */
function savingsFor(orderId: string, found: FoundAnomaly): { perDay: number; unit: MeterUnit; estimate: SavingsEstimate } {
  const unit = found.meter.unit;
  const perDay = roundDailyExcess(found.impact.unitsPerDay);
  const estimate = estimateSavings({ workOrderId: orderId, unit, perDay }, DEMO_FACTORS);
  const unitLabel = unit === "m3" ? "m³" : unit;
  return {
    perDay,
    unit,
    estimate: {
      ...estimate,
      assumptions: [
        ...estimate.assumptions,
        `Daily excess rounded to the nearest ${STORED_EXCESS_ROUNDING} ${unitLabel}`,
      ],
    },
  };
}

/** Whether the order's meter has been back within 10% of baseline for the last 6 complete hours. */
async function recoveryOf(found: FoundAnomaly, deps: WorkOrderDeps): Promise<RecoveryCheck | null> {
  if (!found.baseline) return null;
  const end = Math.floor(found.now.getTime() / HOUR_MS) * HOUR_MS;
  const readings = await deps.repos.readings.forMeter(found.meter.id, {
    from: new Date(end - RECOVERY_WINDOW_HOURS * HOUR_MS),
    to: found.now,
  });
  return verifyRecovery(readings, found.baseline, found.now);
}

export type SavingsPreview =
  | {
      /** An Open or In progress order: what resolving it now would store. */
      kind: "estimate";
      unit: MeterUnit;
      /** The rounded daily excess the estimate is built on. */
      perDay: number;
      estimate: SavingsEstimate;
      /** Prefills the resolve dialog's "verified" tick; null when the meter has no baseline. */
      recovery: RecoveryCheck | null;
    }
  | {
      /** A resolved order: the savings stored when it was resolved. */
      kind: "stored";
      resolution: WorkOrderResolution;
    }
  | {
      /** An Open or In progress order whose anomaly the rules no longer find. */
      kind: "unavailable";
      reason: string;
    };

/** The "Savings when resolved" panel and the resolve dialog. */
export async function previewSavings(id: string, deps: WorkOrderDeps = defaultWorkOrderDeps()): Promise<SavingsPreview> {
  const order = await getOrder(id, deps);
  if (order.status === "Resolved") return storedSavings(order, deps);
  return estimatedSavings(order, await findAnomaly(order.anomalyId, deps), deps);
}

async function storedSavings(order: WorkOrder, deps: WorkOrderDeps): Promise<SavingsPreview> {
  const resolution = await deps.repos.workOrders.resolution(order.id);
  if (resolution) return { kind: "stored", resolution };
  return { kind: "unavailable", reason: "No savings were stored for this work order." };
}

/** An Open or In progress order's savings, from its live anomaly (`findAnomaly`). */
async function estimatedSavings(
  order: WorkOrder,
  found: FoundAnomaly | null,
  deps: WorkOrderDeps,
): Promise<SavingsPreview> {
  if (!found) {
    return { kind: "unavailable", reason: `${order.anomalyLabel} is no longer detected, so its savings cannot be estimated.` };
  }
  const { perDay, unit, estimate } = savingsFor(order.id, found);
  return { kind: "estimate", unit, perDay, estimate, recovery: await recoveryOf(found, deps) };
}

// ----------------------------------------------------------------- resolve

export interface ResolveFields {
  summary: string;
  /** "YYYY-MM-DD"; the action checks it is not in the future. */
  resolvedOn: string;
  rootCause: RootCause;
  /** The user's tick. `verifyRecovery` prefills it but never overrides it. */
  verified: boolean;
}

export interface ResolvedWorkOrder extends StatusChange {
  resolution: WorkOrderResolution;
  /** What `verifyRecovery` found at resolve time; null when the meter has no baseline. */
  recovery: RecoveryCheck | null;
}

/**
 * In progress → Resolved. Runs `verifyRecovery`, computes the savings on the
 * anomaly's rounded daily excess and stores them with the resolution, so a
 * later factor change does not rewrite them.
 */
export async function resolveWorkOrder(
  id: string,
  fields: ResolveFields,
  actorRole: Role,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<ResolvedWorkOrder> {
  try {
    const order = await getOrder(id, deps);
    if (!canTransition(order.status, "Resolved")) throw new InvalidTransitionError(order.status, "Resolved");
    const found = await findAnomaly(order.anomalyId, deps);
    if (!found) {
      throw new WorkOrderServiceError(
        "anomaly-not-found",
        `${order.anomalyLabel} is no longer detected, so its savings cannot be computed.`,
      );
    }
    const recovery = await recoveryOf(found, deps);
    const { estimate } = savingsFor(order.id, found);
    const resolution: WorkOrderResolution = {
      ...estimate,
      summary: fields.summary,
      resolvedOn: fields.resolvedOn,
      rootCause: fields.rootCause,
      verified: fields.verified,
    };
    const change = transitionWorkOrder(order, "Resolved", { now: found.now, actorRole });
    return { ...(await deps.repos.workOrders.resolve(change, resolution)), recovery };
  } catch (error) {
    translate(error);
  }
}

// -------------------------------------------------------------------- list

export type WorkOrderTab = "all" | "active" | "resolved";

export interface WorkOrderListQuery {
  tab?: WorkOrderTab;
  complexId?: ComplexId;
  severity?: Severity;
  /** Matches the WO number, the anomaly label, the title or the meter (case-insensitive). */
  search?: string;
  /** Gives the words the viewer sees, so a search in their language matches too (GI-37). */
  translate?: SearchTranslator;
}

/** Titles may be typed by a person, names never are, so they are translated differently. */
export interface SearchTranslator {
  title: (text: string) => string;
  name: (text: string) => string;
}

export interface WorkOrderListItem {
  id: string;
  number: number;
  /** "WO-031" */
  label: string;
  title: string;
  anomalyId: string;
  anomalyLabel: string;
  complexId: ComplexId;
  complexShortName: string;
  meterId: string;
  meterName: string;
  severity: Severity;
  status: WorkOrderStatus;
  assigneeTeamId: string | null;
  assigneeTeamName: string | null;
  dueDate: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** Created on the demo clock's day (GI-23). */
  isNew: boolean;
  /** Open or In progress and due before the demo clock's day (GI-23). */
  isOverdue: boolean;
}

export interface RecentlyResolvedItem {
  id: string;
  label: string;
  title: string;
  complexShortName: string;
  resolvedOn: string;
  savedRM: number;
}

export interface WorkOrderList {
  tab: WorkOrderTab;
  /** The tab's orders, newest (highest number) first. */
  items: WorkOrderListItem[];
  /** Per tab, with the complex, severity and search filters applied. */
  counts: Record<WorkOrderTab, number>;
  /** The newest resolutions (by resolved date) among the filtered orders. */
  recentlyResolved: RecentlyResolvedItem[];
  /** The complexes in the data by annual utility spend (as the complex switcher), for the complex filter. */
  complexes: ComplexOption[];
  /** The demo clock's "now" as a local ISO string: "today" on the screen. */
  now: string;
}

const ACTIVE: readonly WorkOrderStatus[] = ["Open", "InProgress"];

function inTab(status: WorkOrderStatus, tab: WorkOrderTab): boolean {
  if (tab === "all") return true;
  return tab === "active" ? ACTIVE.includes(status) : status === "Resolved";
}

function matches(item: WorkOrderListItem, search: string, translate?: SearchTranslator): boolean {
  const needle = search.slice(0, WORK_ORDER_SEARCH_MAX_LENGTH).trim().toLowerCase();
  if (needle === "") return true;
  const fields = [item.label, String(item.number), item.anomalyLabel, item.title, item.meterName];
  if (translate) fields.push(translate.title(item.title), translate.name(item.meterName));
  return fields.some((field) => field.toLowerCase().includes(needle));
}

/** The work-orders screen: one tab's orders, the count per tab and "Recently resolved". */
export async function listWorkOrders(
  query: WorkOrderListQuery = {},
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<WorkOrderList> {
  const tab = query.tab ?? "all";
  const now = toLocalIso(deps.now());
  const { workOrders, complexes } = deps.repos;
  const [orders, resolutions, pilot, meters, teams] = await Promise.all([
    workOrders.list({ complexId: query.complexId, severity: query.severity }),
    workOrders.listResolutions(),
    complexes.listComplexes(),
    complexes.listMeters(),
    workOrders.teams(),
  ]);
  const complexName = new Map(pilot.map((c) => [c.id, c.shortName]));
  const meterName = new Map(meters.map((m) => [m.id, m.name]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));

  const filtered = orders
    .map(
      (o): WorkOrderListItem => ({
        id: o.id,
        number: o.number,
        label: formatWorkOrderLabel(o.number),
        title: o.title,
        anomalyId: o.anomalyId,
        anomalyLabel: o.anomalyLabel,
        complexId: o.complexId,
        complexShortName: complexName.get(o.complexId) ?? o.complexId,
        meterId: o.meterId,
        meterName: meterName.get(o.meterId) ?? o.meterId,
        severity: o.severity,
        status: o.status,
        assigneeTeamId: o.assigneeTeamId,
        assigneeTeamName: o.assigneeTeamId === null ? null : (teamName.get(o.assigneeTeamId) ?? o.assigneeTeamId),
        dueDate: o.dueDate,
        createdAt: o.createdAt,
        resolvedAt: o.resolvedAt,
        isNew: isNewWorkOrder(o.createdAt, now),
        isOverdue: isOverdue(o.dueDate, o.status, now),
      }),
    )
    .filter((item) => matches(item, query.search ?? "", query.translate));

  const byId = new Map(filtered.map((item) => [item.id, item]));
  const recentlyResolved = resolutions
    .flatMap((r) => {
      const item = byId.get(r.workOrderId);
      return item && item.status === "Resolved" ? [{ item, r }] : [];
    })
    .sort((a, b) => b.r.resolvedOn.localeCompare(a.r.resolvedOn) || b.item.number - a.item.number)
    .slice(0, RECENTLY_RESOLVED_LIMIT)
    .map(
      ({ item, r }): RecentlyResolvedItem => ({
        id: item.id,
        label: item.label,
        title: item.title,
        complexShortName: item.complexShortName,
        resolvedOn: r.resolvedOn,
        savedRM: r.savedRM,
      }),
    );

  return {
    tab,
    items: filtered.filter((item) => inTab(item.status, tab)),
    counts: {
      all: filtered.length,
      active: filtered.filter((item) => inTab(item.status, "active")).length,
      resolved: filtered.filter((item) => inTab(item.status, "resolved")).length,
    },
    recentlyResolved,
    complexes: [...pilot]
      .sort((a, b) => b.annualUtilitySpendRM - a.annualUtilitySpendRM)
      .map((c) => ({ id: c.id, shortName: c.shortName })),
    now,
  };
}

// ---------------------------------------------- checklist and activity (GI-16)

/** Longest note text and note author, as in `AddNoteInputSchema`. */
export const NOTE_MAX_LENGTH = 2000;
export const NOTE_AUTHOR_MAX_LENGTH = 100;

function roleLabel(role: Role): string {
  return ROLE_LABELS[role];
}

/** Steps and notes of a resolved order cannot change. */
function assertEditable(order: WorkOrder, what: "steps" | "notes"): void {
  if (order.status === "Resolved") {
    throw new WorkOrderServiceError(
      "read-only",
      `${formatWorkOrderLabel(order.number)} is resolved, so its ${what} can no longer change.`,
    );
  }
}

export interface Checklist {
  steps: WorkOrderStep[];
  progress: StepProgress;
  /** True once the order is resolved: the screen shows the steps without checkboxes. */
  readOnly: boolean;
}

/** The "Recommended steps" panel. */
export async function getChecklist(id: string, deps: WorkOrderDeps = defaultWorkOrderDeps()): Promise<Checklist> {
  const order = await getOrder(id, deps);
  const steps = await deps.repos.workOrders.steps(order.id);
  return { steps, progress: stepProgress(steps), readOnly: order.status === "Resolved" };
}

export interface ToggleStepFields {
  done: boolean;
  /** Replaces the step's note when given; left out, the note it has is kept. */
  note?: string;
}

export interface ToggledStep {
  step: WorkOrderStep;
  progress: StepProgress;
}

/**
 * Ticks or unticks one step of an Open or In progress order. Ticking records
 * the time (demo clock) and `actorRole`; ticking a step that is already done
 * keeps its first time and role. Unticking clears both. The note is kept
 * either way unless a new one is given.
 */
export async function toggleStep(
  workOrderId: string,
  stepId: string,
  fields: ToggleStepFields,
  actorRole: Role,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<ToggledStep> {
  try {
    const order = await getOrder(workOrderId, deps);
    assertEditable(order, "steps");
    const steps = await deps.repos.workOrders.steps(order.id);
    const current = steps.find((s) => s.id === stepId);
    if (!current) throw new WorkOrderStepNotFoundError(order.id, stepId);

    const note = fields.note?.trim() || current.note;
    const keepDone = fields.done && current.doneAt !== null;
    // TODO: updateStep does not re-check the order's status, so a toggle that
    // races a resolve can still land. Accepted for the demo (GI-16).
    const step = await deps.repos.workOrders.updateStep({
      workOrderId: order.id,
      stepId,
      doneAt: !fields.done ? null : keepDone ? current.doneAt : toLocalIso(deps.now()),
      doneByRole: !fields.done ? null : keepDone ? current.doneByRole : actorRole,
      note: note || null,
    });
    return { step, progress: stepProgress(steps.map((s) => (s.id === step.id ? step : s))) };
  } catch (error) {
    translate(error);
  }
}

export interface AddNoteFields {
  text: string;
  /** A team or person; left out or blank, the role's label ("Maintenance Lead"). */
  author?: string;
}

/** Adds a note to an Open or In progress order. Empty and blank notes are rejected. */
export async function addNote(
  workOrderId: string,
  fields: AddNoteFields,
  actorRole: Role,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<WorkOrderNote> {
  const text = fields.text.trim();
  const author = fields.author?.trim() || roleLabel(actorRole);
  const fieldErrors: Record<string, string[]> = {};
  if (text === "") fieldErrors.text = ["Write a note before adding it"];
  else if (text.length > NOTE_MAX_LENGTH) fieldErrors.text = [`Keep the note under ${NOTE_MAX_LENGTH} characters`];
  if (author.length > NOTE_AUTHOR_MAX_LENGTH) {
    fieldErrors.author = [`Keep the name under ${NOTE_AUTHOR_MAX_LENGTH} characters`];
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new WorkOrderServiceError("invalid-input", "Check the highlighted fields.", fieldErrors);
  }
  try {
    const order = await getOrder(workOrderId, deps);
    assertEditable(order, "notes");
    return await deps.repos.workOrders.addNote({
      workOrderId: order.id,
      author,
      text,
      createdAt: toLocalIso(deps.now()),
    });
  } catch (error) {
    translate(error);
  }
}

/** "Notes & activity": notes and status changes, newest first, each with its author and time. */
export async function getActivity(id: string, deps: WorkOrderDeps = defaultWorkOrderDeps()): Promise<ActivityItem[]> {
  const order = await getOrder(id, deps);
  const [notes, events] = await Promise.all([
    deps.repos.workOrders.notes(order.id),
    deps.repos.workOrders.events(order.id),
  ]);
  return buildActivity(notes, events, roleLabel);
}

/** The status bar: created, started and resolved times, and who did each. */
export async function getStatusTimeline(
  id: string,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<StatusTimeline> {
  const order = await getOrder(id, deps);
  return buildStatusTimeline(order, await deps.repos.workOrders.events(order.id), roleLabel);
}

// --------------------------------------------------------- detail (GI-24)

export interface LinkedAnomaly {
  id: string;
  /** "A-101" */
  label: string;
  /** "AHU-3 drawing 38% above baseline"; null when the rules no longer find it. */
  title: string | null;
  ruleId: RuleId | null;
  /** The onset; null when the rules no longer find it. */
  start: string | null;
  /** False for anomalies outside the readings (A-088): there is no anomaly page to link to. */
  live: boolean;
}

export interface WorkOrderDetail {
  /** The demo clock's "now" as a local ISO string. */
  now: string;
  order: WorkOrder & {
    /** "WO-031" */
    label: string;
    /** Open or In progress and due before the demo clock's day. */
    isOverdue: boolean;
  };
  complex: { id: ComplexId; shortName: string };
  meter: { id: string; name: string; location: string; unit: MeterUnit };
  team: Team | null;
  anomaly: LinkedAnomaly;
  checklist: Checklist;
  activity: ActivityItem[];
  timeline: StatusTimeline;
  /** "Savings when resolved" before resolving; the stored savings after. */
  savings: SavingsPreview;
  /** Set once the order is resolved. */
  resolution: WorkOrderResolution | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** By display label ("WO-031") or uuid; null for anything else or an unknown order. */
async function findOrder(idOrLabel: string, deps: WorkOrderDeps): Promise<WorkOrder | null> {
  const number = parseWorkOrderLabel(idOrLabel);
  if (number !== null) return deps.repos.workOrders.getByNumber(number);
  if (UUID_PATTERN.test(idOrLabel)) return deps.repos.workOrders.get(idOrLabel);
  return null;
}

/**
 * Everything the work-order screen shows (GI-24), for an order by its display
 * label ("WO-031") or id. Null when there is no such order, so the page can
 * show "not found". The rules run once, for the linked anomaly's headline and
 * the savings estimate of an Open or In progress order.
 */
export async function getWorkOrderDetail(
  idOrLabel: string,
  deps: WorkOrderDeps = defaultWorkOrderDeps(),
): Promise<WorkOrderDetail | null> {
  const order = await findOrder(idOrLabel, deps);
  if (!order) return null;
  const now = toLocalIso(deps.now());
  const { workOrders, complexes } = deps.repos;
  const [found, complex, meter, teams, steps, notes, events, resolution] = await Promise.all([
    findAnomaly(order.anomalyId, deps),
    complexes.getComplex(order.complexId),
    complexes.getMeter(order.meterId),
    workOrders.teams(),
    workOrders.steps(order.id),
    workOrders.notes(order.id),
    workOrders.events(order.id),
    order.status === "Resolved" ? workOrders.resolution(order.id) : Promise.resolve(null),
  ]);
  const savings: SavingsPreview =
    order.status === "Resolved"
      ? resolution
        ? { kind: "stored", resolution }
        : { kind: "unavailable", reason: "No savings were stored for this work order." }
      : await estimatedSavings(order, found, deps);

  return {
    now,
    order: {
      ...order,
      label: formatWorkOrderLabel(order.number),
      isOverdue: isOverdue(order.dueDate, order.status, now),
    },
    complex: { id: order.complexId, shortName: complex?.shortName ?? order.complexId },
    meter: {
      id: order.meterId,
      name: meter?.name ?? order.meterId,
      location: meter?.location ?? "",
      unit: meter?.unit ?? "kWh",
    },
    team: teams.find((t) => t.id === order.assigneeTeamId) ?? null,
    anomaly: found
      ? {
          id: found.anomaly.id,
          label: found.anomaly.label,
          title: anomalyTitle({
            ruleId: found.anomaly.ruleId,
            meterName: found.meter.name,
            deviationPercent: found.impact.deviationPercent,
            ratio: found.impact.ratio,
          }),
          ruleId: found.anomaly.ruleId,
          start: found.anomaly.start,
          live: true,
        }
      : { id: order.anomalyId, label: order.anomalyLabel, title: null, ruleId: null, start: null, live: false },
    checklist: { steps, progress: stepProgress(steps), readOnly: order.status === "Resolved" },
    activity: buildActivity(notes, events, roleLabel),
    timeline: buildStatusTimeline(order, events, roleLabel),
    savings,
    resolution,
  };
}
