"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useI18n } from "#i18n";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import type { WorkOrderStep } from "@/domain/types";
import { stepProgress } from "@/domain/workOrderActivity";
import { EN, type I18n } from "@/i18n/translator";
import { toggleStep } from "@/server/actions/workOrders";

// "Recommended steps" on the work-order screen (GI-24), as mockup/work-order.html:
// progress, then each step with its done time and note. Ticking or unticking
// a step saves it at once; after a tick an optional note field opens under
// the step ("what did you find?"). The page updates in place: the step and
// the progress change as soon as the action answers, and the action's
// revalidation brings the server's copy, which replaces the local one.
// A resolved order, or a role that may not change anything, sees the steps
// without checkboxes.


export interface WorkOrderChecklistProps {
  workOrderId: string;
  steps: readonly WorkOrderStep[];
  /** Resolved, or the Reviewer: no checkboxes and no note fields. */
  readOnly: boolean;
}

/** "Done 2 Dec, 09:55 · pre-filters heavily loaded, replaced". */
export function stepDetail(
  step: Pick<WorkOrderStep, "doneAt" | "note">,
  { t, txTyped, formatShortDateTime }: I18n = EN,
): string | null {
  const parts = [
    step.doneAt ? t("Done {time}", { time: formatShortDateTime(step.doneAt) }) : null,
    step.note ? txTyped(step.note) : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function WorkOrderChecklist({ workOrderId, steps, readOnly }: WorkOrderChecklistProps) {
  const i18n = useI18n();
  const { t, tx } = i18n;
  const showToast = useToast();
  const headingId = useId();
  const [pending, startTransition] = useTransition();
  // The server's steps, with this viewer's saved changes on top until the
  // revalidated page brings new props (React's "adjust state on prop change").
  const [fromServer, setFromServer] = useState(steps);
  const [current, setCurrent] = useState(steps);
  if (fromServer !== steps) {
    setFromServer(steps);
    setCurrent(steps);
  }
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteError, setNoteError] = useState<string[] | undefined>(undefined);

  const progress = stepProgress(current);
  const progressLabel = tx(progress.label);
  const percent = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);

  function save(step: WorkOrderStep, done: boolean, note?: string, after?: () => void) {
    setBusyStep(step.id);
    startTransition(async () => {
      const result = await toggleStep({ workOrderId, stepId: step.id, done, ...(note !== undefined ? { note } : {}) });
      setBusyStep(null);
      if (result.ok) {
        setCurrent((all) => all.map((s) => (s.id === result.data.step.id ? result.data.step : s)));
        after?.();
        return;
      }
      const fieldErrors = "fieldErrors" in result ? result.fieldErrors : undefined;
      if (note !== undefined && fieldErrors?.note) {
        setNoteError(fieldErrors.note);
        return;
      }
      showToast({ tone: "error", title: t("The step was not saved"), message: tx(result.message) });
    });
  }

  function tick(step: WorkOrderStep, done: boolean) {
    setNoteError(undefined);
    save(step, done, undefined, () => {
      if (done) {
        setNoteFor(step.id);
        setNoteDraft(step.note ?? "");
      } else if (noteFor === step.id) {
        setNoteFor(null);
      }
    });
  }

  function saveNote(event: FormEvent<HTMLFormElement>, step: WorkOrderStep) {
    event.preventDefault();
    setNoteError(undefined);
    save(step, step.doneAt !== null, noteDraft, () => setNoteFor(null));
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-card border border-border bg-surface px-6 py-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="m-0 text-lg">
          {t("Recommended steps")}
        </h2>
        <span className="text-[13px] text-muted" aria-live="polite">
          {progressLabel}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t("Steps done")}
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
        aria-valuetext={progressLabel}
        className="h-1.5 overflow-hidden rounded-[3px] bg-divider"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>

      {current.length === 0 ? (
        <p className="m-0 py-3 text-sm text-muted">{t("This work order has no steps.")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {current.map((step, i) => {
            const done = step.doneAt !== null;
            const detail = stepDetail(step, i18n);
            const last = i === current.length - 1;
            const text = (
              <span>
                <span className={done ? "text-muted line-through" : undefined}>{tx(step.text)}</span>
                {detail ? <span className="block text-[13px] text-muted">{detail}</span> : null}
              </span>
            );
            return (
              <li key={step.id} className={`flex flex-col gap-2 py-3 ${last ? "" : "border-b border-divider"}`}>
                {readOnly ? (
                  <div className="flex items-start gap-3 text-[15px]">
                    <span aria-hidden="true" className={`mt-0.5 w-5 shrink-0 text-center ${done ? "text-success" : "text-muted"}`}>
                      {done ? "✓" : "○"}
                    </span>
                    <span className="sr-only">{done ? t("Done:") : t("Not done:")} </span>
                    {text}
                  </div>
                ) : (
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px]">
                    <input
                      type="checkbox"
                      checked={done}
                      disabled={pending}
                      aria-busy={busyStep === step.id || undefined}
                      onChange={(e) => tick(step, e.target.checked)}
                      className="mt-0.5 size-5 shrink-0 accent-primary"
                    />
                    {text}
                  </label>
                )}
                {!readOnly && noteFor === step.id ? (
                  <form onSubmit={(e) => saveNote(e, step)} className="ml-8 flex flex-col gap-2" noValidate>
                    <TextField
                      label={t("Note on this step")}
                      optional
                      name="note"
                      value={noteDraft}
                      placeholder={t("What did you find or do?")}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      error={noteError}
                      autoFocus
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" variant="secondary" disabled={pending}>
                        {t("Save note")}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setNoteFor(null);
                          setNoteError(undefined);
                        }}
                        disabled={pending}
                      >
                        {t("Skip")}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
