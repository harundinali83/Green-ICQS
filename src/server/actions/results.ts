import { z } from "zod";
import type { Forbidden } from "../auth";
import { WorkOrderServiceError, type WorkOrderErrorCode } from "../workOrders";

// The result every work-order server action returns (GI-14), shared by the
// forms that call them (GI-16, GI-22, GI-24, GI-25). Failures carry a code,
// a message to show, and, for form fields, the messages per field.

export type FieldErrors = Record<string, string[]>;

export interface ActionFailure {
  ok: false;
  error: WorkOrderErrorCode;
  message: string;
  fieldErrors?: FieldErrors;
}

export type ActionResult<T> = { ok: true; data: T } | ActionFailure | Forbidden;

/**
 * A failed zod parse → `invalid-input` with the messages per field. Where a
 * field was left empty, `required` gives the message the form shows instead
 * of zod's generic one.
 */
export function invalidInput(
  error: z.ZodError,
  raw: unknown,
  required: Readonly<Record<string, string>> = {},
): ActionFailure {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? String(issue.path[0]) : "form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  const values = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  for (const [field, message] of Object.entries(required)) {
    if (fieldErrors[field] && isEmpty(values[field])) fieldErrors[field] = [message];
  }
  return { ok: false, error: "invalid-input", message: "Check the highlighted fields.", fieldErrors };
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

/** A `WorkOrderServiceError` → its failure result; anything else is rethrown. */
export function serviceFailure(error: unknown): ActionFailure {
  if (error instanceof WorkOrderServiceError) {
    return {
      ok: false,
      error: error.code,
      message: error.message,
      ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
    };
  }
  throw error;
}
