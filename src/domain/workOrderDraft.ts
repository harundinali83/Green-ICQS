import type { RuleId } from "./enums";
import { type Instant, localDate, toMs } from "./time";

// What the create work order dialog (GI-22) starts with, and what it says when
// it is done: the prefilled title, the default due date and the toast. Pure,
// so the page and the tests agree on every string.

const DAY_MS = 24 * 60 * 60 * 1000;

/** The dialog prefills the due date this many days after today. */
export const DEFAULT_DUE_IN_DAYS = 2;

export interface WorkOrderTitleInput {
  ruleId: RuleId;
  meterName: string;
  complexShortName: string;
  location: string;
}

/** The action half of the title, in the seeded work orders' words. */
function actionFor(ruleId: RuleId, meterName: string): string {
  switch (ruleId) {
    case "ahu-overconsumption":
      return `Fix ${meterName} overconsumption`;
    case "off-hours-load":
      return `Restore ${meterName} schedule`;
    case "continuous-baseload-creep":
      return `Investigate ${meterName} baseload creep`;
    case "water-surge":
      return `Trace night-time flow on ${meterName}`;
  }
}

/** "Fix AHU-3 overconsumption — BSI Johor, Zone A", as mockup/create-work-order.html. */
export function workOrderTitle({ ruleId, meterName, complexShortName, location }: WorkOrderTitleInput): string {
  return `${actionFor(ruleId, meterName)} — ${complexShortName}, ${location}`;
}

/**
 * The local date `days` after `now`'s: 2 Dec 2026 → "2026-12-04". Adding whole
 * 24-hour days is exact because Malaysia (UTC+08:00) has no daylight saving.
 */
export function defaultDueDate(now: Instant, days: number = DEFAULT_DUE_IN_DAYS): string {
  return localDate(new Date(toMs(now) + days * DAY_MS));
}

export interface CreatedToastInput {
  workOrderLabel: string;
  anomalyLabel: string;
  teamName: string;
}

/** "WO-031 created" (bold) "from anomaly A-101 and assigned to Mechanical team A". */
export function workOrderCreatedToast({ workOrderLabel, anomalyLabel, teamName }: CreatedToastInput): {
  title: string;
  message: string;
} {
  return {
    title: `${workOrderLabel} created`,
    message: `from anomaly ${anomalyLabel} and assigned to ${teamName}`,
  };
}
