import { z } from "zod";
import {
  BaselineMethodSchema,
  MeterSystemSchema,
  MeterUnitSchema,
  RoleSchema,
  RootCauseSchema,
  RuleIdSchema,
  SeveritySchema,
  UNIT_FOR_UTILITY,
  UtilityTypeSchema,
  WorkOrderStatusSchema,
} from "./enums";
import { ANOMALY_LABEL_PATTERN } from "./displayIds";

// One source of truth for every shape the database, services and screens share.
// Each TypeScript type is inferred from its zod schema, so the two cannot drift.
// See ARCHITECTURE.md section 5.1; the tables that store them are in section 8.3.

// ---------------------------------------------------------------- primitives

/** An ISO 8601 date-time with an explicit offset, e.g. "2026-12-02T23:59:59+08:00". */
export const TimestampSchema = z.iso.datetime({ offset: true });

/** A calendar date, "YYYY-MM-DD", in local time (Asia/Kuala_Lumpur). */
export const LocalDateSchema = z.iso.date();

/** Free text a person typed: trimmed, and never empty. */
export const NonEmptyTextSchema = z.string().trim().min(1, { error: "Required" });

export const IdSchema = z.string().min(1);

/** e.g. "bsi-johor", "ksab", "bkh". */
export const ComplexIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: "Use a lowercase slug" });
export type ComplexId = z.infer<typeof ComplexIdSchema>;

const nonNegative = z.number().nonnegative();
const positive = z.number().positive();

// ------------------------------------------------------------- reference data

/** The single portfolio row: 19 complexes, RM 26.87M a year. */
export const PortfolioSchema = z.object({
  complexCount: z.int().positive(),
  annualSpendRM: positive,
});
export type Portfolio = z.infer<typeof PortfolioSchema>;

/** A complex as stored (one `complexes` row). Public capstone figures only. */
export const ComplexSchema = z.object({
  id: ComplexIdSchema,
  name: NonEmptyTextSchema,
  shortName: NonEmptyTextSchema,
  state: NonEmptyTextSchema,
  floorAreaM2: positive,
  annualUtilitySpendRM: positive,
});
export type Complex = z.infer<typeof ComplexSchema>;

/**
 * A meter. `name` and `location` are generic display labels ("AHU-3",
 * "Zone A"); real floor plans, rooms or equipment positions are never
 * modelled (ARCHITECTURE.md section 12).
 */
export const MeterSchema = z
  .object({
    id: IdSchema,
    complexId: ComplexIdSchema,
    name: NonEmptyTextSchema,
    location: NonEmptyTextSchema,
    utility: UtilityTypeSchema,
    system: MeterSystemSchema,
    unit: MeterUnitSchema,
  })
  .refine((m) => m.unit === UNIT_FOR_UTILITY[m.utility], {
    error: "Electricity meters use kWh and water meters use m3",
    path: ["unit"],
  });
export type Meter = z.infer<typeof MeterSchema>;

/** A complex with its meters, as the services hand it to the screens. */
export const ComplexWithMetersSchema = ComplexSchema.extend({
  meters: z.array(MeterSchema),
});
export type ComplexWithMeters = z.infer<typeof ComplexWithMetersSchema>;

/** Consumption over one interval (hourly in the seed). */
export const ReadingSchema = z.object({
  meterId: IdSchema,
  timestamp: TimestampSchema,
  value: nonNegative,
});
export type Reading = z.infer<typeof ReadingSchema>;

export const TeamSchema = z.object({
  id: IdSchema,
  name: NonEmptyTextSchema,
});
export type Team = z.infer<typeof TeamSchema>;

// --------------------------------------------------------- baseline, anomaly

export const HOURS_PER_WEEK = 168;

/**
 * Expected consumption per hour of the week. `expected[h]` is the value for
 * hour-of-week `h` (0 = Monday 00:00 local time, 167 = Sunday 23:00), or null
 * when the window held no reading for that hour (GI-06).
 *
 * `windowWeeks` is the window asked for; `weeksOfData` is how much of it the
 * readings actually cover. `weeksOfData < windowWeeks` means the baseline was
 * built from less data than asked for.
 */
export const BaselineSchema = z
  .object({
    meterId: IdSchema,
    method: BaselineMethodSchema,
    windowWeeks: z.int().positive(),
    weeksOfData: nonNegative,
    expected: z.array(nonNegative.nullable()).length(HOURS_PER_WEEK),
  })
  .refine((b) => b.weeksOfData <= b.windowWeeks, {
    error: "weeksOfData cannot exceed windowWeeks",
    path: ["weeksOfData"],
  });
export type Baseline = z.infer<typeof BaselineSchema>;

const detectedAnomalyShape = {
  /** Deterministic: built from rule id + meter id + start time (GI-07). */
  id: IdSchema,
  meterId: IdSchema,
  complexId: ComplexIdSchema,
  ruleId: RuleIdSchema,
  severity: SeveritySchema,
  start: TimestampSchema,
  /** null while the anomaly is still ongoing. */
  end: TimestampSchema.nullable(),
  /** Average observed and expected rate, in meter units per hour. */
  observed: nonNegative,
  expected: nonNegative,
  /** observed − expected, in meter units per hour. */
  excess: z.number(),
  likelyCause: NonEmptyTextSchema,
};

const endNotBeforeStart = (a: { start: string; end: string | null }) =>
  a.end === null || Date.parse(a.end) >= Date.parse(a.start);
const endNotBeforeStartError = { error: "end must not be before start", path: ["end"] };

/** An anomaly as a rule returns it, before it has a display label. */
export const DetectedAnomalySchema = z
  .object(detectedAnomalyShape)
  .refine(endNotBeforeStart, endNotBeforeStartError);
export type DetectedAnomaly = z.infer<typeof DetectedAnomalySchema>;

/** An anomaly with its short display label, e.g. "A-101". */
export const AnomalySchema = z
  .object({
    ...detectedAnomalyShape,
    label: z.string().regex(ANOMALY_LABEL_PATTERN),
  })
  .refine(endNotBeforeStart, endNotBeforeStartError);
export type Anomaly = z.infer<typeof AnomalySchema>;

// ---------------------------------------------------------------- work orders

/** One `work_orders` row. Steps, notes and events live in their own tables. */
export const WorkOrderSchema = z
  .object({
    id: z.uuid(),
    /** Display number: 31 is shown as "WO-031". */
    number: z.int().positive(),
    anomalyId: IdSchema,
    anomalyLabel: z.string().regex(ANOMALY_LABEL_PATTERN),
    complexId: ComplexIdSchema,
    meterId: IdSchema,
    title: NonEmptyTextSchema.max(200),
    severity: SeveritySchema,
    status: WorkOrderStatusSchema,
    assigneeTeamId: IdSchema.nullable(),
    dueDate: LocalDateSchema.nullable(),
    raisedByRole: RoleSchema,
    createdAt: TimestampSchema,
    startedAt: TimestampSchema.nullable(),
    resolvedAt: TimestampSchema.nullable(),
    updatedAt: TimestampSchema,
  })
  .refine((wo) => (wo.status === "Resolved") === (wo.resolvedAt !== null), {
    error: "resolvedAt is set exactly when the status is Resolved",
    path: ["resolvedAt"],
  });
export type WorkOrder = z.infer<typeof WorkOrderSchema>;

/** One checklist item on a work order. */
export const WorkOrderStepSchema = z
  .object({
    id: IdSchema,
    workOrderId: z.uuid(),
    /** 0-based order in the checklist. */
    position: z.int().nonnegative(),
    text: NonEmptyTextSchema,
    doneAt: TimestampSchema.nullable(),
    doneByRole: RoleSchema.nullable(),
    note: z.string().trim().nullable(),
  })
  .refine((s) => (s.doneAt === null) === (s.doneByRole === null), {
    error: "doneAt and doneByRole are set together",
    path: ["doneByRole"],
  });
export type WorkOrderStep = z.infer<typeof WorkOrderStepSchema>;

/** A note in a work order's activity feed. */
export const WorkOrderNoteSchema = z.object({
  id: IdSchema,
  workOrderId: z.uuid(),
  author: NonEmptyTextSchema,
  text: NonEmptyTextSchema,
  createdAt: TimestampSchema,
});
export type WorkOrderNote = z.infer<typeof WorkOrderNoteSchema>;

/** A status change in a work order's activity feed. `fromStatus` is null on creation. */
export const WorkOrderEventSchema = z.object({
  id: IdSchema,
  workOrderId: z.uuid(),
  fromStatus: WorkOrderStatusSchema.nullable(),
  toStatus: WorkOrderStatusSchema,
  actorRole: RoleSchema,
  at: TimestampSchema,
});
export type WorkOrderEvent = z.infer<typeof WorkOrderEventSchema>;

// -------------------------------------------------------------------- savings

const savingsShape = {
  workOrderId: z.uuid(),
  avoidedKWh: nonNegative,
  avoidedM3: nonNegative,
  savedRM: nonNegative,
  avoidedKgCO2e: nonNegative,
  /** Shown in the UI so the calculation is transparent. */
  assumptions: z.array(NonEmptyTextSchema),
};

/** Estimated savings for a resolved work order (formula in GI-05). */
export const SavingsEstimateSchema = z.object(savingsShape);
export type SavingsEstimate = z.infer<typeof SavingsEstimateSchema>;

/**
 * One `work_order_resolutions` row: what was done, and the savings stored at
 * resolve time so a later factor correction does not rewrite history.
 */
export const WorkOrderResolutionSchema = z.object({
  ...savingsShape,
  summary: NonEmptyTextSchema,
  resolvedOn: LocalDateSchema,
  rootCause: RootCauseSchema,
  verified: z.boolean(),
});
export type WorkOrderResolution = z.infer<typeof WorkOrderResolutionSchema>;
