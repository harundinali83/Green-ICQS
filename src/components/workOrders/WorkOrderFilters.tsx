"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useI18n } from "#i18n";
import { SEVERITY_LABELS } from "@/components/ui/labels";
import type { Severity } from "@/domain/enums";
import { SeveritySchema } from "@/domain/enums";
import { WORK_ORDER_SEARCH_MAX_LENGTH } from "@/domain/workOrderList";
import type { ComplexOption } from "@/server/monitoring";
import { workOrdersHref, type WorkOrdersView } from "./workOrdersQuery";

// The complex, severity and search filters on the work-orders screen (GI-23).
// Every change goes to the URL (workOrdersQuery.ts), and the page re-renders
// from it: the selects push a new URL, typing replaces it after a short pause
// (Enter applies it at once), so the back button is not filled with keystrokes.
// The complex filter shows only when there is more than one complex (GI-34).

/** Most severe first, as the mockup. */
const SEVERITIES: readonly Severity[] = ["critical", "high", "medium", "low"];

/** Wait this long after the last keystroke before searching (ms). */
export const SEARCH_DEBOUNCE_MS = 300;

const LABEL = "flex flex-col gap-1 text-[13px] text-muted";
const CONTROL = "min-h-11 rounded-control border border-field bg-surface px-3 py-2.5 text-sm text-ink";

export function WorkOrderFilters({ view, complexes }: { view: WorkOrdersView; complexes: readonly ComplexOption[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState(view.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function go(next: Partial<WorkOrdersView>, how: "push" | "replace" = "push") {
    const href = workOrdersHref({ ...view, ...next });
    startTransition(() => (how === "push" ? router.push(href) : router.replace(href)));
  }

  function onComplex(value: string) {
    const complex = complexes.find((c) => c.id === value)?.id;
    go({ complex });
  }

  function onSeverity(value: string) {
    const severity = SeveritySchema.safeParse(value);
    go({ severity: severity.success ? severity.data : undefined });
  }

  function applySearch(value: string) {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if ((value.trim() || undefined) === view.q) return;
    go({ q: value }, "replace");
  }

  function onSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => applySearch(value), SEARCH_DEBOUNCE_MS);
  }

  return (
    <form
      role="search"
      aria-label={t("Filter work orders")}
      aria-busy={pending || undefined}
      className="flex flex-wrap gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        applySearch(search);
      }}
    >
      {complexes.length > 1 ? (
        <label className={LABEL}>
          {t("Complex")}
          <select value={view.complex ?? ""} onChange={(e) => onComplex(e.target.value)} className={`${CONTROL} min-w-[150px]`}>
            <option value="">{t("All complexes")}</option>
            {complexes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.shortName}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className={LABEL}>
        {t("Severity")}
        <select value={view.severity ?? ""} onChange={(e) => onSeverity(e.target.value)} className={`${CONTROL} min-w-[140px]`}>
          <option value="">{t("Any severity")}</option>
          {SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {t(SEVERITY_LABELS[s])}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL}>
        {t("Search")}
        <input
          type="search"
          value={search}
          maxLength={WORK_ORDER_SEARCH_MAX_LENGTH}
          placeholder={t("ID, title or equipment")}
          onChange={(e) => onSearch(e.target.value)}
          className={`${CONTROL} w-[220px]`}
        />
      </label>
    </form>
  );
}
