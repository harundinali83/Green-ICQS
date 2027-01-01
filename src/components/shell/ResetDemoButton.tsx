"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "#i18n";
import { formatWorkOrderLabel } from "@/domain/displayIds";
import { resetDemo } from "@/server/actions/demo";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { useToast } from "../ui/Toast";

// Reset demo (GI-17, GI-11): asks first, because it deletes every work order
// made in the app for every viewer; then resets, shows a toast and goes to
// the viewer's default page. The header shows it only to roles that may use
// it (not the Reviewer); the server action checks again.

export function ResetDemoButton() {
  const { t, tx } = useI18n();
  const router = useRouter();
  const showToast = useToast();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await resetDemo();
      setOpen(false);
      if (result.ok) {
        showToast({
          title: t("Demo reset."),
          message: t("{n} seeded work orders restored; the next new one is {label}.", {
            n: result.data.workOrders,
            label: formatWorkOrderLabel(result.data.nextNumber),
          }),
        });
        router.push(result.data.redirectTo);
      } else {
        showToast({ tone: "error", title: t("Reset failed."), message: tx(result.message) });
      }
    });
  }

  return (
    <>
      <Button variant="on-dark" className="shrink-0 whitespace-nowrap" onClick={() => setOpen(true)} aria-haspopup="dialog">
        {t("Reset demo")}
      </Button>
      <Modal
        open={open}
        onClose={() => {
          if (!pending) setOpen(false);
        }}
        title={t("Reset the demo?")}
        width={480}
        footer={
          <>
            {/* Focus starts on the safe choice. */}
            <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending} autoFocus>
              {t("Cancel")}
            </Button>
            <Button variant="danger" onClick={confirm} disabled={pending} aria-busy={pending || undefined}>
              {pending ? t("Resetting…") : t("Reset demo")}
            </Button>
          </>
        }
      >
        <p className="m-0">
          {t(
            "This deletes every work order created in the app, with its notes and progress, and restores the seeded work orders. It changes the demo for everyone viewing it.",
          )}
        </p>
      </Modal>
    </>
  );
}
