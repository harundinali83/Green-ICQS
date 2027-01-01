import type { ReactNode } from "react";
import { DecodeText } from "../motion/DecodeText";
import { DataSourceBadges } from "./Badge";
import type { DataSource } from "./labels";

// Cards (GI-17): raised plates on the page, 1 px border, 14 px radius and a deep
// shadow under a lit top edge (GI-38).

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-border bg-surface shadow-card ${className}`}>{children}</div>;
}

/**
 * A titled section of a page, as the mockups' "Complexes by utility burden" or
 * "Latest anomalies": h2 title, optional description and an aside on the right.
 */
export function CardSection({
  title,
  description,
  aside,
  sources,
  children,
  className = "",
  headingLevel = 2,
}: {
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  /** Where the section's figures come from (GI-33). */
  sources?: readonly DataSource[];
  children: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section className={`flex min-w-0 flex-col gap-5 rounded-card border border-border bg-surface p-5 shadow-card sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Heading className="m-0 text-xl">{title}</Heading>
          {description ? <p className="m-0 text-sm text-muted">{description}</p> : null}
          {sources ? <DataSourceBadges sources={sources} /> : null}
        </div>
        {aside ? <div className="text-[13px] text-muted">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

/** A headline figure: label, value, and a line of detail. */
export function KpiCard({
  label,
  value,
  detail,
  sources,
  emphasis = false,
}: {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  /** Where the figure comes from (GI-33). */
  sources?: readonly DataSource[];
  /** Shows the value in gold, as "Estimated savings to date". */
  emphasis?: boolean;
}) {
  const valueClass = `font-display text-[32px] font-semibold leading-tight tabular-nums ${emphasis ? "text-gold" : ""}`;
  return (
    <div data-tilt="" className="flex flex-col gap-1.5 rounded-card border border-border bg-surface p-5 shadow-card">
      <span className="text-[13px] font-medium text-muted">{label}</span>
      {typeof value === "string" ? <DecodeText text={value} className={valueClass} /> : <span className={valueClass}>{value}</span>}
      {detail ? <span className="text-[13px] text-muted">{detail}</span> : null}
      {sources ? (
        <span className="mt-auto pt-1.5">
          <DataSourceBadges sources={sources} />
        </span>
      ) : null}
    </div>
  );
}

/** A responsive row of KPI cards (210 px minimum each). */
export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-4">{children}</div>;
}
