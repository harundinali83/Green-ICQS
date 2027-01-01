"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useI18n } from "#i18n";
import { formatNumber } from "@/domain/format";
import { formatTick, type PlotPoint } from "./chartModel";
import type { TimeTicks } from "./types";

// The Recharts part of the actual-vs-baseline chart (GI-18). The only Client
// Component among the charts; ActualVsBaselineChart (a Server Component) works
// out everything it draws and passes it here as plain data. It is decoration
// for assistive technology: the wrapper's role="img" summary and the table
// fallback carry the same information, so Recharts' own keyboard layer is off.

const COLOR = {
  actual: "var(--color-signal)",
  expected: "var(--color-chart-baseline)",
  excess: "var(--color-chart-excess)",
  onset: "var(--color-chart-onset)",
  grid: "var(--color-divider)",
  axis: "var(--color-chart-axis)",
  text: "var(--color-muted)",
};

export interface LinePlotProps {
  data: PlotPoint[];
  ticks: number[];
  yTicks: number[];
  tickKind: TimeTicks;
  bands: { id: string; x1: number; x2: number }[];
  onset: { t: number; label: string } | null;
  showExcess: boolean;
  unit: string;
  actualLabel: string;
  expectedLabel: string;
  height: number;
}

export function LinePlot({
  data,
  ticks,
  yTicks,
  tickKind,
  bands,
  onset,
  showExcess,
  unit,
  actualLabel,
  expectedLabel,
  height,
}: LinePlotProps) {
  const i18n = useI18n();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke={COLOR.grid} />
        {bands.map((b) => (
          <ReferenceArea key={b.id} x1={b.x1} x2={b.x2} fill={COLOR.excess} fillOpacity={1} stroke="none" ifOverflow="hidden" />
        ))}
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={["dataMin", "dataMax"]}
          ticks={ticks}
          tickFormatter={(t: number) => formatTick(t, tickKind, i18n)}
          stroke={COLOR.axis}
          tick={{ fill: COLOR.text, fontSize: 12 }}
          tickLine={false}
          minTickGap={16}
        />
        <YAxis
          width={52}
          ticks={yTicks}
          domain={[0, yTicks[yTicks.length - 1]]}
          stroke={COLOR.axis}
          tick={{ fill: COLOR.text, fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          tickFormatter={(v: number) => formatNumber(v)}
        />
        {showExcess ? (
          <Area
            dataKey="excess"
            type="linear"
            fill={COLOR.excess}
            fillOpacity={1}
            stroke="none"
            isAnimationActive={false}
            activeDot={false}
            legendType="none"
            tooltipType="none"
          />
        ) : null}
        <Line
          dataKey="expected"
          name={expectedLabel}
          type="linear"
          stroke={COLOR.expected}
          strokeWidth={2}
          strokeDasharray="6 4"
          dot={false}
          connectNulls={false}
          isAnimationActive={false}
        />
        <Line
          dataKey="actual"
          name={actualLabel}
          type="linear"
          stroke={COLOR.actual}
          strokeWidth={showExcess ? 2.5 : 2}
          dot={false}
          isAnimationActive={false}
        />
        {onset ? (
          <ReferenceLine
            x={onset.t}
            stroke={COLOR.onset}
            strokeWidth={1.5}
            strokeDasharray="3 3"
            label={{ value: onset.label, position: "insideTopLeft", fill: COLOR.onset, fontSize: 12, fontWeight: 500 }}
          />
        ) : null}
        <Tooltip
          labelFormatter={(t) => i18n.formatShortDateTime(new Date(Number(t)))}
          formatter={(value) => `${formatNumber(Number(value))} ${unit}`}
          contentStyle={{ borderRadius: 8, background: "var(--color-surface)", borderColor: "var(--color-border)", color: "var(--color-ink)", fontSize: 13 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
