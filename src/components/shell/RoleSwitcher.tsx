"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { RoleSchema, type Role } from "@/domain/enums";
import { setRole } from "@/server/actions/role";
import { ROLE_OPTION_LABELS } from "../ui/labels";
import { useToast } from "../ui/Toast";

// "Viewing as" (GI-17, GI-15). Changing it stores the role in the cookie
// through the setRole server action, then moves to that role's default page
// with a client navigation: the server components re-render with the new
// role and nothing reloads. Demonstration only, not security.

export function RoleSwitcher({ role }: { role: Role }) {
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
        showToast({ tone: "error", title: "Could not switch role.", message: result.message });
      }
    });
  }

  return (
    <label className="flex items-center gap-2 text-[13px] text-header-muted">
      Viewing as
      <select
        value={shown}
        onChange={(e) => onChange(e.target.value)}
        aria-busy={pending || undefined}
        className="min-h-11 rounded-control border-0 bg-surface px-3 py-2.5 text-sm text-ink"
      >
        {RoleSchema.options.map((r) => (
          <option key={r} value={r}>
            {ROLE_OPTION_LABELS[r]}
          </option>
        ))}
      </select>
    </label>
  );
}
