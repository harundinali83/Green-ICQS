"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useI18n } from "#i18n";

// Toasts (GI-17). The provider sits in the root layout, which stays mounted
// across client navigations, so a toast shown just before router.push() is
// still there on the next page ("WO-031 created", GI-22).
//
// Success and info toasts close themselves after a few seconds, but wait
// while the pointer or focus is on them; errors stay until closed. Both
// live regions are always in the page, so screen readers announce new text.

export type ToastTone = "success" | "error" | "info";

export interface ToastInput {
  tone?: ToastTone;
  /** Bold first part, e.g. "WO-031 created". */
  title: string;
  message?: string;
}

interface Toast extends Required<Omit<ToastInput, "message">> {
  id: number;
  message?: string;
}

const AUTO_DISMISS_MS = 6000;

const ToastContext = createContext<((toast: ToastInput) => void) | null>(null);

/** `const showToast = useToast(); showToast({ title: "Demo reset" })`. */
export function useToast(): (toast: ToastInput) => void {
  const show = use(ToastContext);
  if (!show) throw new Error("useToast must be used inside <ToastProvider>");
  return show;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((all) => all.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((input: ToastInput) => {
    const toast: Toast = { id: nextId.current++, tone: input.tone ?? "success", title: input.title, message: input.message };
    // At most three on screen; the oldest goes first.
    setToasts((all) => [...all.slice(-2), toast]);
  }, []);

  const polite = toasts.filter((t) => t.tone !== "error");
  const urgent = toasts.filter((t) => t.tone === "error");

  return (
    <ToastContext value={show}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto sm:w-[400px]">
        <div role="status" aria-live="polite" className="flex w-full flex-col gap-2">
          {polite.map((t) => (
            <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
        <div role="alert" aria-live="assertive" className="flex w-full flex-col gap-2">
          {urgent.map((t) => (
            <ToastItem key={t.id} toast={t} onDismiss={dismiss} />
          ))}
        </div>
      </div>
    </ToastContext>
  );
}

const TONE_CLASSES: Record<ToastTone, string> = {
  success: "border-success-border bg-success-tint text-success-ink",
  error: "border-danger-border bg-danger-tint text-danger",
  info: "border-open-border bg-open-tint text-open",
};

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const { t } = useI18n();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (toast.tone === "error" || paused) return;
    const timer = setTimeout(() => onDismiss(toast.id), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast.id, toast.tone, paused, onDismiss]);

  const handlers = useMemo(
    () => ({
      onMouseEnter: () => setPaused(true),
      onMouseLeave: () => setPaused(false),
      onFocus: () => setPaused(true),
      onBlur: () => setPaused(false),
    }),
    [],
  );

  return (
    <div
      {...handlers}
      className={`pointer-events-auto flex w-full items-start gap-3 rounded-button border py-3 pr-2 pl-4 text-sm shadow-toast ${TONE_CLASSES[toast.tone]}`}
    >
      <ToneIcon tone={toast.tone} />
      <p className="m-0 flex-1 py-0.5">
        <strong>{toast.title}</strong>
        {toast.message ? <> {toast.message}</> : null}
      </p>
      <button
        type="button"
        aria-label={t("Dismiss notification")}
        onClick={() => onDismiss(toast.id)}
        className="-my-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control hover:bg-black/5"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}

function ToneIcon({ tone }: { tone: ToastTone }) {
  const path = tone === "success" ? "M20 6 9 17l-5-5" : tone === "error" ? "M12 8v5M12 16.5v.5M12 3l10 18H2z" : "M12 11v6M12 7v.5";
  return (
    <svg className="mt-0.5 shrink-0" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {tone === "info" ? <circle cx="12" cy="12" r="9" /> : null}
      <path d={path} />
    </svg>
  );
}
