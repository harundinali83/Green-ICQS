"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useI18n } from "#i18n";

// The modal dialog (GI-17), on the browser's own <dialog>. showModal() makes
// the rest of the page inert, so focus stays inside; Esc closes it (the
// "cancel" event); focus goes back to whatever opened it. The look follows
// mockup/create-work-order.html: 16 px radius, header and footer rules.

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 640,
}: {
  open: boolean;
  /** Called on Esc, the close button, or a click on the backdrop. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Largest width in px; the dialog shrinks to the screen below it. */
  width?: number;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      // React's autoFocus runs before showModal(), which then moves focus to
      // the first control (the close button). `data-autofocus` picks it instead.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    // Next.js keeps a page it navigates away from mounted but hidden (React
    // <Activity>), which runs this cleanup. Without close() its dialog would
    // stay modal and leave the new page inert: after Create work order, the
    // work orders list could not be clicked (found by GI-27). If the page
    // shows again, the effect above reopens it.
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [open]);

  // Whatever closed it (Esc, close(), unmount), put focus back.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const restore = () => returnFocus.current?.focus();
    dialog.addEventListener("close", restore);
    return () => dialog.removeEventListener("close", restore);
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        // Esc: let the owner decide, so `open` stays the single source of truth.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> element itself.
        if (event.target === event.currentTarget) onClose();
      }}
      style={{ maxWidth: `min(${width}px, calc(100vw - 32px))` }}
      className="m-auto max-h-[calc(100vh-48px)] w-full overflow-auto rounded-dialog bg-surface p-0 text-ink shadow-dialog backdrop:bg-[#071a40]/55"
    >
      <div className="flex items-start justify-between gap-4 border-b border-divider px-7 pt-6 pb-4">
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="m-0 text-[22px]">
            {title}
          </h2>
          {description ? (
            <div id={descriptionId} className="text-sm text-muted">
              {description}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          aria-label={t("Close")}
          onClick={onClose}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-button text-ink-soft hover:bg-page"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {children ? <div className="flex flex-col gap-4 px-7 py-5">{children}</div> : null}
      {footer ? (
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-divider px-7 pt-4 pb-6">{footer}</div>
      ) : null}
    </dialog>
  );
}
