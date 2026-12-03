import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  DATA_DIR,
  FIRST_READING,
  LAST_READING,
  RULES_BASELINE_NOW,
  SEED_FILE_SCHEMAS,
  seedFiles,
  type SeedFile,
} from "../../scripts/generate-seed";
import { computeBaseline, expectedFor } from "@/domain/baseline";
import { assignAnomalyLabels } from "@/domain/displayIds";
import { DEMO_FACTORS } from "@/domain/factors";
import { hoursInWindow, offHoursWindowFor, runRules, DEFAULT_RULES_CONFIG } from "@/domain/rules";
import { dailyImpact, estimateSavings, kgToTonnes } from "@/domain/savings";
import { toMs } from "@/domain/time";
import type { Anomaly, Baseline, Complex, Meter, Portfolio, Reading, Team } from "@/domain/types";
import type { z } from "zod";

// GI-10: the seed in data/ is what the generator writes, passes the GI-04
// schemas, makes the rules find exactly A-101 to A-105, gives the savings on
// the overview, and names no real location. The figure checks at the end are
// the mockup numbers GI-13 relies on.

const FILES = Object.keys(SEED_FILE_SCHEMAS) as SeedFile[];
const onDisk = (file: SeedFile) => readFileSync(path.join(DATA_DIR, file), "utf8").replace(/\r\n/g, "\n");
const load = <F extends SeedFile>(file: F) =>
  SEED_FILE_SCHEMAS[file].parse(JSON.parse(onDisk(file))) as z.infer<(typeof SEED_FILE_SCHEMAS)[F]>;

const portfolio: Portfolio = load("portfolio.json");
const complexes: Complex[] = load("complexes.json");
const meters: Meter[] = load("meters.json");
const teams: Team[] = load("teams.json");
const workOrders = load("work-orders.json");
const anomalyLabels = load("anomaly-labels.json");
const readings: Reading[] = [
  ...load("readings/bsi-johor.json"),
  ...load("readings/ksab.json"),
  ...load("readings/bkh.json"),
];

const HOUR_MS = 3600 * 1000;
const byNumber = (n: number) => {
  const entry = workOrders.find((w) => w.workOrder.number === n);
  if (!entry) throw new Error(`WO-${n} is not in the seed`);
  return entry;
};

let baselines: Baseline[];
let anomalies: Anomaly[];

beforeAll(() => {
  baselines = meters.map((m) =>
    computeBaseline(
      readings.filter((r) => r.meterId === m.id),
      { now: RULES_BASELINE_NOW },
    ),
  );
  const flagged = runRules({ meters, readings, baselines });
  const existing = new Map(anomalyLabels.map((a) => [a.anomalyId, a.label]));
  anomalies = assignAnomalyLabels(
    flagged.map((f) => f.anomaly),
    existing,
  );
});

const anomaly = (label: string) => {
  const a = anomalies.find((x) => x.label === label);
  if (!a) throw new Error(`${label} was not detected`);
  return a;
};

describe("the generator", () => {
  it("gives identical files when run twice", () => {
    expect(seedFiles()).toEqual(seedFiles());
  });

  const generated = seedFiles();
  it.each(FILES)("wrote %s exactly as it generates it now", (file) => {
    expect(onDisk(file)).toBe(generated[file]);
  });
});

describe("seed files", () => {
  it.each(FILES)("%s passes its GI-04 schema", (file) => {
    expect(SEED_FILE_SCHEMAS[file].safeParse(JSON.parse(onDisk(file))).success).toBe(true);
  });

  it("has the portfolio of all 19 complexes at RM 26.87M a year", () => {
    expect(portfolio).toEqual({ complexCount: 19, annualSpendRM: 26_870_000 });
  });

  it("has the 3 pilot complexes with their public annual spend", () => {
    expect(complexes.map((c) => [c.id, c.annualUtilitySpendRM])).toEqual([
      ["bsi-johor", 15_200_000],
      ["ksab", 5_020_000],
      ["bkh", 1_980_000],
    ]);
  });

  it("has the 4 teams", () => {
    expect(teams.map((t) => t.name)).toEqual([
      "Mechanical team A",
      "Mechanical team B",
      "BMS contractor",
      "Plumbing contractor",
    ]);
  });

  it("gives every meter one reading per hour for 8 weeks up to 2 Dec 2026, in its complex's file", () => {
    const hours = (toMs(LAST_READING) - toMs(FIRST_READING)) / HOUR_MS + 1;
    expect(hours).toBe(8 * 7 * 24);
    for (const c of complexes) {
      const own = load(`readings/${c.id}.json` as SeedFile) as Reading[];
      const ids = new Set(meters.filter((m) => m.complexId === c.id).map((m) => m.id));
      expect(own.every((r) => ids.has(r.meterId))).toBe(true);
      for (const id of ids) {
        const times = own.filter((r) => r.meterId === id).map((r) => toMs(r.timestamp));
        expect(times).toHaveLength(hours);
        expect(times[0]).toBe(toMs(FIRST_READING));
        expect(times.every((t, i) => i === 0 || t - times[i - 1] === HOUR_MS)).toBe(true);
      }
    }
  });

  it("links every meter to a complex and every work order to its meter, complex and team", () => {
    const complexIds = new Set(complexes.map((c) => c.id));
    expect(meters.every((m) => complexIds.has(m.complexId))).toBe(true);
    const teamIds = new Set(teams.map((t) => t.id));
    for (const { workOrder } of workOrders) {
      const m = meters.find((x) => x.id === workOrder.meterId);
      expect(m?.complexId).toBe(workOrder.complexId);
      expect(teamIds.has(workOrder.assigneeTeamId ?? "")).toBe(true);
    }
  });

  it("has resolved WO-022, WO-025, WO-027, WO-029 in progress and WO-030 open", () => {
    expect(workOrders.map((w) => [w.workOrder.number, w.workOrder.status])).toEqual([
      [22, "Resolved"],
      [25, "Resolved"],
      [27, "Resolved"],
      [29, "InProgress"],
      [30, "Open"],
    ]);
    for (const { steps, events, workOrder } of workOrders) {
      expect(steps.length).toBeGreaterThan(0);
      expect(events.map((e) => e.toStatus).at(-1)).toBe(workOrder.status);
    }
    expect(byNumber(29).steps.filter((s) => s.doneAt !== null)).toHaveLength(2);
  });
});

describe("anomalies on the seed", () => {
  it("are exactly A-101 to A-105, with the severities on the overview, all ongoing", () => {
    expect(
      anomalies.map((a) => [a.label, a.meterId, a.ruleId, a.severity, a.start, a.end]),
    ).toEqual([
      ["A-101", "bsi-ahu-3", "ahu-overconsumption", "critical", "2026-11-27T14:00:00+08:00", null],
      ["A-102", "bsi-lighting-lp2", "off-hours-load", "medium", "2026-11-30T22:00:00+08:00", null],
      ["A-103", "ksab-water-main", "water-surge", "critical", "2026-11-29T01:00:00+08:00", null],
      ["A-104", "ksab-chiller-1", "continuous-baseload-creep", "medium", "2026-11-24T00:00:00+08:00", null],
      ["A-105", "bkh-cold-chain", "continuous-baseload-creep", "low", "2026-11-21T00:00:00+08:00", null],
    ]);
  });

  it("links the active work orders to the anomalies they came from", () => {
    for (const [number, label] of [
      [29, "A-104"],
      [30, "A-103"],
    ] as const) {
      const { workOrder } = byNumber(number);
      const a = anomaly(label);
      expect(workOrder).toMatchObject({
        anomalyId: a.id,
        anomalyLabel: label,
        meterId: a.meterId,
        severity: a.severity,
      });
    }
  });

  it("are not re-labelled: the labels file names exactly the detected anomalies", () => {
    expect(anomalyLabels.map((a) => a.anomalyId).sort()).toEqual(anomalies.map((a) => a.id).sort());
  });
});

describe("seeded savings", () => {
  const resolved = () => workOrders.filter((w) => w.resolution !== null);

  it("total RM 14,394 and 17.8 tCO₂e over 3 resolved actions", () => {
    const list = resolved();
    expect(list).toHaveLength(3);
    const rm = list.reduce((sum, w) => sum + (w.resolution?.savedRM ?? 0), 0);
    const kg = list.reduce((sum, w) => sum + (w.resolution?.avoidedKgCO2e ?? 0), 0);
    expect(rm).toBeCloseTo(14_394, 6);
    expect(kgToTonnes(kg).toFixed(1)).toBe("17.8");
  });

  it("match the work-orders screen and the GI-05 formula for each order", () => {
    const expected = { 22: [0, 660, 3_498], 25: [16_200, 0, 7_354.8], 27: [7_800, 0, 3_541.2] } as const;
    for (const [number, [kWh, m3, rm]] of Object.entries(expected)) {
      const { workOrder, resolution } = byNumber(Number(number));
      expect(resolution).toMatchObject({ avoidedKWh: kWh, avoidedM3: m3, savedRM: rm });
      const unit = kWh > 0 ? "kWh" : "m3";
      const estimate = estimateSavings({ workOrderId: workOrder.id, unit, perDay: (kWh || m3) / 30 });
      expect(resolution?.savedRM).toBeCloseTo(estimate.savedRM, 6);
      expect(resolution?.avoidedKgCO2e).toBeCloseTo(estimate.avoidedKgCO2e, 6);
      expect(resolution?.assumptions).toEqual(estimate.assumptions);
    }
  });
});

describe("no real locations", () => {
  const PLACE_WORDS =
    /\b(level|floor|storey|room|block|wing|hall|lobby|gate|counter|bay|arrival|departure|basement|lane|platform|office)\b/i;

  it("gives every meter a generic zone", () => {
    for (const m of meters) {
      expect(m.location).toMatch(/^(Zone [A-Z]|All zones)$/);
      expect(m.name).not.toMatch(PLACE_WORDS);
    }
  });

  it("names no room, floor or equipment location in any seed text", () => {
    // Step texts come from the rules' playbooks in src/domain, not from the seed.
    const texts = [
      ...complexes.flatMap((c) => [c.name, c.shortName]),
      ...teams.map((t) => t.name),
      ...workOrders.flatMap((w) => [
        w.workOrder.title,
        ...w.steps.map((s) => s.note ?? ""),
        ...w.notes.map((n) => n.text),
        w.resolution?.summary ?? "",
      ]),
    ];
    for (const text of texts) expect(text).not.toMatch(PLACE_WORDS);
  });
});

// The numbers GI-13's services must show on the seed (mockups index, complex, anomaly).
describe("mockup figures on the seed", () => {
  const rmPerDay = (a: Anomaly) => {
    const m = meters.find((x) => x.id === a.meterId) as Meter;
    // Used for A-101 (round the clock) and A-102 (off-hours only).
    const hours = a.ruleId === "off-hours-load" ? hoursInWindow(offHoursWindowFor(m.complexId, DEFAULT_RULES_CONFIG)) : 24;
    return { perDay: a.excess * hours, rm: dailyImpact({ unit: m.unit, perDay: a.excess * hours }, DEMO_FACTORS).rmPerDay };
  };
  const pct = (a: Anomaly) => Math.round((a.observed / a.expected - 1) * 100);

  it("A-101: 278 vs 202 kWh/h (+38%), 1,840 kWh/day, RM 840/day", () => {
    const a = anomaly("A-101");
    expect(Math.round(a.observed)).toBe(278);
    expect(Math.round(a.expected)).toBe(202);
    expect(pct(a)).toBe(38);
    const { perDay, rm } = rmPerDay(a);
    expect(Math.round(perDay / 10) * 10).toBe(1_840);
    expect(Math.round(rm / 10) * 10).toBe(840);
  });

  it("A-102 +22% at RM 140/day, A-103 3.8× at night, A-104 +14%, A-105 +8%", () => {
    expect(pct(anomaly("A-102"))).toBe(22);
    expect(Math.round(rmPerDay(anomaly("A-102")).rm / 10) * 10).toBe(140);
    const a103 = anomaly("A-103");
    expect((a103.observed / a103.expected).toFixed(1)).toBe("3.8");
    expect(pct(anomaly("A-104"))).toBe(14);
    expect(pct(anomaly("A-105"))).toBe(8);
  });

  it("complexes vs baseline over 26 Nov – 2 Dec, summed over each utility's meters", () => {
    const from = toMs("2026-11-26T00:00:00+08:00");
    const vsBaseline = (complexId: string, utility: Meter["utility"]) => {
      let actual = 0;
      let expected = 0;
      for (const m of meters.filter((x) => x.complexId === complexId && x.utility === utility)) {
        const b = baselines.find((x) => x.meterId === m.id) as Baseline;
        for (const r of readings) {
          if (r.meterId !== m.id || toMs(r.timestamp) < from) continue;
          actual += r.value;
          expected += expectedFor(b, r.timestamp) ?? 0;
        }
      }
      return ((actual / expected - 1) * 100).toFixed(1);
    };
    expect(
      complexes.map((c) => [c.id, vsBaseline(c.id, "electricity"), vsBaseline(c.id, "water")]),
    ).toEqual([
      ["bsi-johor", "9.4", "1.2"],
      ["ksab", "4.1", "31.0"],
      ["bkh", "1.8", "-0.6"],
    ]);
  });
});
