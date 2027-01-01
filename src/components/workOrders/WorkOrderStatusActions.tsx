"use client";

import { useTransition } from "react";
import { useI18n } from "#i18n";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { WorkOrderStatus } from "@/domain/enums";
import { statusActions } from "@/domain/workOrderActivity";
import { reopenWorkOrder, startWork } from "@/server/actions/workOrders";

// The header buttons of the work-order screen (GI-24): "Start work" on an
// Open order; "Move back to Open" and "Mark resolved" on an In progress one;
// nothing on a resolved order or for a role that may not change anything.
// "Mark resolved" opens `?resolve=1`, where the resolve dialog (GI-25) sits.
// The server action revalidates the page, so the status, timeline and
// activity update in place without a full reload.

export interface WorkOrderStatusActionsProps {
  workOrderId: string;
  /** "WO-031" */
  label: string;
  status: WorkOrderStatus;
  /** False for the Reviewer: no buttons at all. */
  canEdit: boolean;
  /** Where "Mark resolved" goes (`resolveWorkOrderHref`). */
  resolveHref: string;
}

export function WorkOrderStatusActions({ workOrderId, label, status, canEdit, resolveHref }: WorkOrderStatusActionsProps) {
  const { t, tx } = useI18n();
  const showToast = useToast();
  const [pending, startTransition] = useTransition();
  if (!canEdit) return null;
  const actions = statusActions(status);
  if (actions.length === 0) return null;

  function run(action: typeof startWork, done: string) {
    startTransition(async () => {
      const result = await action({ workOrderId });
      if (result.ok) showToast({ title: done });
      else showToast({ tone: "error", title: t("{label} was not changed", { label }), message: tx(result.message) });
    });
  }

  return (
    <>
      {actions.includes("start") ? (
        <Button onClick={() => run(startWork, t("{label} started", { label }))} disabled={pending} aria-busy={pending || undefined}>
          {pending ? t("Starting…") : t("Start work")}
        </Button>
      ) : null}
      {actions.includes("reopen") ? (
        <Button
          variant="secondary"
          onClick={() => run(reopenWorkOrder, t("{label} moved back to Open", { label }))}
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {t("Move back to Open")}
        </Button>
      ) : null}
      {actions.includes("resolve") ? (
        <ButtonLink href={resolveHref} scroll={false} aria-disabled={pending || undefined}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          {t("Mark resolved")}
        </ButtonLink>
      ) : null}
    </>
  );
}
