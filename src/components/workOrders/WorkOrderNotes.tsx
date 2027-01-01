"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useI18n } from "#i18n";
import { Button } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import type { ActivityItem } from "@/domain/workOrderActivity";
import { addNote } from "@/server/actions/workOrders";

// "Notes & activity" on the work-order screen (GI-24): notes and status
// changes, newest first, and an "Add a note" form. A saved note shows at the
// top at once; the action's revalidation then brings the server's feed, which
// replaces the local one. The author is the viewer's role (the form has only
// the text box, as the mockup). A resolved order, or a role that may not
// change anything, sees the feed without the form.

export interface WorkOrderNotesProps {
  workOrderId: string;
  activity: readonly ActivityItem[];
  /** Resolved, or the Reviewer: no form. */
  readOnly: boolean;
}

export function WorkOrderNotes({ workOrderId, activity, readOnly }: WorkOrderNotesProps) {
  const { t, tx, txTyped, formatShortDateTime } = useI18n();
  const showToast = useToast();
  const headingId = useId();
  const [pending, startTransition] = useTransition();
  const [fromServer, setFromServer] = useState(activity);
  const [items, setItems] = useState(activity);
  if (fromServer !== activity) {
    setFromServer(activity);
    setItems(activity);
  }
  const [text, setText] = useState("");
  const [error, setError] = useState<string[] | undefined>(undefined);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const result = await addNote({ workOrderId, text });
      if (result.ok) {
        const note = result.data;
        setItems((all) => [
          { kind: "note", id: note.id, author: note.author, text: note.text, at: note.createdAt },
          ...all.filter((item) => item.id !== note.id),
        ]);
        setText("");
        return;
      }
      const fieldErrors = "fieldErrors" in result ? result.fieldErrors : undefined;
      if (fieldErrors?.text) setError(fieldErrors.text);
      else showToast({ tone: "error", title: t("The note was not added"), message: tx(result.message) });
    });
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3.5 rounded-card border border-border bg-surface px-6 py-5"
    >
      <h2 id={headingId} className="m-0 text-lg">
        {t("Notes & activity")}
      </h2>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-muted">{t("No notes yet.")}</p>
      ) : (
        <ul aria-live="polite" className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="flex flex-col gap-0.5">
              <span className="font-semibold">
                {txTyped(item.author)} <span className="font-normal text-muted">· {formatShortDateTime(item.at)}</span>
              </span>
              <span className={item.kind === "status" ? "text-ink-soft" : undefined}>{item.kind === "status" ? tx(item.text) : txTyped(item.text)}</span>
            </li>
          ))}
        </ul>
      )}
      {readOnly ? null : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <TextAreaField
            label={t("Add a note")}
            name="text"
            rows={3}
            placeholder={t("What did you find or do?")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            error={error}
            maxLength={2000}
          />
          <div>
            <Button type="submit" variant="secondary" disabled={pending} aria-busy={pending || undefined}>
              {pending ? t("Adding…") : t("Add note")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
