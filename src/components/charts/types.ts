import type { MeterUnit } from "@/domain/enums";
import type { SeriesPoint } from "@/domain/monitoring";
import type { TargetProgress } from "@/domain/savings";

// Props of the three chart types (GI-18). They are plain, serialisable data so
// a Server Component page can pass a service's view model straight through:
// `ComplexDetail.chart`, `AnomalyDetail.chart`, `PortfolioOverview.spend` and
// `TargetProgress`. No chart fetches data or holds a figure of its own.

export type { SeriesPoint };

/** A shaded period on the line chart, e.g. an anomaly from `ComplexDetail.chart.anomalyBands`. */
export interface ChartBand {
  id: string;
  label: string;
  start: string;
  /** null while ongoing: the band runs to the end of the chart. */
  end: string | null;
}

/** How the time axis labels its ticks. */
export type TimeTicks =
  /** One label a day at local midnight, every `everyDays` days: "19 Nov". */
  | { kind: "days"; everyDays?: number }
  /** One label every `everyHours` hours: "27 Nov, 12:00". */
  | { kind: "hours"; everyHours?: number };

export interface ActualVsBaselineChartProps {
  /** What is plotted, for the summary and the table: "AHU-3 hourly consumption". */
  title: string;
  unit: MeterUnit;
  /** Hourly points, oldest first. */
  points: readonly SeriesPoint[];
  /** Shaded periods (complex screen). */
  bands?: readonly ChartBand[];
  /** Shade the area where actual runs above expected (anomaly screen). */
  showExcess?: boolean;
  /** A dashed vertical marker, e.g. when the rule fired. */
  onset?: { at: string; label: string };
  /** Series names: "Actual"/"Baseline" on the complex screen, "Observed"/"Expected" on the anomaly screen. */
  actualLabel?: string;
  expectedLabel?: string;
  /** Legend text for the shaded bands. */
  bandLabel?: string;
  ticks?: TimeTicks;
  /** Plot height in px; the width follows the container. */
  height?: number;
  /** Replaces the generated aria-label summary. */
  summary?: string;
}

export interface ShareSegment {
  id: string;
  label: string;
  /** 0–1 of the whole. */
  share: number;
  /** The amount behind the share, shown in the table when given. */
  amountRM?: number;
  /** The "Other N complexes" remainder: drawn in grey, last. */
  isOther?: boolean;
}

export interface ShareBarProps {
  /** What the whole is, for the summary and the table: "Annual ICQS utility spend". */
  title: string;
  segments: readonly ShareSegment[];
  summary?: string;
}

export type TargetProgressData = Pick<
  TargetProgress,
  "runRateRMPerYear" | "lowerTargetRM" | "upperTargetRM" | "shareOfLowerTarget" | "lowerTargetPosition" | "barFill"
>;

export interface TargetProgressBarProps {
  progress: TargetProgressData;
  summary?: string;
}
