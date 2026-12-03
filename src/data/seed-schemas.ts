import { z } from "zod";
import { ANOMALY_LABEL_PATTERN } from "../domain/displayIds";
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
} from "../domain/types";

// The zod schema of every seed file in data/ (ARCHITECTURE.md section 8.1).
// The generator (scripts/generate-seed.ts) validates what it writes with these,
// and the loader (src/db/seed.ts, GI-11) validates what it reads.
// Relative imports, so tsx runs the scripts without tsconfig paths.

/** One entry of data/work-orders.json, with its parts tied to the order. */
export const SeedWorkOrderSchema = z
  .object({
    workOrder: WorkOrderSchema,
    steps: z.array(WorkOrderStepSchema),
    notes: z.array(WorkOrderNoteSchema),
    events: z.array(WorkOrderEventSchema).min(1),
    resolution: WorkOrderResolutionSchema.nullable(),
  })
  .refine(
    (e) =>
      [...e.steps, ...e.notes, ...e.events, ...(e.resolution ? [e.resolution] : [])].every(
        (part) => part.workOrderId === e.workOrder.id,
      ),
    { error: "Every step, note, event and resolution belongs to its work order" },
  )
  .refine((e) => (e.resolution !== null) === (e.workOrder.status === "Resolved"), {
    error: "A work order has a resolution exactly when it is Resolved",
    path: ["resolution"],
  });
export type SeedWorkOrder = z.infer<typeof SeedWorkOrderSchema>;

export const AnomalyLabelSchema = z.object({
  anomalyId: z.string().min(1),
  label: z.string().regex(ANOMALY_LABEL_PATTERN),
});
export type AnomalyLabelEntry = z.infer<typeof AnomalyLabelSchema>;

/** Every seed file (path under data/) and the schema it must pass (GI-04). */
export const SEED_FILE_SCHEMAS = {
  "portfolio.json": PortfolioSchema,
  "complexes.json": z.array(ComplexSchema),
  "meters.json": z.array(MeterSchema),
  "teams.json": z.array(TeamSchema),
  "work-orders.json": z.array(SeedWorkOrderSchema),
  "anomaly-labels.json": z.array(AnomalyLabelSchema),
  "readings/bsi-johor.json": z.array(ReadingSchema),
  "readings/ksab.json": z.array(ReadingSchema),
  "readings/bkh.json": z.array(ReadingSchema),
} as const;
export type SeedFile = keyof typeof SEED_FILE_SCHEMAS;
export const SEED_FILES = Object.keys(SEED_FILE_SCHEMAS) as SeedFile[];

/** The parsed contents of one seed file. */
export type SeedFileData<F extends SeedFile> = z.infer<(typeof SEED_FILE_SCHEMAS)[F]>;
