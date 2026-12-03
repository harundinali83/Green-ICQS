import type { Role, WorkOrderStatus } from "./enums";
import { toMs } from "./time";
import type { WorkOrder, WorkOrderEvent, WorkOrderNote, WorkOrderStep } from "./types";

// The checklist progress, the "Notes & activity" feed and the status timeline
// on the work-order detail screen (ticket GI-16). Pure functions: the service
// (src/server/workOrders.ts) reads the rows and passes them in.

/** How the screens name each status. */
export const WORK_ORDER_STATUS_LABELS = {
  Open: "Open",
  InProgress: "In progress",
  Resolved: "Resolved",
} as const satisfies Record<WorkOrderStatus, string>;

// ------------------------------------------------------------------- actions

/** The header buttons of the work-order screen (GI-24). */
export type WorkOrderScreenAction = "start" | "reopen" | "resolve";

/**
 * The status changes an order offers, as the state machine allows them: an
 * Open order can be started; an In progress order moved back to Open or
 * resolved; a resolved order nothing. Who may use them is decided by the role.
 */
export function statusActions(status: WorkOrderStatus): WorkOrderScreenAction[] {
  switch (status) {
    case "Open":
      return ["start"];
    case "InProgress":
      return ["reopen", "resolve"];
    case "Resolved":
      return [];
  }
}

// ------------------------------------------------------------------ progress

export interface StepProgress {
  done: number;
  total: number;
  /** "3 of 5 done" */
  label: string;
}

export function stepProgress(steps: readonly Pick<WorkOrderStep, "doneAt">[]): StepProgress {
  const done = steps.filter((s) => s.doneAt !== null).length;
  return { done, total: steps.length, label: `${done} of ${steps.length} done` };
}

// ------------------------------------------------------------------ activity

export type ActivityItem =
  | {
      kind: "note";
      id: string;
      /** The team or person who wrote it, as saved. */
      author: string;
      text: string;
      at: string;
    }
  | {
      kind: "status";
      id: string;
      /** The role's label, e.g. "Maintenance Lead". */
      author: string;
      actorRole: Role;
      fromStatus: WorkOrderStatus | null;
      toStatus: WorkOrderStatus;
      /** "Created as Open." or "Status changed Open → In progress." */
      text: string;
      at: string;
    };

function statusText(event: Pick<WorkOrderEvent, "fromStatus" | "toStatus">): string {
  const to = WORK_ORDER_STATUS_LABELS[event.toStatus];
  if (event.fromStatus === null) return `Created as ${to}.`;
  return `Status changed ${WORK_ORDER_STATUS_LABELS[event.fromStatus]} → ${to}.`;
}

/**
 * Notes and status changes merged, newest first. Times are compared as
 * instants, not strings, so different UTC offsets sort correctly. At the same
 * instant a note sorts above a status change (a work order's first note is
 * saved with its creation time, after the creation event), and rows of one
 * kind keep the order the store gave them.
 */
export function buildActivity(
  notes: readonly WorkOrderNote[],
  events: readonly WorkOrderEvent[],
  roleLabel: (role: Role) => string,
): ActivityItem[] {
  const chronological: { rank: number; index: number; item: ActivityItem }[] = [
    ...events.map((e, index) => ({
      rank: 0,
      index,
      item: {
        kind: "status",
        id: e.id,
        author: roleLabel(e.actorRole),
        actorRole: e.actorRole,
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        text: statusText(e),
        at: e.at,
      } as const,
    })),
    ...notes.map((n, index) => ({
      rank: 1,
      index,
      item: { kind: "note", id: n.id, author: n.author, text: n.text, at: n.createdAt } as const,
    })),
  ];
  chronological.sort((a, b) => toMs(a.item.at) - toMs(b.item.at) || a.rank - b.rank || a.index - b.index);
  return chronological.reverse().map((x) => x.item);
}

// ------------------------------------------------------------------ timeline

export interface TimelineStage {
  at: string;
  byRole: Role;
  /** "Facility Manager" */
  byLabel: string;
}

export interface StatusTimeline {
  status: WorkOrderStatus;
  /** When the order was raised, and by whom. */
  created: TimelineStage;
  /** The first start (as `startedAt`); null until the order is first started. */
  started: TimelineStage | null;
  /** Null until the order is resolved. */
  resolved: TimelineStage | null;
}

/**
 * The status timeline from the order and its events (oldest first). Who did
 * each stage comes from the event; when an event is missing, the creation
 * falls back to `raisedByRole` and the others to null.
 */
export function buildStatusTimeline(
  order: Pick<WorkOrder, "status" | "createdAt" | "startedAt" | "resolvedAt" | "raisedByRole">,
  events: readonly WorkOrderEvent[],
  roleLabel: (role: Role) => string,
): StatusTimeline {
  const stage = (at: string, byRole: Role): TimelineStage => ({ at, byRole, byLabel: roleLabel(byRole) });
  const firstStart = events.find((e) => e.toStatus === "InProgress");
  const resolve = events.findLast((e) => e.toStatus === "Resolved");
  const create = events.find((e) => e.fromStatus === null);
  return {
    status: order.status,
    created: stage(order.createdAt, create?.actorRole ?? order.raisedByRole),
    started: order.startedAt !== null && firstStart ? stage(order.startedAt, firstStart.actorRole) : null,
    resolved: order.resolvedAt !== null && resolve ? stage(order.resolvedAt, resolve.actorRole) : null,
  };
}
