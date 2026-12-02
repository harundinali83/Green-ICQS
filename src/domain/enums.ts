import { z } from "zod";

// Closed vocabularies shared by the database, the services and the screens.
// See ARCHITECTURE.md section 5.1 and ticket GI-04.

export const SeveritySchema = z.enum(["low", "medium", "high", "critical"]);
export type Severity = z.infer<typeof SeveritySchema>;

export const WorkOrderStatusSchema = z.enum(["Open", "InProgress", "Resolved"]);
export type WorkOrderStatus = z.infer<typeof WorkOrderStatusSchema>;

export const RoleSchema = z.enum(["FacilityManager", "MaintenanceLead", "Reviewer"]);
export type Role = z.infer<typeof RoleSchema>;

export const RootCauseSchema = z.enum([
  "clogged-filters",
  "faulty-vsd",
  "stuck-damper",
  "wrong-set-point",
  "leak",
  "schedule-override",
  "other",
]);
export type RootCause = z.infer<typeof RootCauseSchema>;

/** Labels for the root-cause picker in the resolve dialog. */
export const ROOT_CAUSE_LABELS = {
  "clogged-filters": "Clogged filters",
  "faulty-vsd": "Faulty or uncontrolled VSD",
  "stuck-damper": "Stuck damper",
  "wrong-set-point": "Wrong set-point",
  leak: "Leak",
  "schedule-override": "Schedule override",
  other: "Other",
} as const satisfies Record<RootCause, string>;

export const UtilityTypeSchema = z.enum(["electricity", "water"]);
export type UtilityType = z.infer<typeof UtilityTypeSchema>;

export const MeterUnitSchema = z.enum(["kWh", "m3"]);
export type MeterUnit = z.infer<typeof MeterUnitSchema>;

/** The unit each utility is metered in. */
export const UNIT_FOR_UTILITY = {
  electricity: "kWh",
  water: "m3",
} as const satisfies Record<UtilityType, MeterUnit>;

export const MeterSystemSchema = z.enum([
  "whole-building",
  "AHU",
  "chiller",
  "lighting",
  "cold-chain",
  "water-main",
]);
export type MeterSystem = z.infer<typeof MeterSystemSchema>;

export const RuleIdSchema = z.enum([
  "ahu-overconsumption",
  "off-hours-load",
  "continuous-baseload-creep",
  "water-surge",
]);
export type RuleId = z.infer<typeof RuleIdSchema>;

export const BaselineMethodSchema = z.literal("hour-of-week-median");
export type BaselineMethod = z.infer<typeof BaselineMethodSchema>;
