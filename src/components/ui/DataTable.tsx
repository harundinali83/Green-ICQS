import type { ReactNode } from "react";
import { useI18n } from "#i18n";

// The data table from the mockups (GI-17): uppercase muted headers, light row
// dividers, right-aligned tabular numbers, and a horizontal scroll on small
// screens instead of squashing columns.

export interface Column<Row> {
  /** Unique within the table. */
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Numbers: right-aligned, tabular figures. */
  numeric?: boolean;
  /** Marks the cell as the row's header (th scope="row"), e.g. the name column. */
  rowHeader?: boolean;
}

export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  minWidth = 620,
  empty,
  maxHeight,
}: {
  /** Read by screen readers; visually hidden. */
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Below this width the table scrolls sideways (px). */
  minWidth?: number;
  empty?: ReactNode;
  /** Above this height the table scrolls down under a sticky header (px). */
  maxHeight?: number;
}) {
  const { t } = useI18n();
  const sticky = maxHeight !== undefined;
  // `relative` keeps the absolutely placed sr-only text in the cells inside the
  // scroller; without it, that text widens the whole page on a phone (GI-35).
  return (
    <div
      className={`relative ${sticky ? "overflow-auto" : "overflow-x-auto"}`}
      style={sticky ? { maxHeight } : undefined}
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className="w-full border-collapse text-sm" style={{ minWidth }}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-left text-xs uppercase tracking-[0.04em] text-muted">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`border-b border-border bg-page px-3 py-2.5 font-semibold first:rounded-tl-control last:rounded-tr-control ${col.numeric ? "text-right" : ""} ${
                  sticky ? "sticky top-0" : ""
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-muted">
                {empty ?? t("Nothing to show.")}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={rowKey(row)} className="border-b border-divider transition-colors last:border-b-0 hover:bg-page/60">
                {columns.map((col) => {
                  const className = `px-3 py-3.5 text-left align-top font-normal ${
                    col.numeric ? "text-right tabular-nums" : ""
                  }`;
                  return col.rowHeader ? (
                    <th key={col.key} scope="row" className={className}>
                      {col.cell(row)}
                    </th>
                  ) : (
                    <td key={col.key} className={className}>
                      {col.cell(row)}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
