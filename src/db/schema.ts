import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  MeterSystemSchema,
  MeterUnitSchema,
  RoleSchema,
  RootCauseSchema,
  SeveritySchema,
  UtilityTypeSchema,
  WorkOrderStatusSchema,
} from "../domain/enums"; // relative, so drizzle-kit resolves it without tsconfig paths

// The ten tables of the copilot (ARCHITECTURE.md section 8.3, ticket GI-03),
// plus `seed_state`, which records the seed last loaded (GI-31).
// Property names match the zod types in src/domain/types.ts; the column names
// are snake_case. `npm run db:generate` turns changes here into a SQL
// migration in drizzle/, and `npm run db:migrate` applies it.
//
// Timestamps are `timestamptz` and read back as Date; calendar dates are `date`
// and read back as "YYYY-MM-DD" strings. The repositories (GI-12) convert rows
// to the domain types and validate them with zod.

// ---------------------------------------------------------------------- enums
// Built from the zod enums, so a new value is added in one place.

export const severityEnum = pgEnum("severity", SeveritySchema.enum);
export const workOrderStatusEnum = pgEnum("work_order_status", WorkOrderStatusSchema.enum);
export const roleEnum = pgEnum("role", RoleSchema.enum);
export const rootCauseEnum = pgEnum("root_cause", RootCauseSchema.enum);
export const utilityEnum = pgEnum("utility", UtilityTypeSchema.enum);
export const meterUnitEnum = pgEnum("meter_unit", MeterUnitSchema.enum);
export const meterSystemEnum = pgEnum("meter_system", MeterSystemSchema.enum);

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/** Money in ringgit: two decimals. */
const rm = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });

/** Metered quantities (kWh, m³, kgCO₂e): three decimals. */
const quantity = (name: string) => numeric(name, { precision: 14, scale: 3, mode: "number" });

// ------------------------------------------------------------- reference data

/** The single portfolio row: 19 complexes, RM 26.87M a year. */
export const portfolio = pgTable(
  "portfolio",
  {
    // Fixed at 1 so the table can only ever hold one row.
    id: integer("id").primaryKey().default(1),
    complexCount: integer("complex_count").notNull(),
    annualSpendRM: rm("annual_spend_rm").notNull(),
  },
  (t) => [
    check("portfolio_single_row", sql`${t.id} = 1`),
    check("portfolio_complex_count_positive", sql`${t.complexCount} > 0`),
    check("portfolio_annual_spend_positive", sql`${t.annualSpendRM} > 0`),
  ],
);

export const complexes = pgTable(
  "complexes",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    state: text("state").notNull(),
    floorAreaM2: numeric("floor_area_m2", { precision: 12, scale: 2, mode: "number" }).notNull(),
    annualUtilitySpendRM: rm("annual_utility_spend_rm").notNull(),
  },
  (t) => [
    check("complexes_floor_area_positive", sql`${t.floorAreaM2} > 0`),
    check("complexes_annual_spend_positive", sql`${t.annualUtilitySpendRM} > 0`),
  ],
);

/** Generic labels only ("AHU-3", "Zone A"); never real layouts. */
export const meters = pgTable(
  "meters",
  {
    id: text("id").primaryKey(),
    complexId: text("complex_id")
      .notNull()
      .references(() => complexes.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    location: text("location").notNull(),
    utility: utilityEnum("utility").notNull(),
    system: meterSystemEnum("system").notNull(),
    unit: meterUnitEnum("unit").notNull(),
  },
  (t) => [
    index("meters_complex_id_idx").on(t.complexId),
    // Same rule as MeterSchema: electricity in kWh, water in m3.
    check(
      "meters_unit_matches_utility",
      sql`(${t.utility} = 'electricity' and ${t.unit} = 'kWh') or (${t.utility} = 'water' and ${t.unit} = 'm3')`,
    ),
  ],
);

/**
 * Hourly consumption. The primary key (meter_id, ts) is also the index the
 * time-range queries use, so no separate index is needed.
 */
export const readings = pgTable(
  "readings",
  {
    meterId: text("meter_id")
      .notNull()
      .references(() => meters.id, { onDelete: "restrict" }),
    timestamp: timestamptz("ts").notNull(),
    value: numeric("value", { precision: 14, scale: 4, mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ name: "readings_pkey", columns: [t.meterId, t.timestamp] }),
    check("readings_value_non_negative", sql`${t.value} >= 0`),
  ],
);

export const teams = pgTable("teams", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
});

// ----------------------------------------------------------------- work orders

export const workOrders = pgTable(
  "work_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Display number, 31 → "WO-031". "By default" so the seed loader (GI-11)
    // can insert the seeded numbers and then move the sequence past them.
    number: integer("number").notNull().unique().generatedByDefaultAsIdentity(),
    // Deterministic anomaly id (rule id + meter id + start time). Anomalies
    // are computed, not stored, so this is not a foreign key.
    anomalyId: text("anomaly_id").notNull(),
    anomalyLabel: text("anomaly_label").notNull(),
    complexId: text("complex_id")
      .notNull()
      .references(() => complexes.id, { onDelete: "restrict" }),
    meterId: text("meter_id")
      .notNull()
      .references(() => meters.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    severity: severityEnum("severity").notNull(),
    status: workOrderStatusEnum("status").notNull().default("Open"),
    assigneeTeamId: text("assignee_team_id").references(() => teams.id, {
      onDelete: "restrict",
    }),
    dueDate: date("due_date"),
    raisedByRole: roleEnum("raised_by_role").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    startedAt: timestamptz("started_at"),
    resolvedAt: timestamptz("resolved_at"),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // One active (Open or InProgress) order per anomaly. A resolved order
    // does not block a new one if the anomaly comes back.
    uniqueIndex("work_orders_one_active_per_anomaly")
      .on(t.anomalyId)
      .where(sql`${t.status} <> 'Resolved'`),
    index("work_orders_status_idx").on(t.status),
    index("work_orders_complex_id_idx").on(t.complexId),
    // Same rule as WorkOrderSchema.
    check(
      "work_orders_resolved_at_iff_resolved",
      sql`(${t.status} = 'Resolved') = (${t.resolvedAt} is not null)`,
    ),
    check("work_orders_number_positive", sql`${t.number} > 0`),
  ],
);

/** What was done, and the savings stored at resolve time. */
export const workOrderResolutions = pgTable(
  "work_order_resolutions",
  {
    workOrderId: uuid("work_order_id")
      .primaryKey()
      .references(() => workOrders.id, { onDelete: "cascade" }),
    summary: text("summary").notNull(),
    resolvedOn: date("resolved_on").notNull(),
    rootCause: rootCauseEnum("root_cause").notNull(),
    verified: boolean("verified").notNull().default(false),
    avoidedKWh: quantity("avoided_kwh").notNull(),
    avoidedM3: quantity("avoided_m3").notNull(),
    savedRM: rm("saved_rm").notNull(),
    avoidedKgCO2e: quantity("avoided_kgco2e").notNull(),
    assumptions: jsonb("assumptions").$type<string[]>().notNull().default([]),
  },
  (t) => [
    check(
      "work_order_resolutions_savings_non_negative",
      sql`${t.avoidedKWh} >= 0 and ${t.avoidedM3} >= 0 and ${t.savedRM} >= 0 and ${t.avoidedKgCO2e} >= 0`,
    ),
  ],
);

/** The checklist. */
export const workOrderSteps = pgTable(
  "work_order_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workOrderId: uuid("work_order_id")
      .notNull()
      .references(() => workOrders.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    doneAt: timestamptz("done_at"),
    doneByRole: roleEnum("done_by_role"),
    note: text("note"),
  },
  (t) => [
    unique("work_order_steps_position_unique").on(t.workOrderId, t.position),
    check("work_order_steps_position_non_negative", sql`${t.position} >= 0`),
    // Same rule as WorkOrderStepSchema.
    check(
      "work_order_steps_done_together",
      sql`(${t.doneAt} is null) = (${t.doneByRole} is null)`,
    ),
  ],
);

/** Notes in the activity feed. */
export const workOrderNotes = pgTable(
  "work_order_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workOrderId: uuid("work_order_id")
      .notNull()
      .references(() => workOrders.id, { onDelete: "cascade" }),
    author: text("author").notNull(),
    text: text("text").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (t) => [index("work_order_notes_work_order_id_idx").on(t.workOrderId)],
);

/** Status changes in the activity feed. `from_status` is null on creation. */
export const workOrderEvents = pgTable(
  "work_order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workOrderId: uuid("work_order_id")
      .notNull()
      .references(() => workOrders.id, { onDelete: "cascade" }),
    fromStatus: workOrderStatusEnum("from_status"),
    toStatus: workOrderStatusEnum("to_status").notNull(),
    actorRole: roleEnum("actor_role").notNull(),
    at: timestamptz("at").notNull().defaultNow(),
  },
  (t) => [index("work_order_events_work_order_id_idx").on(t.workOrderId)],
);

// ------------------------------------------------------------- seed bookkeeping

/**
 * The fingerprint of the seed files last loaded into this branch (GI-31). One
 * row, written by `loadSeed()` in the same transaction as the load, so
 * `db:seed -- --if-changed` can tell whether data/ has changed since.
 */
export const seedState = pgTable(
  "seed_state",
  {
    // Fixed at 1 so the table can only ever hold one row.
    id: integer("id").primaryKey().default(1),
    fingerprint: text("fingerprint").notNull(),
    loadedAt: timestamptz("loaded_at").notNull().defaultNow(),
  },
  (t) => [check("seed_state_single_row", sql`${t.id} = 1`)],
);
