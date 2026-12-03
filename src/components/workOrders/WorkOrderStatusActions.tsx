"use client";

import { useTransition } from "react";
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
  const showToast = useToast();
  const [pending, startTransition] = useTransition();
  if (!canEdit) return null;
  const actions = statusActions(status);
  if (actions.length === 0) return null;

  function run(action: typeof startWork, done: string) {
    startTransition(async () => {
      const result = await action({ workOrderId });
      if (result.ok) showToast({ title: `${label} ${done}` });
      else showToast({ tone: "error", title: `${label} was not changed`, message: result.message });
    });
  }

  return (
    <>
      {actions.includes("start") ? (
        <Button onClick={() => run(startWork, "started")} disabled={pending} aria-busy={pending || undefined}>
          {pending ? "Starting…" : "Start work"}
        </Button>
      ) : null}
      {actions.includes("reopen") ? (
        <Button
          variant="secondary"
          onClick={() => run(reopenWorkOrder, "moved back to Open")}
          disabled={pending}
          aria-busy={pending || undefined}
        >
          Move back to Open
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
          Mark resolved
        </ButtonLink>
      ) : null}
    </>
  );
}
