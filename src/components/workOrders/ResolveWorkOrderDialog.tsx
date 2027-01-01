"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { useI18n } from "#i18n";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ROOT_CAUSE_LABELS, RootCauseSchema, type MeterUnit } from "@/domain/enums";
import { formatQuantity, formatRM, formatTco2e } from "@/domain/format";
import { kgToTonnes } from "@/domain/savings";
import type { SavingsEstimate, WorkOrderResolution } from "@/domain/types";
import { RECOVERY_TOLERANCE, RECOVERY_WINDOW_HOURS, type RecoveryCheck } from "@/domain/workOrder";
import { EN, type I18n } from "@/i18n/translator";
import { resolveWorkOrder } from "@/server/actions/workOrders";
import type { SavingsPreview } from "@/server/workOrders";

// The mark resolved dialog (GI-25), as mockup/resolve-work-order.html, on the
// work-order screen at `/work-orders/[id]?resolve=1`. The page only renders it
// for an In progress order and a role that may resolve; the server action
// checks again and its field errors show beside each field.
//
// The recovery check (`verifyRecovery`, last 6 complete hours within 10% of
// baseline) prefills the "verified" tick. When it fails or cannot tell, the
// dialog says so, leaves the tick off and the button reads "Resolve anyway":
// the check informs, it never blocks (ARCHITECTURE.md §5).
//
// The savings shown are the server's preview; on success the toast repeats the
// figures the server stored, which come from the same calculation.

export interface ResolveWorkOrderDialogProps {
  workOrderId: string;
  /** "WO-031" */
  label: string;
  /** "Fix AHU-3 overconsumption · BSI Johor" */
  subtitle: string;
  /** "AHU-3": the equipment the recovery check is about. */
  meterName: string;
  unit: MeterUnit;
  /** Today (YYYY-MM-DD, demo clock): the default and latest resolved date. */
  today: string;
  /** `estimate` (with its recovery check) or `unavailable`. */
  savings: SavingsPreview;
  /** The work-order screen without the dialog. */
  closeHref: string;
}

type Errors = Record<string, string[]>;

/** Field errors the form has a field for; anything else is shown above the form. */
const FIELDS = ["summary", "resolvedOn", "rootCause"] as const;

const ROOT_CAUSES = RootCauseSchema.options;

const TOLERANCE_PERCENT = Math.round(RECOVERY_TOLERANCE * 100);

/** What the recovery check found, as the dialog words it; null when it passed. */
export function recoveryWarning(recovery: RecoveryCheck | null, meterName: string, { t }: I18n = EN): string | null {
  if (recovery?.status === "recovered") return null;
  if (recovery?.status === "not-recovered") {
    const over = recovery.hours.filter((h) => h.observed !== null && h.expected !== null && !h.withinTolerance).length;
    return t("Verification failed: {meter} was more than {percent}% above baseline in {n} of the last {hours} hours.", {
      meter: meterName,
      percent: TOLERANCE_PERCENT,
      n: over,
      hours: RECOVERY_WINDOW_HOURS,
    });
  }
  return t(
    "Verification could not be completed: {meter} has missing readings or no baseline in the last {hours} hours.",
    { meter: meterName, hours: RECOVERY_WINDOW_HOURS },
  );
}

/** "RM 25,061 · 55,200 kWh · 40.8 tCO₂e"; water: "RM 1,234 · 660 m³". */
export function savingsSummary(
  savings: Pick<SavingsEstimate, "savedRM" | "avoidedKWh" | "avoidedM3" | "avoidedKgCO2e">,
  unit: MeterUnit,
): string {
  if (unit === "m3") return `${formatRM(savings.savedRM)} · ${formatQuantity(savings.avoidedM3, "m3")}`;
  return [
    formatRM(savings.savedRM),
    formatQuantity(savings.avoidedKWh, "kWh"),
    formatTco2e(kgToTonnes(savings.avoidedKgCO2e)),
  ].join(" · ");
}

function Figure({ value, caption }: { value: string; caption: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-[24px] font-semibold text-success">{value}</span>
      <span className="text-[13px] text-success-ink">{caption}</span>
    </div>
  );
}

function SavingsSection({ savings, unit }: { savings: SavingsPreview; unit: MeterUnit }) {
  const { t, tx } = useI18n();
  return (
    <section
      aria-label={t("Savings estimate")}
      className="flex flex-col gap-3 rounded-card border border-success-border bg-success-tint px-[18px] py-4 text-success-ink"
    >
      <span className="text-sm font-semibold text-success">{t("Estimated savings recorded with this work order")}</span>
      {savings.kind === "estimate" ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Figure value={formatRM(savings.estimate.savedRM)} caption={t("cost avoided")} />
            {unit === "m3" ? (
              <Figure value={formatQuantity(savings.estimate.avoidedM3, "m3")} caption={t("water avoided")} />
            ) : (
              <>
                <Figure value={formatQuantity(savings.estimate.avoidedKWh, "kWh")} caption={t("energy avoided")} />
                <Figure value={formatTco2e(kgToTonnes(savings.estimate.avoidedKgCO2e))} caption={t("CO₂e avoided")} />
              </>
            )}
          </div>
          {savings.estimate.assumptions.length > 0 ? (
            <details className="text-[13px]">
              <summary className="min-h-6 cursor-pointer font-semibold">{t("How this is calculated")}</summary>
              <ul className="m-0 mt-2 flex flex-col gap-0.5 pl-[18px]">
                {savings.estimate.assumptions.map((a) => (
                  <li key={a}>{tx(a)}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : savings.kind === "unavailable" ? (
        <p className="m-0 text-sm">{tx(savings.reason)}</p>
      ) : null}
    </section>
  );
}

export function ResolveWorkOrderDialog({
  workOrderId,
  label,
  subtitle,
  meterName,
  unit,
  today,
  savings,
  closeHref,
}: ResolveWorkOrderDialogProps) {
  const i18n = useI18n();
  const { t, tx } = i18n;
  const router = useRouter();
  const showToast = useToast();
  const formId = useId();
  const warningId = useId();
  const [pending, startTransition] = useTransition();

  const recovery = savings.kind === "estimate" ? savings.recovery : null;
  const warning = recoveryWarning(recovery, meterName, i18n);
  const canSubmit = savings.kind === "estimate";

  const [summary, setSummary] = useState("");
  const [resolvedOn, setResolvedOn] = useState(today);
  const [rootCause, setRootCause] = useState("");
  const [verified, setVerified] = useState(warning === null);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    router.replace(closeHref, { scroll: false });
  }

  function resolved(resolution: WorkOrderResolution) {
    showToast({
      title: t("{label} resolved", { label }),
      message: t("{savings} recorded", { savings: savingsSummary(resolution, unit) }),
    });
    router.replace(closeHref, { scroll: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    startTransition(async () => {
      const result = await resolveWorkOrder({ workOrderId, summary, resolvedOn, rootCause, verified });
      if (result.ok) {
        resolved(result.data.resolution);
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

  const submitLabel = pending ? t("Resolving…") : warning ? t("Resolve anyway") : t("Mark resolved");

  return (
    <Modal
      open
      onClose={close}
      title={t("Mark {label} resolved", { label })}
      description={subtitle}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={pending}>
            {t("Cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={pending || !canSubmit}
            aria-busy={pending || undefined}
            aria-describedby={warning ? warningId : undefined}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError ? (
          <p role="alert" className="m-0 rounded-control border border-danger-border bg-danger-tint px-3 py-2.5 text-sm text-danger">
            {formError}
          </p>
        ) : null}

        <TextAreaField
          label={t("What was done")}
          name="summary"
          rows={3}
          placeholder={t("Replaced pre-filters, recalibrated the VSD and returned it to BMS control…")}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          error={errors.summary}
          maxLength={2000}
          required
          data-autofocus
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("Resolved on")}
            name="resolvedOn"
            type="date"
            value={resolvedOn}
            max={today}
            onChange={(e) => setResolvedOn(e.target.value)}
            error={errors.resolvedOn}
            required
          />
          <SelectField
            label={t("Root cause")}
            name="rootCause"
            value={rootCause}
            onChange={(e) => setRootCause(e.target.value)}
            error={errors.rootCause}
            required
          >
            <option value="">{t("Choose a root cause…")}</option>
            {ROOT_CAUSES.map((cause) => (
              <option key={cause} value={cause}>
                {t(ROOT_CAUSE_LABELS[cause])}
              </option>
            ))}
          </SelectField>
        </div>

        {warning ? (
          <p id={warningId} className="m-0 rounded-control border border-warning-border bg-high-tint px-3 py-2.5 text-sm text-warning">
            {warning}{" "}
            {t("You can still resolve it: it will be recorded as not verified unless you tick the box below.")}
          </p>
        ) : null}

        <CheckboxField
          name="verified"
          checked={verified}
          onChange={(e) => setVerified(e.target.checked)}
          label={t("{meter} consumption is back within {percent}% of baseline (checked against the last {hours} hours)", {
            meter: meterName,
            percent: TOLERANCE_PERCENT,
            hours: RECOVERY_WINDOW_HOURS,
          })}
        />

        <SavingsSection savings={savings} unit={unit} />
      </form>
    </Modal>
  );
}
