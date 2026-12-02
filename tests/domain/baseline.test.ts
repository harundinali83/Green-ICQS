import { describe, expect, it } from "vitest";
import {
  DEFAULT_WINDOW_WEEKS,
  computeBaseline,
  expectedFor,
  isPartialBaseline,
  median,
} from "@/domain/baseline";
import { hourOfWeek } from "@/domain/time";
import { BaselineSchema, HOURS_PER_WEEK, type Reading } from "@/domain/types";

// GI-06: hour-of-week median baseline, in Asia/Kuala_Lumpur time.

const HOUR_MS = 60 * 60 * 1000;
const WEEK_MS = 168 * HOUR_MS;

/** Thursday 3 December 2026, local midnight: the end of every test window. */
const NOW = "2026-12-03T00:00:00+08:00";
const NOW_MS = Date.parse(NOW);
const METER = "bsi-ahu-3";

/** Local "+08:00" ISO timestamp for an epoch-ms instant, as the seed writes them. */
function localIso(ms: number): string {
  return `${new Date(ms + 8 * HOUR_MS).toISOString().slice(0, 19)}+08:00`;
}

/** Hourly readings for the `hours` hours before NOW; `value` gets the local hour of week. */
function hourly(hours: number, value: (how: number, ms: number) => number): Reading[] {
  return Array.from({ length: hours }, (_, i) => {
    const ms = NOW_MS - (hours - i) * HOUR_MS;
    const timestamp = localIso(ms);
    return { meterId: METER, timestamp, value: value(hourOfWeek(timestamp), ms) };
  });
}

/** Weekdays 08:00–17:59 at 300, other weekday hours at 100, weekends at 50. */
function officePattern(how: number): number {
  const day = Math.floor(how / 24);
  const hour = how % 24;
  if (day >= 5) return 50;
  return hour >= 8 && hour < 18 ? 300 : 100;
}

describe("hourOfWeek", () => {
  it("counts from Monday 00:00 local time", () => {
    expect(hourOfWeek("2026-11-30T00:00:00+08:00")).toBe(0); // Monday
    expect(hourOfWeek("2026-11-30T00:59:59+08:00")).toBe(0);
    expect(hourOfWeek("2026-11-30T13:00:00+08:00")).toBe(13);
    expect(hourOfWeek("2026-12-03T00:00:00+08:00")).toBe(72); // Thursday
    expect(hourOfWeek("2026-12-06T23:00:00+08:00")).toBe(167); // Sunday
    expect(hourOfWeek("2026-12-07T00:00:00+08:00")).toBe(0); // next Monday
  });

  it("uses Kuala Lumpur time for UTC timestamps", () => {
    // Sunday 16:00 UTC is Monday 00:00 in Kuala Lumpur.
    expect(hourOfWeek("2026-11-29T16:00:00Z")).toBe(0);
    expect(hourOfWeek(new Date("2026-11-29T15:59:59Z"))).toBe(167);
  });

  it("handles instants before 1970", () => {
    // 1969-12-29 was a Monday.
    expect(hourOfWeek("1969-12-29T05:00:00+08:00")).toBe(5);
  });
});

describe("median", () => {
  it("takes the middle value, or the mean of the two middle values", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([7])).toBe(7);
  });

  it("does not reorder its input", () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });

  it("rejects an empty list", () => {
    expect(() => median([])).toThrow(RangeError);
  });
});

describe("computeBaseline", () => {
  it("gives a flat baseline for a flat series", () => {
    const baseline = computeBaseline(hourly(4 * 168, () => 120), { now: NOW });
    expect(baseline).toEqual({
      meterId: METER,
      method: "hour-of-week-median",
      windowWeeks: 4,
      weeksOfData: 4,
      expected: Array.from({ length: HOURS_PER_WEEK }, () => 120),
    });
    expect(isPartialBaseline(baseline)).toBe(false);
    expect(BaselineSchema.parse(baseline)).toEqual(baseline);
  });

  it("keeps a weekday/weekend pattern", () => {
    const baseline = computeBaseline(hourly(4 * 168, officePattern), { now: NOW });
    expect(baseline.expected).toEqual(Array.from({ length: HOURS_PER_WEEK }, (_, h) => officePattern(h)));
    expect(expectedFor(baseline, "2026-11-30T10:00:00+08:00")).toBe(300); // Monday office hours
    expect(expectedFor(baseline, "2026-11-30T03:00:00+08:00")).toBe(100); // Monday night
    expect(expectedFor(baseline, "2026-12-05T10:00:00+08:00")).toBe(50); // Saturday
  });

  it("is not moved by one large spike", () => {
    const spikeMs = Date.parse("2026-11-16T10:00:00+08:00"); // a Monday 10:00 inside the window
    const readings = hourly(4 * 168, (_how, ms) => (ms === spikeMs ? 50_000 : 120));
    expect(readings.some((r) => r.value === 50_000)).toBe(true);

    const baseline = computeBaseline(readings, { now: NOW });
    expect(baseline.expected[hourOfWeek("2026-11-16T10:00:00+08:00")]).toBe(120);
    expect(baseline.expected.every((v) => v === 120)).toBe(true);
  });

  it("is not moved by one large spike in an odd-length window", () => {
    const spikeMs = Date.parse("2026-11-16T10:00:00+08:00");
    const readings = hourly(3 * 168, (_how, ms) => (ms === spikeMs ? 50_000 : 120));
    const baseline = computeBaseline(readings, { now: NOW, windowWeeks: 3 });
    expect(baseline.expected.every((v) => v === 120)).toBe(true);
  });

  it("uses what exists when there are fewer than 4 weeks of data, and says so", () => {
    const baseline = computeBaseline(hourly(10 * 24, officePattern), { now: NOW });
    expect(baseline.windowWeeks).toBe(4);
    expect(baseline.weeksOfData).toBe(1.43); // 10 days
    expect(isPartialBaseline(baseline)).toBe(true);
    expect(baseline.expected).toEqual(Array.from({ length: HOURS_PER_WEEK }, (_, h) => officePattern(h)));
    expect(BaselineSchema.parse(baseline)).toEqual(baseline);
  });

  it("leaves hours with no data as null, and expectedFor returns null for them", () => {
    // Three days before Thursday 00:00: Monday, Tuesday and Wednesday only.
    const baseline = computeBaseline(hourly(3 * 24, () => 80), { now: NOW });
    expect(baseline.weeksOfData).toBe(0.43);
    expect(baseline.expected.slice(0, 72).every((v) => v === 80)).toBe(true);
    expect(baseline.expected.slice(72).every((v) => v === null)).toBe(true);
    expect(expectedFor(baseline, "2026-12-01T09:00:00+08:00")).toBe(80); // Tuesday
    expect(expectedFor(baseline, "2026-12-05T09:00:00+08:00")).toBeNull(); // Saturday
    expect(BaselineSchema.parse(baseline)).toEqual(baseline);
  });

  it("ignores readings outside [now − window, now)", () => {
    const inside = hourly(4 * 168, () => 120);
    const before = { meterId: METER, timestamp: localIso(NOW_MS - 4 * WEEK_MS - HOUR_MS), value: 9_999 };
    const atNow = { meterId: METER, timestamp: NOW, value: 9_999 };
    const after = { meterId: METER, timestamp: localIso(NOW_MS + HOUR_MS), value: 9_999 };
    const baseline = computeBaseline([before, ...inside, atNow, after], { now: NOW });
    expect(baseline.weeksOfData).toBe(4);
    expect(baseline.expected.every((v) => v === 120)).toBe(true);
  });

  it("gives an all-null baseline with no data in the window", () => {
    const old = { meterId: METER, timestamp: localIso(NOW_MS - 10 * WEEK_MS), value: 5 };
    const baseline = computeBaseline([old], { now: NOW });
    expect(baseline.weeksOfData).toBe(0);
    expect(baseline.expected.every((v) => v === null)).toBe(true);
    expect(isPartialBaseline(baseline)).toBe(true);
  });

  it("uses a 4-week window by default and honours a shorter one", () => {
    expect(DEFAULT_WINDOW_WEEKS).toBe(4);
    // Older two weeks at 500, latest two weeks at 100.
    const readings = hourly(4 * 168, (_how, ms) => (ms < NOW_MS - 2 * WEEK_MS ? 500 : 100));
    const twoWeeks = computeBaseline(readings, { now: NOW, windowWeeks: 2 });
    expect(twoWeeks.windowWeeks).toBe(2);
    expect(twoWeeks.weeksOfData).toBe(2);
    expect(twoWeeks.expected.every((v) => v === 100)).toBe(true);
    // Four weeks: two values of 500 and two of 100 per hour → median 300.
    expect(computeBaseline(readings, { now: NOW }).expected.every((v) => v === 300)).toBe(true);
  });

  it("lets the caller keep a recent period out by passing an earlier now", () => {
    const lastWeekStart = NOW_MS - WEEK_MS;
    const readings = hourly(5 * 168, (_how, ms) => (ms >= lastWeekStart ? 900 : 120));
    const baseline = computeBaseline(readings, { now: new Date(lastWeekStart) });
    expect(baseline.weeksOfData).toBe(4);
    expect(baseline.expected.every((v) => v === 120)).toBe(true);
  });

  it("accepts readings in any order and with UTC timestamps", () => {
    const readings = hourly(4 * 168, officePattern)
      .map((r) => ({ ...r, timestamp: new Date(r.timestamp).toISOString() }))
      .reverse();
    const baseline = computeBaseline(readings, { now: NOW });
    expect(baseline.expected).toEqual(Array.from({ length: HOURS_PER_WEEK }, (_, h) => officePattern(h)));
  });

  it("rejects no readings, mixed meters and a bad window", () => {
    expect(() => computeBaseline([], { now: NOW })).toThrow(RangeError);
    const mixed = [...hourly(2, () => 1), { meterId: "other", timestamp: NOW, value: 1 }];
    expect(() => computeBaseline(mixed, { now: NOW })).toThrow(/one meter/);
    expect(() => computeBaseline(hourly(2, () => 1), { now: NOW, windowWeeks: 0 })).toThrow(RangeError);
    expect(() => computeBaseline(hourly(2, () => 1), { now: NOW, windowWeeks: 1.5 })).toThrow(RangeError);
    expect(() => computeBaseline(hourly(2, () => 1), { now: "not a date" })).toThrow(RangeError);
  });
});
