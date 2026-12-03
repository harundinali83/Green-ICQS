import { describe, expect, it } from "vitest";
import { DEFAULT_DEMO_NOW, now } from "@/server/clock";

// GI-13: the demo clock. Services take "now" from here, never Date.now().

const REAL = new Date("2027-06-15T09:30:00+08:00");
const realNow = () => REAL;

describe("now()", () => {
  it("returns DEMO_NOW when it is set", () => {
    expect(now({ DEMO_NOW: "2026-11-30T12:00:00+08:00" }, realNow).toISOString()).toBe("2026-11-30T04:00:00.000Z");
  });

  it.each([undefined, "", "   "])("defaults to 2 Dec 2026, 23:59:59 +08:00 when DEMO_NOW is %j", (value) => {
    expect(DEFAULT_DEMO_NOW).toBe("2026-12-02T23:59:59+08:00");
    expect(now({ DEMO_NOW: value }, realNow).getTime()).toBe(Date.parse(DEFAULT_DEMO_NOW));
  });

  it('returns the real time when DEMO_NOW is "real"', () => {
    expect(now({ DEMO_NOW: "real" }, realNow)).toBe(REAL);
    expect(now({ DEMO_NOW: " REAL " }, realNow)).toBe(REAL);
  });

  it.each(["yesterday", "2026-12-02", "2026-12-02T23:59:59"])("rejects %j", (value) => {
    expect(() => now({ DEMO_NOW: value }, realNow)).toThrow(/DEMO_NOW must be an ISO 8601 date-time/);
  });
});
