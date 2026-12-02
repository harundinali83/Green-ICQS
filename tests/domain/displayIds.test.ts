import { describe, expect, it } from "vitest";
import {
  assignAnomalyLabels,
  formatAnomalyLabel,
  formatWorkOrderLabel,
  parseAnomalyLabel,
  parseWorkOrderLabel,
} from "@/domain/displayIds";

describe("display ids", () => {
  it("formats anomaly and work-order labels", () => {
    expect(formatAnomalyLabel(101)).toBe("A-101");
    expect(formatWorkOrderLabel(31)).toBe("WO-031");
    expect(formatWorkOrderLabel(1234)).toBe("WO-1234");
    expect(() => formatWorkOrderLabel(0)).toThrow(RangeError);
    expect(() => formatAnomalyLabel(1.5)).toThrow(RangeError);
  });

  it("parses work-order labels", () => {
    expect(parseWorkOrderLabel("WO-031")).toBe(31);
    expect(parseWorkOrderLabel("WO-000")).toBeNull();
    expect(parseWorkOrderLabel("A-101")).toBeNull();
  });

  const anomalies = [
    { id: "water-surge:m2:b", start: "2026-11-30T02:00:00+08:00" },
    { id: "ahu-overconsumption:m1:a", start: "2026-11-28T08:00:00+08:00" },
    { id: "off-hours-load:m3:c", start: "2026-11-30T02:00:00+08:00" },
  ];

  it("labels anomalies by start time, ties broken by id", () => {
    expect(assignAnomalyLabels(anomalies).map((a) => [a.id, a.label])).toEqual([
      ["ahu-overconsumption:m1:a", "A-101"],
      ["off-hours-load:m3:c", "A-102"],
      ["water-surge:m2:b", "A-103"],
    ]);
  });

  it("gives the same labels whatever order the rules return", () => {
    const labels = (list: typeof anomalies) =>
      Object.fromEntries(assignAnomalyLabels(list).map((a) => [a.id, a.label]));
    expect(labels([...anomalies].reverse())).toEqual(labels(anomalies));
  });

  it("compares start times as instants, not as text", () => {
    const [first] = assignAnomalyLabels([
      { id: "a", start: "2026-11-29T18:00:00Z" },
      { id: "b", start: "2026-11-30T01:00:00+08:00" }, // = 2026-11-29T17:00Z, earlier
    ]);
    expect(first?.id).toBe("b");
  });

  // The seed's injected anomalies (GI-10). Their labels are fixed and are not
  // in start-time order: A-105 started first.
  const seed = [
    { id: "ahu-bsi", start: "2026-11-27T14:00:00+08:00" },
    { id: "lighting-bsi", start: "2026-11-30T22:00:00+08:00" },
    { id: "water-ksab", start: "2026-11-29T01:00:00+08:00" },
    { id: "chiller-ksab", start: "2026-11-24T00:00:00+08:00" },
    { id: "coldchain-bkh", start: "2026-11-21T00:00:00+08:00" },
  ];
  const seedLabels = new Map([
    ["ahu-bsi", "A-101"],
    ["lighting-bsi", "A-102"],
    ["water-ksab", "A-103"],
    ["chiller-ksab", "A-104"],
    ["coldchain-bkh", "A-105"],
  ]);

  it("keeps labels that already exist, even out of start-time order", () => {
    const labelled = assignAnomalyLabels([...seed].reverse(), seedLabels);
    expect(labelled.map((a) => [a.id, a.label])).toEqual([...seedLabels]);
  });

  it("numbers new anomalies after the existing ones, by start time then id", () => {
    const fresh = [
      { id: "z-new", start: "2026-12-01T05:00:00+08:00" },
      { id: "early-new", start: "2026-11-01T00:00:00+08:00" },
      { id: "a-new", start: "2026-12-01T05:00:00+08:00" },
    ];
    const labels = Object.fromEntries(
      assignAnomalyLabels([...fresh, ...seed], seedLabels).map((a) => [a.id, a.label]),
    );
    expect(labels).toMatchObject({
      "ahu-bsi": "A-101",
      "coldchain-bkh": "A-105",
      "early-new": "A-106",
      "a-new": "A-107",
      "z-new": "A-108",
    });
  });

  it("never reuses the number of a label whose anomaly is gone", () => {
    const [only] = assignAnomalyLabels(
      [{ id: "new", start: "2026-12-01T00:00:00+08:00" }],
      seedLabels,
    );
    expect(only?.label).toBe("A-106");
  });

  it("rejects invalid or duplicate existing labels", () => {
    expect(() => assignAnomalyLabels(seed, new Map([["ahu-bsi", "101"]]))).toThrow(RangeError);
    expect(() =>
      assignAnomalyLabels(
        seed,
        new Map([
          ["ahu-bsi", "A-101"],
          ["water-ksab", "A-101"],
        ]),
      ),
    ).toThrow(RangeError);
  });

  it("parses anomaly labels", () => {
    expect(parseAnomalyLabel("A-101")).toBe(101);
    expect(parseAnomalyLabel("WO-031")).toBeNull();
  });

  it("does not change its input", () => {
    const copy = structuredClone(anomalies);
    assignAnomalyLabels(anomalies);
    expect(anomalies).toEqual(copy);
  });
});
