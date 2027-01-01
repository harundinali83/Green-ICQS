"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "#i18n";
import type { UtilityType } from "@/domain/enums";
import type { ComplexOption } from "@/server/monitoring";
import { switchComplexHref } from "./complexQuery";

// The "Complex" select on the complex detail screen (GI-20). Choosing another
// complex moves to its page with the same utility; the meter belongs to the
// complex being left, so it is dropped (complexQuery.ts). With one complex
// there is nothing to choose, so it shows nothing (GI-34).

export function ComplexSwitcher({
  complexes,
  current,
  utility,
}: {
  complexes: readonly ComplexOption[];
  current: string;
  utility: UtilityType;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (complexes.length < 2) return null;

  function onChange(id: string) {
    if (id === current || !complexes.some((c) => c.id === id)) return;
    startTransition(() => router.push(switchComplexHref(id, utility)));
  }

  return (
    <label className="flex flex-col gap-1 text-[13px] text-muted">
      {t("Complex")}
      <select
        value={current}
        onChange={(e) => onChange(e.target.value)}
        aria-busy={pending || undefined}
        className="min-h-11 min-w-60 rounded-control border border-field bg-surface px-3 py-2.5 text-sm text-ink"
      >
        {complexes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.shortName}
          </option>
        ))}
      </select>
    </label>
  );
}
