import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateRange,
  formatDateTime,
  formatDayMonth,
  formatDelta,
  formatKwh,
  formatM3,
  formatNumber,
  formatPercent,
  formatQuantity,
  formatRM,
  formatRMMillions,
  formatShare,
  formatShortDateTime,
  formatTco2e,
  formatTime,
  MISSING,
  unitLabel,
} from "@/domain/format";

// GI-17: the formatting helpers every screen uses. Figures are the ones the
// mockups and the report ticket show.

describe("formatNumber", () => {
  it("groups thousands and rounds to the given decimals", () => {
    expect(formatNumber(1234567.891)).toBe("1,234,568");
    expect(formatNumber(1234567.891, 2)).toBe("1,234,567.89");
    expect(formatNumber(999)).toBe("999");
    expect(formatNumber(0)).toBe("0");
  });

  it("uses a real minus sign and drops it on a rounded zero", () => {
    expect(formatNumber(-1234.5, 1)).toBe("−1,234.5");
    expect(formatNumber(-0.04, 1)).toBe("0.0");
  });

  it("prints a dash for missing or non-finite values", () => {
    expect(formatNumber(null)).toBe(MISSING);
    expect(formatNumber(undefined)).toBe(MISSING);
    expect(formatNumber(Number.NaN)).toBe(MISSING);
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe(MISSING);
  });
});

describe("formatRM", () => {
  it("prints whole ringgit with separators", () => {
    expect(formatRM(14088)).toBe("RM 14,088");
    expect(formatRM(28151.6)).toBe("RM 28,152");
  });

  it("compacts millions to two decimals for headline figures", () => {
    expect(formatRM(22_200_000, { compact: true })).toBe("RM 22.20M");
    expect(formatRM(26_870_000, { compact: true })).toBe("RM 26.87M");
    expect(formatRM(14088, { compact: true })).toBe("RM 14,088");
  });

  it("switches to millions exactly where the rounded amount reaches 1,000,000", () => {
    expect(formatRM(999_999.4, { compact: true })).toBe("RM 999,999");
    expect(formatRM(999_999.6, { compact: true })).toBe("RM 1.00M");
    expect(formatRM(1_000_000, { compact: true })).toBe("RM 1.00M");
  });

  it("takes decimals for rates such as RM/day", () => {
    expect(formatRM(938.4, { decimals: 2 })).toBe("RM 938.40");
  });

  it("puts the minus before RM and prints a dash when missing", () => {
    expect(formatRM(-50)).toBe("−RM 50");
    expect(formatRM(null)).toBe(MISSING);
  });
});

describe("units", () => {
  it("prints kWh and m³ as whole numbers", () => {
    expect(formatKwh(55200)).toBe("55,200 kWh");
    expect(formatM3(660.4)).toBe("660 m³");
    expect(formatQuantity(660, "m3")).toBe("660 m³");
    expect(formatQuantity(1840, "kWh")).toBe("1,840 kWh");
    expect(unitLabel("m3")).toBe("m³");
    expect(unitLabel("kWh")).toBe("kWh");
  });

  it("prints tCO₂e to one decimal", () => {
    expect(formatTco2e(18.24)).toBe("18.2 tCO₂e");
    expect(formatTco2e(42)).toBe("42.0 tCO₂e");
    expect(formatTco2e(null)).toBe(MISSING);
  });
});

describe("percentages", () => {
  it("prints a percent value to one decimal", () => {
    expect(formatPercent(56.63)).toBe("56.6%");
    expect(formatShare(0.5663)).toBe("56.6%");
    expect(formatPercent(null)).toBe(MISSING);
  });

  it("shows the direction of a change by arrow and sign, not colour alone", () => {
    expect(formatDelta(9.44)).toBe("▲ +9.4%");
    expect(formatDelta(-0.6)).toBe("▼ −0.6%");
    expect(formatDelta(0.01)).toBe("0.0%");
    expect(formatDelta(null)).toBe(MISSING);
  });
});

describe("dates in Asia/Kuala_Lumpur", () => {
  // 06:00 UTC on 27 Nov is 14:00 in Kuala Lumpur.
  const AFTERNOON = "2026-11-27T06:00:00Z";
  // 17:30 UTC on 1 Dec is already 01:30 on 2 Dec in Kuala Lumpur.
  const AFTER_MIDNIGHT = new Date("2026-12-01T17:30:00Z");

  it("formats dates and times in local time, 24-hour", () => {
    expect(formatDate(AFTERNOON)).toBe("27 Nov 2026");
    expect(formatTime(AFTERNOON)).toBe("14:00");
    expect(formatDateTime(AFTERNOON)).toBe("27 Nov 2026, 14:00");
    expect(formatShortDateTime(AFTERNOON)).toBe("27 Nov, 14:00");
    expect(formatDayMonth(AFTERNOON)).toBe("27 Nov");
  });

  it("moves to the next local day after 16:00 UTC", () => {
    expect(formatDateTime(AFTER_MIDNIGHT)).toBe("2 Dec 2026, 01:30");
  });

  it("reads an offset that is already +08:00 the same way", () => {
    expect(formatDateTime("2026-11-27T14:00:00+08:00")).toBe("27 Nov 2026, 14:00");
  });

  it("treats a bare YYYY-MM-DD as a local calendar date", () => {
    expect(formatDate("2026-12-04")).toBe("4 Dec 2026");
  });

  it("formats ranges without repeating the shared month and year", () => {
    expect(formatDateRange("2026-11-26", "2026-12-02")).toBe("26 Nov – 2 Dec 2026");
    expect(formatDateRange("2026-12-01", "2026-12-07")).toBe("1 – 7 Dec 2026");
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(formatDateRange("2026-12-02", "2026-12-02")).toBe("2 Dec 2026");
  });

  it("throws on an invalid instant", () => {
    expect(() => formatDate("not a date")).toThrow(RangeError);
  });
});

describe("formatRMMillions", () => {
  it("prints ringgit in millions for chart marks (GI-18)", () => {
    expect(formatRMMillions(4_000_000)).toBe("RM 4.0M");
    expect(formatRMMillions(5_300_000)).toBe("RM 5.3M");
    expect(formatRMMillions(510_000, 2)).toBe("RM 0.51M");
    expect(formatRMMillions(0)).toBe("RM 0");
    expect(formatRMMillions(-1_250_000, 2)).toBe("−RM 1.25M");
    expect(formatRMMillions(null)).toBe(MISSING);
  });
});
