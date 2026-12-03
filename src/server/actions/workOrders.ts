"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatWorkOrderLabel } from "@/domain/displayIds";
import type { WorkOrderStatus } from "@/domain/enums";
import {
  AddNoteInputSchema,
  createWorkOrderInputSchema,
  markResolvedInputSchema,
  ToggleStepInputSchema,
} from "@/domain/inputs";
import type { WorkOrderNote, WorkOrderResolution, WorkOrderStep } from "@/domain/types";
import type { StepProgress } from "@/domain/workOrderActivity";
import type { RecoveryCheck } from "@/domain/workOrder";
import { authorize } from "../auth";
import { now } from "../clock";
import * as service from "../workOrders";
import { invalidInput, serviceFailure, type ActionResult } from "./results";

// The work-order server actions (tickets GI-14 and GI-16). Each one, in this order:
//   1. authorize(<its name>), returning Forbidden unchanged (the Reviewer
//      cannot change anything; roles are for demonstration, not security);
//   2. validates its input with zod, returning field errors the form shows;
//   3. calls the service with the authorized role, which goes on the event;
//   4. revalidates every page, since work orders show on all of them.

/** The work-orders, anomaly, complex, overview and report pages all show work orders. */
function revalidateWorkOrderPages(): void {
  revalidatePath("/", "layout");
}

const WorkOrderIdSchema = z.object({ workOrderId: z.uuid({ error: "Unknown work order" }) });

export interface CreatedWorkOrderData {
  id: string;
  number: number;
  /** "WO-031" */
  label: string;
}

/**
 * Creates a work order from an anomaly (by id or label). `steps` may be left
 * out, and the anomaly's playbook is used.
 */
export async function createWorkOrder(input: unknown): Promise<ActionResult<CreatedWorkOrderData>> {
  const auth = await authorize("createWorkOrder");
  if (!auth.ok) return auth;
  const base = createWorkOrderInputSchema(now());
  const parsed = base.extend({ steps: base.shape.steps.optional() }).safeParse(input);
  if (!parsed.success) {
    return invalidInput(parsed.error, input, {
      title: "Enter a title",
      assigneeTeamId: "Choose a team",
      dueDate: "Enter a due date",
    });
  }
  const { anomalyId, ...fields } = parsed.data;
  try {
    const created = await service.createWorkOrder(anomalyId, fields, auth.role);
    revalidateWorkOrderPages();
    const { id, number } = created.order;
    return { ok: true, data: { id, number, label: formatWorkOrderLabel(number) } };
  } catch (error) {
    return serviceFailure(error);
  }
}

export interface StatusChangeData {
  id: string;
  status: WorkOrderStatus;
}

/** Open → In progress. */
export async function startWork(input: unknown): Promise<ActionResult<StatusChangeData>> {
  const auth = await authorize("startWork");
  if (!auth.ok) return auth;
  const parsed = WorkOrderIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, input);
  try {
    const { order } = await service.startWork(parsed.data.workOrderId, auth.role);
    revalidateWorkOrderPages();
    return { ok: true, data: { id: order.id, status: order.status } };
  } catch (error) {
    return serviceFailure(error);
  }
}

/** In progress → Open ("Move back to Open"). */
export async function reopenWorkOrder(input: unknown): Promise<ActionResult<StatusChangeData>> {
  const auth = await authorize("reopenWorkOrder");
  if (!auth.ok) return auth;
  const parsed = WorkOrderIdSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, input);
  try {
    const { order } = await service.reopenWorkOrder(parsed.data.workOrderId, auth.role);
    revalidateWorkOrderPages();
    return { ok: true, data: { id: order.id, status: order.status } };
  } catch (error) {
    return serviceFailure(error);
  }
}

export interface ResolvedWorkOrderData {
  id: string;
  status: WorkOrderStatus;
  resolution: WorkOrderResolution;
  recovery: RecoveryCheck | null;
}

/** In progress → Resolved, storing the savings. An unticked "verified" is sent as false. */
export async function resolveWorkOrder(input: unknown): Promise<ActionResult<ResolvedWorkOrderData>> {
  const auth = await authorize("resolveWorkOrder");
  if (!auth.ok) return auth;
  const raw = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const parsed = markResolvedInputSchema(now()).safeParse({ ...raw, verified: raw.verified === true });
  if (!parsed.success) {
    return invalidInput(parsed.error, raw, {
      summary: "Add a summary of what was done",
      rootCause: "Choose a root cause",
      resolvedOn: "Enter the resolved date",
    });
  }
  const { workOrderId, ...fields } = parsed.data;
  try {
    const resolved = await service.resolveWorkOrder(workOrderId, fields, auth.role);
    revalidateWorkOrderPages();
    return {
      ok: true,
      data: { id: resolved.order.id, status: resolved.order.status, resolution: resolved.resolution, recovery: resolved.recovery },
    };
  } catch (error) {
    return serviceFailure(error);
  }
}

export interface ToggledStepData {
  step: WorkOrderStep;
  progress: StepProgress;
}

/** Ticks or unticks a checklist step (GI-16). Rejected on a resolved order. */
export async function toggleStep(input: unknown): Promise<ActionResult<ToggledStepData>> {
  const auth = await authorize("toggleStep");
  if (!auth.ok) return auth;
  const parsed = ToggleStepInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, input);
  const { workOrderId, stepId, done, note } = parsed.data;
  try {
    const toggled = await service.toggleStep(workOrderId, stepId, { done, note }, auth.role);
    revalidateWorkOrderPages();
    return { ok: true, data: toggled };
  } catch (error) {
    return serviceFailure(error);
  }
}

/** Adds a note to the activity feed (GI-16). Empty notes and resolved orders are rejected. */
export async function addNote(input: unknown): Promise<ActionResult<WorkOrderNote>> {
  const auth = await authorize("addNote");
  if (!auth.ok) return auth;
  const parsed = AddNoteInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error, input, { text: "Write a note before adding it" });
  const { workOrderId, ...fields } = parsed.data;
  try {
    const note = await service.addNote(workOrderId, fields, auth.role);
    revalidateWorkOrderPages();
    return { ok: true, data: note };
  } catch (error) {
    return serviceFailure(error);
  }
}
