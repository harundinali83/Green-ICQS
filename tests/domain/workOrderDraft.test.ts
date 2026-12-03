import { describe, expect, it } from "vitest";
import { defaultDueDate, workOrderCreatedToast, workOrderTitle } from "@/domain/workOrderDraft";

// GI-22: what the create work order dialog starts with and the toast it shows.

describe("workOrderTitle", () => {
  const where = { meterName: "AHU-3", complexShortName: "BSI Johor", location: "Zone A" };

  it.each([
    ["ahu-overconsumption", "Fix AHU-3 overconsumption — BSI Johor, Zone A"],
    ["off-hours-load", "Restore AHU-3 schedule — BSI Johor, Zone A"],
    ["continuous-baseload-creep", "Investigate AHU-3 baseload creep — BSI Johor, Zone A"],
    ["water-surge", "Trace night-time flow on AHU-3 — BSI Johor, Zone A"],
  ] as const)("%s → %s", (ruleId, title) => {
    expect(workOrderTitle({ ruleId, ...where })).toBe(title);
  });
});

describe("defaultDueDate", () => {
  it("is two local days after the demo date", () => {
    expect(defaultDueDate("2026-12-02T23:59:59+08:00")).toBe("2026-12-04");
  });

  it("counts local (UTC+08:00) days, not UTC ones", () => {
    // 1 Dec 20:00 UTC is already 2 Dec in Malaysia.
    expect(defaultDueDate("2026-12-01T20:00:00Z")).toBe("2026-12-04");
    expect(defaultDueDate("2026-12-02T00:00:00+08:00", 0)).toBe("2026-12-02");
  });

  it("crosses a month and a year", () => {
    expect(defaultDueDate("2026-12-30T09:00:00+08:00")).toBe("2027-01-01");
  });
});

describe("workOrderCreatedToast", () => {
  it("reads as the ticket's toast", () => {
    const toast = workOrderCreatedToast({
      workOrderLabel: "WO-031",
      anomalyLabel: "A-101",
      teamName: "Mechanical team A",
    });
    expect(`${toast.title} ${toast.message}`).toBe(
      "WO-031 created from anomaly A-101 and assigned to Mechanical team A",
    );
    expect(toast.title).toBe("WO-031 created");
  });
});
