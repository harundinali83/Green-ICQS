import { z } from "zod";
import { RootCauseSchema } from "./enums";
import { type Instant, localDate } from "./time";
import { IdSchema, LocalDateSchema, NonEmptyTextSchema } from "./types";

// Input schemas for every form. The server actions (GI-14, GI-16) parse form
// payloads with these before calling a service. Schemas whose rules depend on
// today's date are factories that take `now` (the demo clock), never the
// system clock.

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((s) => (s === undefined || s === "" ? undefined : s));

/** Create a work order from an anomaly. The due date cannot be in the past. */
export function createWorkOrderInputSchema(now: Instant) {
  const todayLocal = localDate(now);
  return z.object({
    anomalyId: IdSchema,
    title: NonEmptyTextSchema.max(200),
    assigneeTeamId: IdSchema,
    dueDate: LocalDateSchema.refine((d) => d >= todayLocal, {
      error: "Due date cannot be in the past",
    }),
    steps: z.array(NonEmptyTextSchema).min(1, { error: "Add at least one step" }),
    notes: optionalText,
  });
}
export type CreateWorkOrderInput = z.infer<ReturnType<typeof createWorkOrderInputSchema>>;

/**
 * Start work (Open → InProgress) or reopen (InProgress → Open). Resolving has
 * its own form, `markResolvedInputSchema`, because it needs more fields.
 * Which transitions are allowed is the state machine's job (GI-09).
 */
export const ChangeStatusInputSchema = z.object({
  workOrderId: z.uuid(),
  to: z.enum(["Open", "InProgress"]),
});
export type ChangeStatusInput = z.infer<typeof ChangeStatusInputSchema>;

/** Tick or untick a checklist step, with an optional note. */
export const ToggleStepInputSchema = z.object({
  workOrderId: z.uuid(),
  stepId: IdSchema,
  done: z.boolean(),
  note: optionalText,
});
export type ToggleStepInput = z.infer<typeof ToggleStepInputSchema>;

/**
 * Add a note to the activity feed. Empty notes are rejected. `author` is an
 * optional team or name; left out or blank, the service uses the role's label.
 */
export const AddNoteInputSchema = z.object({
  workOrderId: z.uuid(),
  author: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((s) => (s === undefined || s === "" ? undefined : s)),
  text: NonEmptyTextSchema.max(2000),
});
export type AddNoteInput = z.infer<typeof AddNoteInputSchema>;

/** Mark a work order resolved. The resolved date cannot be in the future. */
export function markResolvedInputSchema(now: Instant) {
  const todayLocal = localDate(now);
  return z.object({
    workOrderId: z.uuid(),
    summary: NonEmptyTextSchema.max(2000),
    resolvedOn: LocalDateSchema.refine((d) => d <= todayLocal, {
      error: "Resolved date cannot be in the future",
    }),
    rootCause: RootCauseSchema,
    verified: z.boolean(),
  });
}
export type MarkResolvedInput = z.infer<ReturnType<typeof markResolvedInputSchema>>;
