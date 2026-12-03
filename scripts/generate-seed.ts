// Deterministic seed generator (GI-10, ARCHITECTURE.md section 8.1).
//
//   npm run seed:generate
//
// Writes the synthetic demo data in `data/`: 3 pilot complexes, their meters,
// 8 weeks of hourly readings up to 2 Dec 2026, the teams, the 5 seeded work
// orders and the labels of the 5 injected anomalies (A-101 to A-105). Every
// random number comes from a seeded generator, so running it twice writes
// identical files. All data is synthetic; see data/README.md.
//
// The readings are a 24/7 load profile per meter (a cooling-driven daily curve,
// a weekday/weekend difference where it applies, and noise), with the five
// demo anomalies injected on top. The magnitudes are tuned so the rules and
// the screens give the numbers on the mockups (tests/data/seed.test.ts).
//
// The rules see these anomalies against a baseline whose 4-week window ends
// `RULES_BASELINE_LAG_DAYS` before DEMO_NOW (see `RULES_BASELINE_NOW`). With a
// window ending at DEMO_NOW, the 9- and 12-day baseload creeps (A-104, A-105)
// would make up half the samples for some hours of the week, the median would
// absorb them, and they would no longer be detected from their start dates.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import type { Role, RootCause, RuleId, Severity, WorkOrderStatus } from "../src/domain/enums";
import {
  ahuOverconsumption,
  anomalyId,
  baseloadCreep,
  offHoursLoad,
  waterSurge,
  type Rule,
} from "../src/domain/rules";
import { estimateSavings } from "../src/domain/savings";
import { hourOfWeek, localHour, toLocalIso, toMs } from "../src/domain/time";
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
  type Complex,
  type Meter,
  type Portfolio,
  type Reading,
  type Team,
  type WorkOrder,
  type WorkOrderEvent,
  type WorkOrderNote,
  type WorkOrderResolution,
  type WorkOrderStep,
} from "../src/domain/types";
import { ANOMALY_LABEL_PATTERN } from "../src/domain/displayIds";

// ------------------------------------------------------------------ the clock

/** The demo clock the seed is built for (DEMO_NOW's default). */
export const SEED_NOW = "2026-12-02T23:59:59+08:00";
/** First hourly reading: 8 weeks before the last one. */
export const FIRST_READING = "2026-10-08T00:00:00+08:00";
/** Last hourly reading. */
export const LAST_READING = "2026-12-02T23:00:00+08:00";

/** How far before DEMO_NOW the rules' baseline window ends. */
export const RULES_BASELINE_LAG_DAYS = 14;
/** End of the 4-week baseline window the rules compare against: 18 Nov 2026, 23:59:59. */
export const RULES_BASELINE_NOW = toLocalIso(
  new Date(toMs(SEED_NOW) - RULES_BASELINE_LAG_DAYS * 24 * 3600 * 1000),
);

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;
const RANDOM_SEED = 20261202;

// ------------------------------------------------------------- reference data

const portfolio: Portfolio = { complexCount: 19, annualSpendRM: 26_870_000 };

// Names, states and annual spend are the public capstone figures; floor areas are illustrative.
const complexes: Complex[] = [
  {
    id: "bsi-johor",
    name: "Bangunan Sultan Iskandar",
    shortName: "BSI Johor",
    state: "Johor",
    floorAreaM2: 120_000,
    annualUtilitySpendRM: 15_200_000,
  },
  {
    id: "ksab",
    name: "Kompleks Sultan Abu Bakar",
    shortName: "KSAB",
    state: "Johor",
    floorAreaM2: 45_000,
    annualUtilitySpendRM: 5_020_000,
  },
  {
    id: "bkh",
    name: "Bukit Kayu Hitam",
    shortName: "BKH",
    state: "Kedah",
    floorAreaM2: 30_000,
    annualUtilitySpendRM: 1_980_000,
  },
];

const teams: Team[] = [
  { id: "mechanical-team-a", name: "Mechanical team A" },
  { id: "mechanical-team-b", name: "Mechanical team B" },
  { id: "bms-contractor", name: "BMS contractor" },
  { id: "plumbing-contractor", name: "Plumbing contractor" },
];

// ------------------------------------------------------------------- profiles

/** Time facts about one hourly reading. */
interface Slot {
  ms: number;
  /** Local hour of the day, 0–23. */
  hour: number;
  /** True on Saturday and Sunday. */
  weekend: boolean;
}

/** The cooling curve: 0 at night, rising from 07:00 to a peak at 14:00 and back to 0 at 21:00. */
function cooling(hour: number): number {
  return hour >= 7 && hour <= 21 ? Math.sin((Math.PI * (hour - 7)) / 14) : 0;
}

const isNight = (hour: number) => hour >= 22 || hour < 6;

/** One meter: its record, its normal load and the anomaly injected on it, if any. */
interface MeterSpec {
  meter: Meter;
  /** Normal consumption in the hour, before noise. */
  normal: (slot: Slot) => number;
  /** Noise: each reading is multiplied by 1 ± up to this. */
  noise: number;
  /** Multiplier for the injected anomaly (or a small recent shift); 1 when nothing is injected. */
  inject?: (slot: Slot) => number;
}

const meter = (
  complexId: string,
  id: string,
  name: string,
  location: string,
  system: Meter["system"],
): Meter =>
  system === "water-main"
    ? { id, complexId, name, location, utility: "water", system, unit: "m3" }
    : { id, complexId, name, location, utility: "electricity", system, unit: "kWh" };

const at = (iso: string) => toMs(iso);

/** Linear ramp of a creep from `from` on its first day to `to` on DEMO_NOW's day, 0 before it starts. */
function creep(startIso: string, from: number, to: number): (slot: Slot) => number {
  const start = at(startIso);
  const days = Math.round((at(LAST_READING) - start) / DAY_MS);
  return ({ ms }) => {
    if (ms < start) return 1;
    const day = Math.floor((ms - start) / DAY_MS);
    return 1 + from + ((to - from) * day) / days;
  };
}

/** A level shift over the last 7 days (26 Nov – 2 Dec), well below any rule's threshold. */
function recentShift(factor: number): (slot: Slot) => number {
  const from = at("2026-11-26T00:00:00+08:00");
  return ({ ms }) => (ms >= from ? factor : 1);
}

// Scales tuned so the overview, complex and anomaly screens show the mockups'
// figures (see tests/data/seed.test.ts for the targets).
const TUNING = {
  bsiOtherLoads: 133,
  bsiAhu3: 216.11,
  bsiChiller: 160,
  bsiLightingNight: 178.3,
  bsiLightingDay: 230,
  bsiWaterNight: 3,
  bsiWaterDay: 6,
  bsiWaterShift: 1.01,
  ksabOtherLoads: 292,
  ksabChillerMin: 80,
  ksabWaterNight: 4.5,
  ksabWaterDay: 8.77,
  bkhOtherLoads: 126.2,
  bkhAhu1: 60,
  bkhColdChainMin: 40,
  bkhWaterNight: 1.2,
  bkhWaterDay: 3,
  bkhWaterShift: 0.997,
};

/** Water use: a night level, and a daytime level with a midday peak. */
const water = (night: number, day: number) => (s: Slot) =>
  isNight(s.hour) ? night : day * (0.8 + 0.4 * cooling(s.hour));

/** General building load: cooling-driven, a little lower at weekends. */
const otherLoads = (level: number) => (s: Slot) =>
  level * (0.8 + 0.3 * cooling(s.hour)) * (s.weekend ? 0.9 : 1);

const SPECS: MeterSpec[] = [
  // BSI Johor
  {
    meter: meter("bsi-johor", "bsi-other-loads", "Other building loads", "All zones", "whole-building"),
    normal: otherLoads(TUNING.bsiOtherLoads),
    noise: 0.02,
  },
  {
    meter: meter("bsi-johor", "bsi-ahu-3", "AHU-3", "Zone A", "AHU"),
    normal: (s) => TUNING.bsiAhu3 * (0.8 + 0.35 * cooling(s.hour)),
    noise: 0.02,
    // A-101: AHU-3 drawing 38% above baseline from 27 Nov, 14:00.
    inject: ({ ms }) => (ms >= at("2026-11-27T14:00:00+08:00") ? 1.381 : 1),
  },
  {
    meter: meter("bsi-johor", "bsi-chiller-plant", "Chiller plant", "Zone B", "chiller"),
    normal: (s) => TUNING.bsiChiller * (0.7 + 0.5 * cooling(s.hour)),
    noise: 0.02,
  },
  {
    meter: meter("bsi-johor", "bsi-lighting-lp2", "Lighting LP-2", "Zone C", "lighting"),
    normal: (s) => (isNight(s.hour) ? TUNING.bsiLightingNight : TUNING.bsiLightingDay),
    noise: 0.004,
    // A-102: lighting on outside its schedule from 30 Nov, 22:00 (off-hours only).
    inject: ({ ms, hour }) => (ms >= at("2026-11-30T22:00:00+08:00") && isNight(hour) ? 1.222 : 1),
  },
  {
    meter: meter("bsi-johor", "bsi-water-main", "Water main", "All zones", "water-main"),
    normal: water(TUNING.bsiWaterNight, TUNING.bsiWaterDay),
    noise: 0.03,
    inject: recentShift(TUNING.bsiWaterShift),
  },

  // KSAB
  {
    meter: meter("ksab", "ksab-other-loads", "Other building loads", "All zones", "whole-building"),
    normal: otherLoads(TUNING.ksabOtherLoads),
    noise: 0.02,
  },
  {
    meter: meter("ksab", "ksab-chiller-1", "Chiller-1", "Zone A", "chiller"),
    normal: (s) => TUNING.ksabChillerMin * (1 + 0.75 * cooling(s.hour)),
    noise: 0.008,
    // A-104: Chiller-1 baseload creeping up from 24 Nov, about +14% over the run.
    inject: creep("2026-11-24T00:00:00+08:00", 0.105, 0.185),
  },
  {
    meter: meter("ksab", "ksab-water-main", "Water main", "All zones", "water-main"),
    normal: water(TUNING.ksabWaterNight, TUNING.ksabWaterDay),
    noise: 0.03,
    // A-103: night-time flow 3.8× expected from 29 Nov, 01:00.
    inject: ({ ms, hour }) => (ms >= at("2026-11-29T01:00:00+08:00") && isNight(hour) ? 3.8 : 1),
  },

  // BKH
  {
    meter: meter("bkh", "bkh-other-loads", "Other building loads", "All zones", "whole-building"),
    normal: otherLoads(TUNING.bkhOtherLoads),
    noise: 0.02,
  },
  {
    meter: meter("bkh", "bkh-ahu-1", "AHU-1", "Zone A", "AHU"),
    normal: (s) => TUNING.bkhAhu1 * (0.8 + 0.35 * cooling(s.hour)),
    noise: 0.02,
  },
  {
    meter: meter("bkh", "bkh-cold-chain", "Cold-chain store", "Zone B", "cold-chain"),
    normal: (s) => TUNING.bkhColdChainMin * (1 + 0.15 * cooling(s.hour)),
    noise: 0.004,
    // A-105: cold-chain store baseload creeping up from 21 Nov, about +8% over the run.
    inject: creep("2026-11-21T00:00:00+08:00", 0.065, 0.095),
  },
  {
    meter: meter("bkh", "bkh-water-main", "Water main", "All zones", "water-main"),
    normal: water(TUNING.bkhWaterNight, TUNING.bkhWaterDay),
    noise: 0.03,
    inject: recentShift(TUNING.bkhWaterShift),
  },
];

// --------------------------------------------------------------------- random

/** mulberry32: a small, fast, seeded PRNG giving numbers in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, so each meter gets its own random stream. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const rngFor = (name: string) => mulberry32(RANDOM_SEED ^ hash(name));

/** A version-4 UUID from a seeded PRNG: random-looking, but the same on every run. */
function uuidFrom(rng: () => number): string {
  const bytes = Array.from({ length: 16 }, () => Math.floor(rng() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const round = (value: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};

// ------------------------------------------------------------------- readings

function slots(): Slot[] {
  const result: Slot[] = [];
  for (let ms = at(FIRST_READING); ms <= at(LAST_READING); ms += HOUR_MS) {
    result.push({ ms, hour: localHour(new Date(ms)), weekend: hourOfWeek(new Date(ms)) >= 5 * 24 });
  }
  return result;
}

function readingsFor(spec: MeterSpec, hours: readonly Slot[]): Reading[] {
  const rng = rngFor(`readings:${spec.meter.id}`);
  const decimals = spec.meter.unit === "m3" ? 3 : 2;
  return hours.map((slot) => {
    // Draw the noise first so the stream is the same whatever the tuning.
    const noise = 1 + spec.noise * (2 * rng() - 1);
    const value = spec.normal(slot) * (spec.inject?.(slot) ?? 1) * noise;
    return { meterId: spec.meter.id, timestamp: toLocalIso(new Date(slot.ms)), value: round(value, decimals) };
  });
}

// ------------------------------------------------------------------ anomalies

/** The five injected anomalies and their fixed display labels. */
interface InjectedAnomaly {
  label: string;
  ruleId: RuleId;
  meterId: string;
  start: string;
  severity: Severity;
}

export const INJECTED_ANOMALIES: readonly InjectedAnomaly[] = [
  { label: "A-101", ruleId: "ahu-overconsumption", meterId: "bsi-ahu-3", start: "2026-11-27T14:00:00+08:00", severity: "critical" },
  { label: "A-102", ruleId: "off-hours-load", meterId: "bsi-lighting-lp2", start: "2026-11-30T22:00:00+08:00", severity: "medium" },
  { label: "A-103", ruleId: "water-surge", meterId: "ksab-water-main", start: "2026-11-29T01:00:00+08:00", severity: "high" },
  { label: "A-104", ruleId: "continuous-baseload-creep", meterId: "ksab-chiller-1", start: "2026-11-24T00:00:00+08:00", severity: "medium" },
  { label: "A-105", ruleId: "continuous-baseload-creep", meterId: "bkh-cold-chain", start: "2026-11-21T00:00:00+08:00", severity: "low" },
];

const injectedId = (label: string) => {
  const a = INJECTED_ANOMALIES.find((x) => x.label === label);
  if (!a) throw new Error(`No injected anomaly ${label}`);
  return anomalyId(a.ruleId, a.meterId, a.start);
};

// ---------------------------------------------------------------- work orders

/** One seeded work order with everything the loader (GI-11) inserts for it. */
export interface SeedWorkOrder {
  workOrder: WorkOrder;
  steps: WorkOrderStep[];
  notes: WorkOrderNote[];
  events: WorkOrderEvent[];
  resolution: WorkOrderResolution | null;
}

interface StepPlan {
  doneAt: string;
  note?: string;
}

interface WorkOrderPlan {
  number: number;
  anomalyId: string;
  anomalyLabel: string;
  meterId: string;
  rule: Rule;
  title: string;
  severity: Severity;
  assigneeTeamId: string;
  dueDate: string;
  createdAt: string;
  startedAt?: string;
  resolvedAt?: string;
  /** Steps done, in checklist order; the rest stay open. */
  stepsDone: StepPlan[];
  notes: { author: string; text: string; createdAt: string }[];
  resolution?: {
    summary: string;
    rootCause: RootCause;
    verified: boolean;
    /** Excess avoided per day, in the meter's unit. */
    perDay: number;
  };
}

const ROLE_CREATOR: Role = "FacilityManager";
const ROLE_LEAD: Role = "MaintenanceLead";

const PLANS: WorkOrderPlan[] = [
  {
    number: 22,
    // Earlier anomalies, before A-101: their faults are not in the seeded readings.
    anomalyId: anomalyId("water-surge", "ksab-water-main", "2026-10-23T23:00:00+08:00"),
    anomalyLabel: "A-088",
    meterId: "ksab-water-main",
    rule: waterSurge,
    title: "Repair leaking cistern",
    severity: "medium",
    assigneeTeamId: "plumbing-contractor",
    dueDate: "2026-10-30",
    createdAt: "2026-10-24T09:10:00+08:00",
    startedAt: "2026-10-26T08:30:00+08:00",
    resolvedAt: "2026-10-28T15:40:00+08:00",
    stepsDone: [
      { doneAt: "2026-10-26T23:30:00+08:00", note: "Night flow 7.3 m³/h with all known use shut off, against about 4.5 expected." },
      { doneAt: "2026-10-27T10:00:00+08:00", note: "Cooling-tower make-up valves OK." },
      { doneAt: "2026-10-27T11:20:00+08:00", note: "Running cistern found in Zone B; flush-valve seal worn." },
      { doneAt: "2026-10-28T14:30:00+08:00", note: "Not needed once the cistern was found." },
      { doneAt: "2026-10-28T15:30:00+08:00", note: "Night flow back to baseline." },
    ],
    notes: [
      {
        author: "Plumbing contractor",
        text: "Seal replaced on the running cistern in Zone B. Will check night flow tonight.",
        createdAt: "2026-10-28T13:05:00+08:00",
      },
    ],
    resolution: {
      summary: "Replaced the worn flush-valve seal on a running cistern in Zone B; night flow is back to baseline.",
      rootCause: "leak",
      verified: true,
      perDay: 22,
    },
  },
  {
    number: 25,
    anomalyId: anomalyId("ahu-overconsumption", "bkh-ahu-1", "2026-10-29T10:00:00+08:00"),
    anomalyLabel: "A-093",
    meterId: "bkh-ahu-1",
    rule: ahuOverconsumption,
    title: "Replace AHU-1 filters",
    severity: "high",
    assigneeTeamId: "mechanical-team-b",
    dueDate: "2026-11-06",
    createdAt: "2026-10-30T09:30:00+08:00",
    startedAt: "2026-11-02T08:45:00+08:00",
    resolvedAt: "2026-11-04T16:10:00+08:00",
    stepsDone: [
      { doneAt: "2026-11-02T10:15:00+08:00", note: "Pre-filters and bag filters heavily loaded; replaced." },
      { doneAt: "2026-11-02T11:40:00+08:00", note: "VSD tracking the BMS command." },
      { doneAt: "2026-11-02T13:00:00+08:00", note: "Dampers OK." },
      { doneAt: "2026-11-03T09:30:00+08:00", note: "Set-point matches the design value." },
      { doneAt: "2026-11-04T15:50:00+08:00", note: "Consumption back within baseline." },
    ],
    notes: [
      {
        author: "Mechanical team B",
        text: "Filters were well past their change date. Added AHU-1 to the monthly filter round.",
        createdAt: "2026-11-02T10:20:00+08:00",
      },
    ],
    resolution: {
      summary: "Replaced clogged pre-filters and bag filters on AHU-1; consumption is back within baseline.",
      rootCause: "clogged-filters",
      verified: true,
      perDay: 540,
    },
  },
  {
    number: 27,
    anomalyId: anomalyId("off-hours-load", "bsi-lighting-lp2", "2026-11-06T22:00:00+08:00"),
    anomalyLabel: "A-097",
    meterId: "bsi-lighting-lp2",
    rule: offHoursLoad,
    title: "Restore lighting schedule, Zone C",
    severity: "medium",
    assigneeTeamId: "bms-contractor",
    dueDate: "2026-11-13",
    createdAt: "2026-11-07T08:50:00+08:00",
    startedAt: "2026-11-10T09:15:00+08:00",
    resolvedAt: "2026-11-12T11:30:00+08:00",
    stepsDone: [
      { doneAt: "2026-11-10T10:00:00+08:00", note: "Schedule for LP-2 was set to always on." },
      { doneAt: "2026-11-10T10:20:00+08:00", note: "Manual override left active after maintenance; cleared." },
      { doneAt: "2026-11-10T14:00:00+08:00", note: "Sensors OK." },
      { doneAt: "2026-11-10T23:00:00+08:00" },
      { doneAt: "2026-11-12T11:00:00+08:00", note: "Two nights back at baseline." },
    ],
    notes: [
      {
        author: "BMS contractor",
        text: "Override cleared and the off-hours schedule restored for Zone C.",
        createdAt: "2026-11-10T10:25:00+08:00",
      },
    ],
    resolution: {
      summary: "Cleared a BMS override left on after maintenance and restored the off-hours lighting schedule for Zone C.",
      rootCause: "schedule-override",
      verified: true,
      perDay: 260,
    },
  },
  {
    number: 29,
    anomalyId: injectedId("A-104"),
    anomalyLabel: "A-104",
    meterId: "ksab-chiller-1",
    rule: baseloadCreep,
    title: "Investigate Chiller-1 baseload creep",
    severity: "medium",
    assigneeTeamId: "mechanical-team-b",
    dueDate: "2026-12-06",
    createdAt: "2026-11-25T10:15:00+08:00",
    startedAt: "2026-11-26T09:00:00+08:00",
    stepsDone: [
      { doneAt: "2026-11-26T11:30:00+08:00", note: "Rise began on 24 Nov." },
      { doneAt: "2026-11-27T15:00:00+08:00", note: "Condenser water pump held on at low load; checking the BMS sequence." },
    ],
    notes: [
      {
        author: "Mechanical team B",
        text: "Pump sequence change logged on 23 Nov. Waiting for the BMS contractor to review it.",
        createdAt: "2026-11-27T15:10:00+08:00",
      },
    ],
  },
  {
    number: 30,
    anomalyId: injectedId("A-103"),
    anomalyLabel: "A-103",
    meterId: "ksab-water-main",
    rule: waterSurge,
    title: "Trace night-time flow on water main",
    severity: "high",
    assigneeTeamId: "plumbing-contractor",
    dueDate: "2026-12-05",
    createdAt: "2026-11-29T08:40:00+08:00",
    stepsDone: [],
    notes: [],
  },
];

function buildWorkOrder(plan: WorkOrderPlan, rng: () => number): SeedWorkOrder {
  const id = uuidFrom(rng);
  const m = SPECS.find((s) => s.meter.id === plan.meterId)?.meter;
  if (!m) throw new Error(`Unknown meter ${plan.meterId}`);

  const status: WorkOrderStatus = plan.resolvedAt ? "Resolved" : plan.startedAt ? "InProgress" : "Open";

  const steps: WorkOrderStep[] = plan.rule.playbook(m).map((text, position) => {
    const done = plan.stepsDone[position];
    return {
      id: uuidFrom(rng),
      workOrderId: id,
      position,
      text,
      doneAt: done ? done.doneAt : null,
      doneByRole: done ? ROLE_LEAD : null,
      note: done?.note ?? null,
    };
  });

  const notes: WorkOrderNote[] = plan.notes.map((n) => ({ id: uuidFrom(rng), workOrderId: id, ...n }));

  const events: WorkOrderEvent[] = [
    { id: uuidFrom(rng), workOrderId: id, fromStatus: null, toStatus: "Open", actorRole: ROLE_CREATOR, at: plan.createdAt },
  ];
  if (plan.startedAt) {
    events.push({ id: uuidFrom(rng), workOrderId: id, fromStatus: "Open", toStatus: "InProgress", actorRole: ROLE_LEAD, at: plan.startedAt });
  }
  if (plan.resolvedAt) {
    events.push({ id: uuidFrom(rng), workOrderId: id, fromStatus: "InProgress", toStatus: "Resolved", actorRole: ROLE_LEAD, at: plan.resolvedAt });
  }

  const times = [
    plan.createdAt,
    ...events.map((e) => e.at),
    ...steps.flatMap((s) => (s.doneAt ? [s.doneAt] : [])),
    ...notes.map((n) => n.createdAt),
  ];
  const updatedAt = times.reduce((latest, t) => (toMs(t) > toMs(latest) ? t : latest));

  let resolution: WorkOrderResolution | null = null;
  if (plan.resolution && plan.resolvedAt) {
    const estimate = estimateSavings({ workOrderId: id, unit: m.unit, perDay: plan.resolution.perDay });
    resolution = {
      workOrderId: id,
      avoidedKWh: round(estimate.avoidedKWh, 3),
      avoidedM3: round(estimate.avoidedM3, 3),
      savedRM: round(estimate.savedRM, 2),
      avoidedKgCO2e: round(estimate.avoidedKgCO2e, 3),
      assumptions: estimate.assumptions,
      summary: plan.resolution.summary,
      resolvedOn: plan.resolvedAt.slice(0, 10),
      rootCause: plan.resolution.rootCause,
      verified: plan.resolution.verified,
    };
  }

  return {
    workOrder: {
      id,
      number: plan.number,
      anomalyId: plan.anomalyId,
      anomalyLabel: plan.anomalyLabel,
      complexId: m.complexId,
      meterId: m.id,
      title: plan.title,
      severity: plan.severity,
      status,
      assigneeTeamId: plan.assigneeTeamId,
      dueDate: plan.dueDate,
      raisedByRole: ROLE_CREATOR,
      createdAt: plan.createdAt,
      startedAt: plan.startedAt ?? null,
      resolvedAt: plan.resolvedAt ?? null,
      updatedAt,
    },
    steps,
    notes,
    events,
    resolution,
  };
}

// ------------------------------------------------------------ file schemas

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

export const AnomalyLabelSchema = z.object({
  anomalyId: z.string().min(1),
  label: z.string().regex(ANOMALY_LABEL_PATTERN),
});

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

// ------------------------------------------------------------------- the seed

export interface Seed {
  portfolio: Portfolio;
  complexes: Complex[];
  meters: Meter[];
  teams: Team[];
  /** Readings per complex id, by meter then time. */
  readings: Record<string, Reading[]>;
  workOrders: SeedWorkOrder[];
  anomalyLabels: z.infer<typeof AnomalyLabelSchema>[];
}

/** Builds the whole seed in memory. Pure and deterministic. */
export function buildSeed(): Seed {
  const hours = slots();
  const readings: Record<string, Reading[]> = {};
  for (const c of complexes) {
    readings[c.id] = SPECS.filter((s) => s.meter.complexId === c.id).flatMap((s) => readingsFor(s, hours));
  }
  const woRng = rngFor("work-orders");
  return {
    portfolio,
    complexes,
    meters: SPECS.map((s) => s.meter),
    teams,
    readings,
    workOrders: PLANS.map((plan) => buildWorkOrder(plan, woRng)),
    anomalyLabels: INJECTED_ANOMALIES.map((a) => ({ anomalyId: injectedId(a.label), label: a.label })),
  };
}

/** Pretty JSON, but one reading per line so the files stay readable and diffable. */
function readingsJson(readings: readonly Reading[]): string {
  return `[\n${readings.map((r) => `  ${JSON.stringify(r)}`).join(",\n")}\n]\n`;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The seed as file contents, keyed by path under data/. Each file is validated first. */
export function seedFiles(seed: Seed = buildSeed()): Record<SeedFile, string> {
  const values: Record<SeedFile, unknown> = {
    "portfolio.json": seed.portfolio,
    "complexes.json": seed.complexes,
    "meters.json": seed.meters,
    "teams.json": seed.teams,
    "work-orders.json": seed.workOrders,
    "anomaly-labels.json": seed.anomalyLabels,
    "readings/bsi-johor.json": seed.readings["bsi-johor"],
    "readings/ksab.json": seed.readings.ksab,
    "readings/bkh.json": seed.readings.bkh,
  };
  const files = {} as Record<SeedFile, string>;
  for (const file of Object.keys(SEED_FILE_SCHEMAS) as SeedFile[]) {
    SEED_FILE_SCHEMAS[file].parse(values[file]);
    files[file] = file.startsWith("readings/") ? readingsJson(values[file] as Reading[]) : json(values[file]);
  }
  return files;
}

export const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "data");

function main(): void {
  const files = seedFiles();
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(DATA_DIR, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  console.log(`Wrote ${Object.keys(files).length} seed files to ${path.relative(process.cwd(), DATA_DIR) || "."}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
