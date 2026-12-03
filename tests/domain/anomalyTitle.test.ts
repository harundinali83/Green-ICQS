import { describe, expect, it } from "vitest";
import { anomalyTitle } from "@/domain/anomalyTitle";

// GI-19: anomaly headlines as mockup/index.html prints them.

describe("anomalyTitle", () => {
  it("ahu-overconsumption: AHU-3 drawing 38% above baseline", () => {
    expect(
      anomalyTitle({ ruleId: "ahu-overconsumption", meterName: "AHU-3", deviationPercent: 38.2, ratio: 1.38 }),
    ).toBe("AHU-3 drawing 38% above baseline");
  });

  it("water-surge: Night-time water flow 3.8× expected", () => {
    expect(anomalyTitle({ ruleId: "water-surge", meterName: "Water main", deviationPercent: 280, ratio: 3.8 })).toBe(
      "Night-time water flow 3.8× expected",
    );
  });

  it("continuous-baseload-creep: Chiller-1 minimum load creeping up (+14%)", () => {
    expect(
      anomalyTitle({ ruleId: "continuous-baseload-creep", meterName: "Chiller-1", deviationPercent: 13.7, ratio: null }),
    ).toBe("Chiller-1 minimum load creeping up (+14%)");
  });

  it("off-hours-load: the meter on outside schedule", () => {
    expect(
      anomalyTitle({ ruleId: "off-hours-load", meterName: "Lighting LP-2", deviationPercent: 22, ratio: 1.22 }),
    ).toBe("Lighting LP-2 on outside schedule");
  });

  it("drops the number when the rule has none", () => {
    expect(anomalyTitle({ ruleId: "ahu-overconsumption", meterName: "AHU-1", deviationPercent: null, ratio: null })).toBe(
      "AHU-1 drawing above baseline",
    );
    expect(anomalyTitle({ ruleId: "water-surge", meterName: "Water main", deviationPercent: null, ratio: null })).toBe(
      "Night-time water flow above expected",
    );
    expect(
      anomalyTitle({ ruleId: "continuous-baseload-creep", meterName: "Chiller-1", deviationPercent: null, ratio: null }),
    ).toBe("Chiller-1 minimum load creeping up");
  });
});
