"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { useI18n } from "#i18n";
import { RoleSchema, type Role } from "@/domain/enums";
import { setRole } from "@/server/actions/role";
import { ROLE_OPTION_LABELS } from "../ui/labels";
import { useToast } from "../ui/Toast";

// "Viewing as" (GI-17, GI-15). Changing it stores the role in the cookie
// through the setRole server action, then moves to that role's default page
// with a client navigation: the server components re-render with the new
// role and nothing reloads. Demonstration only, not security.

export function RoleSwitcher({ role }: { role: Role }) {
  const { t, tx } = useI18n();
  const router = useRouter();
  const showToast = useToast();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(role);

  function onChange(value: string) {
    const parsed = RoleSchema.safeParse(value);
    if (!parsed.success) return;
    startTransition(async () => {
      setShown(parsed.data);
      const result = await setRole(parsed.data);
      if (result.ok) {
        router.push(result.redirectTo);
        // The cookie changed, so the page we land on must not come from the
        // router cache with the old role's view.
        router.refresh();
      } else {
        showToast({ tone: "error", title: t("Could not switch role."), message: tx(result.message) });
      }
    });
  }

  // On phones the label sits above the select, so the role name has room beside
  // Reset demo (GI-35).
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[13px] whitespace-nowrap text-header-muted sm:flex-row sm:items-center sm:gap-2 lg:flex-col lg:items-stretch lg:gap-1.5">
      {t("Viewing as")}
      <select
        value={shown}
        onChange={(e) => onChange(e.target.value)}
        aria-busy={pending || undefined}
        className="min-h-11 min-w-0 rounded-control border border-header-border bg-header-active px-1.5 py-2.5 text-sm text-white lg:px-3 [&>option]:bg-surface [&>option]:text-ink"
      >
        {RoleSchema.options.map((r) => (
          <option key={r} value={r}>
            {t(ROLE_OPTION_LABELS[r])}
          </option>
        ))}
      </select>
    </label>
  );
}
