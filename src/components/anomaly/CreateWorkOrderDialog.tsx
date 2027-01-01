"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { useI18n } from "#i18n";
import { SeverityBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { SEVERITY_LABELS } from "@/components/ui/labels";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { Severity } from "@/domain/enums";
import type { Team } from "@/domain/types";
import { workOrderCreatedToast } from "@/domain/workOrderDraft";
import { createWorkOrder } from "@/server/actions/workOrders";

// The create work order dialog (GI-22), as mockup/create-work-order.html, on
// the anomaly screen at `/anomalies/[id]?create=1`. The page prefills it (title,
// due date, the playbook steps) and only renders it for roles that may create
// one; the server action checks again and its field errors show beside each
// field. Unticked steps are left out of the order. On success the viewer goes
// to the work orders list with a toast. Esc, Cancel and × go back to the
// anomaly; the <dialog> keeps focus inside while it is open.
//
// The prefilled title and steps are shown in the viewer's language but saved in
// English, so everyone else can still read the order in theirs (GI-37). A title
// the viewer edits is saved as typed.

/** Where the create button lands after a work order is made (GI-23). */
export const WORK_ORDERS_HREF = "/work-orders";

export interface CreateWorkOrderDialogProps {
  anomaly: { id: string; label: string; severity: Severity };
  /** "BSI Johor · AHU-3" */
  complexLabel: string;
  defaultTitle: string;
  defaultDueDate: string;
  /** Today (YYYY-MM-DD, demo clock): the earliest due date. */
  minDueDate: string;
  playbook: readonly string[];
  teams: readonly Team[];
  /** The anomaly screen without the dialog. */
  closeHref: string;
}

type Errors = Record<string, string[]>;

/** Field errors the form has a field for; anything else is shown above the form. */
const FIELDS = ["title", "assigneeTeamId", "dueDate", "steps", "notes"] as const;

export function CreateWorkOrderDialog({
  anomaly,
  complexLabel,
  defaultTitle,
  defaultDueDate,
  minDueDate,
  playbook,
  teams,
  closeHref,
}: CreateWorkOrderDialogProps) {
  const { t, tx, txTitle, rich } = useI18n();
  const router = useRouter();
  const showToast = useToast();
  const formId = useId();
  const stepsErrorId = useId();
  const [pending, startTransition] = useTransition();

  // Null until the viewer edits the title.
  const [editedTitle, setEditedTitle] = useState<string | null>(null);
  const shownDefaultTitle = txTitle(defaultTitle);
  const title = editedTitle ?? shownDefaultTitle;
  const [teamId, setTeamId] = useState("");
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [included, setIncluded] = useState<boolean[]>(() => playbook.map(() => true));
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    router.replace(closeHref, { scroll: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const steps = playbook.filter((_, i) => included[i]);
    startTransition(async () => {
      const result = await createWorkOrder({
        anomalyId: anomaly.id,
        // A title put back to the prefilled wording counts as not edited.
        title: title.trim() === shownDefaultTitle ? defaultTitle : title,
        assigneeTeamId: teamId,
        dueDate,
        steps,
        notes,
      });
      if (result.ok) {
        const team = teams.find((option) => option.id === teamId);
        const toast = workOrderCreatedToast({
          workOrderLabel: result.data.label,
          anomalyLabel: anomaly.label,
          teamName: team?.name ?? "the team",
        });
        showToast({ title: tx(toast.title), message: tx(toast.message) });
        router.push(WORK_ORDERS_HREF);
        return;
      }
      const fieldErrors: Errors = "fieldErrors" in result && result.fieldErrors ? result.fieldErrors : {};
      setErrors(fieldErrors);
      const hasFieldError = FIELDS.some((f) => fieldErrors[f]?.length);
      const other = Object.entries(fieldErrors)
        .filter(([field]) => !(FIELDS as readonly string[]).includes(field))
        .flatMap(([, messages]) => messages);
      setFormError(hasFieldError && other.length === 0 ? null : [result.message, ...other].map(tx).join(" "));
    });
  }

  return (
    <Modal
      open
      onClose={close}
      title={t("Create work order")}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>
            {/* Underlined: a link in text must not rely on colour alone (GI-27). */}
            {rich("From anomaly {link} ·", {
              link: (
                <Link href={closeHref} className="underline">
                  {anomaly.label}
                </Link>
              ),
            })}
          </span>
          <SeverityBadge severity={anomaly.severity} />
        </span>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <span className="text-[13px] text-muted">
            {rich("The work order starts as {status}.", {
              status: <strong className="text-open">{t("Open")}</strong>,
            })}
          </span>
          <div className="flex gap-2.5">
            <Button variant="secondary" onClick={close} disabled={pending}>
              {t("Cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={pending} aria-busy={pending || undefined}>
              {pending ? t("Creating…") : t("Create work order")}
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError ? (
          <p role="alert" className="m-0 rounded-control border border-danger-border bg-danger-tint px-3 py-2.5 text-sm text-danger">
            {formError}
          </p>
        ) : null}

        <TextField
          label={t("Title")}
          name="title"
          value={title}
          onChange={(e) => setEditedTitle(e.target.value)}
          error={errors.title}
          maxLength={200}
          required
          data-autofocus
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label={t("Complex")} name="complex" value={complexLabel} readOnly />
          <TextField label={t("Severity")} name="severity" value={t(SEVERITY_LABELS[anomaly.severity])} readOnly />
          <SelectField
            label={t("Assign to")}
            name="assigneeTeamId"
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            error={errors.assigneeTeamId}
            required
          >
            <option value="">{t("Choose a team…")}</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {tx(team.name)}
              </option>
            ))}
          </SelectField>
          <TextField
            label={t("Due date")}
            name="dueDate"
            type="date"
            value={dueDate}
            min={minDueDate}
            onChange={(e) => setDueDate(e.target.value)}
            error={errors.dueDate}
            required
          />
        </div>

        <fieldset
          aria-describedby={errors.steps ? stepsErrorId : undefined}
          aria-invalid={errors.steps ? true : undefined}
          className={`m-0 flex flex-col gap-1 rounded-button border px-4 pt-3 pb-3.5 ${
            errors.steps ? "border-danger" : "border-border"
          }`}
        >
          <legend className="px-1.5 text-sm font-semibold">{t("Recommended steps (from the rule playbook)")}</legend>
          {playbook.map((step, i) => (
            <CheckboxField
              key={step}
              label={tx(step)}
              name="steps"
              value={step}
              checked={included[i]}
              onChange={(e) => {
                const checked = e.target.checked;
                setIncluded((all) => all.map((v, j) => (j === i ? checked : v)));
              }}
            />
          ))}
          {errors.steps ? (
            <p id={stepsErrorId} className="m-0 text-[13px] font-medium text-danger">
              {errors.steps.map(tx).join(" ")}
            </p>
          ) : null}
        </fieldset>

        <TextAreaField
          label={t("Notes for the team")}
          optional
          name="notes"
          rows={2}
          placeholder={t("Access arrangements, safety notes…")}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          error={errors.notes}
        />
      </form>
    </Modal>
  );
}
