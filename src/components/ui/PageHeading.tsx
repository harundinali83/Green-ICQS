import type { ReactNode } from "react";
import { DataSourceBadges } from "./Badge";
import type { DataSource } from "./labels";

// A page's h1 and the line under it (GI-17), as on every mockup screen.

export function PageHeading({
  title,
  description,
  sources,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Where the page's figures come from, when it is the same for all of them (GI-33). */
  sources?: readonly DataSource[];
  /** Buttons on the right, e.g. "Create work order". */
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-[26px] leading-tight sm:text-[32px] tracking-[-0.01em]">{title}</h1>
        {description ? <p className="m-0 text-muted">{description}</p> : null}
        {sources ? <DataSourceBadges sources={sources} /> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2.5">{actions}</div> : null}
    </div>
  );
}
