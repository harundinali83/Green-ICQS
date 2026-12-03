import type { SeriesPoint } from "@/domain/monitoring";
import { toLocalIso } from "@/domain/time";

// Chart fixtures (GI-18): the anomaly screen's 26–28 Nov window. Actual tracks
// a flat 200 kWh baseline until the onset at 27 Nov 14:00, then runs 38% above
// it. One hour has no baseline, so the chart and table show a gap.

const START = Date.parse("2026-11-26T00:00:00+08:00");
const HOUR = 60 * 60_000;
export const ONSET = "2026-11-27T14:00:00+08:00";
export const GAP_HOUR = "2026-11-26T05:00:00+08:00";

export function anomalyWindow(hours = 72): SeriesPoint[] {
  return Array.from({ length: hours }, (_, i) => {
    const timestamp = toLocalIso(new Date(START + i * HOUR));
    const afterOnset = Date.parse(timestamp) >= Date.parse(ONSET);
    return {
      timestamp,
      actual: afterOnset ? 276 : 200,
      expected: timestamp === GAP_HOUR ? null : 200,
    };
  });
}
