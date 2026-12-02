import { describe, expect, it } from "vitest";
import {
  daysOngoing,
  isWithin,
  lastNDays,
  localDate,
  localHour,
  startOfLocalDay,
  toLocalIso,
  today,
} from "@/domain/time";

const NOW = "2026-12-02T23:59:59+08:00";

describe("demo clock helpers", () => {
  it("write an instant as local time with a +08:00 offset", () => {
    expect(toLocalIso("2026-11-27T06:00:00Z")).toBe("2026-11-27T14:00:00+08:00");
    expect(toLocalIso("2026-11-27T14:00:00+08:00")).toBe("2026-11-27T14:00:00+08:00");
    expect(toLocalIso(new Date("2026-12-02T16:30:00Z"))).toBe("2026-12-03T00:30:00+08:00");
  });

  it("give the local hour of the day", () => {
    expect(localHour("2026-11-27T14:59:59+08:00")).toBe(14);
    expect(localHour("2026-12-02T16:00:00Z")).toBe(0);
    expect(localHour("2026-12-02T15:59:59Z")).toBe(23);
    expect(localHour("1969-12-31T23:00:00Z")).toBe(7);
  });

  it("give the local (UTC+08:00) date of an instant", () => {
    expect(localDate(NOW)).toBe("2026-12-02");
    expect(localDate("2026-12-02T16:00:00Z")).toBe("2026-12-03");
    expect(localDate(new Date("2026-12-02T15:59:59Z"))).toBe("2026-12-02");
  });

  it("find local midnight", () => {
    expect(startOfLocalDay(NOW).toISOString()).toBe("2026-12-01T16:00:00.000Z");
  });

  it("today runs from local midnight to now", () => {
    const w = today(NOW);
    expect(w.from.toISOString()).toBe("2026-12-01T16:00:00.000Z");
    expect(w.to.toISOString()).toBe("2026-12-02T15:59:59.000Z");
  });

  it("last 7 and last 30 days include today", () => {
    expect(lastNDays(NOW, 7).from.toISOString()).toBe("2026-11-25T16:00:00.000Z");
    expect(lastNDays(NOW, 30).from.toISOString()).toBe("2026-11-02T16:00:00.000Z");
    expect(lastNDays(NOW, 1)).toEqual(today(NOW));
    expect(() => lastNDays(NOW, 0)).toThrow(RangeError);
  });

  it("count whole days an anomaly has been ongoing", () => {
    expect(daysOngoing("2026-11-28T08:00:00+08:00", NOW)).toBe(4);
    expect(daysOngoing(NOW, "2026-11-01T00:00:00+08:00")).toBe(0);
  });

  it("check a half-open window", () => {
    const w = lastNDays(NOW, 7);
    expect(isWithin("2026-11-26T00:00:00+08:00", w)).toBe(true);
    expect(isWithin("2026-11-25T23:59:59+08:00", w)).toBe(false);
  });

  it("reject an invalid instant", () => {
    expect(() => localDate("not a date")).toThrow(RangeError);
  });

  it("depend only on the time they are given", () => {
    expect(localDate("2030-06-15T12:00:00+08:00")).toBe("2030-06-15");
    expect(lastNDays("2030-06-15T12:00:00+08:00", 7).from.toISOString()).toBe(
      "2030-06-08T16:00:00.000Z",
    );
  });
});
