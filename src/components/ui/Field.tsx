import { useId, type ComponentProps, type ReactNode } from "react";
import { useI18n } from "#i18n";

// Form fields (GI-17): a visible label, 44 px controls, a field border that
// meets 3:1 against the page, and errors tied to the control with
// aria-describedby so screen readers read them with the field. Error messages
// come from the domain and the server actions in English and are translated
// here (GI-37).

const CONTROL =
  "min-h-11 w-full rounded-control border border-field bg-surface px-3 py-2.5 text-[15px] font-normal text-ink " +
  "read-only:border-border read-only:bg-page read-only:text-ink-soft " +
  "aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-60";

interface FieldFrameProps {
  label: ReactNode;
  /** "(optional)" after the label. */
  optional?: boolean;
  hint?: ReactNode;
  /** One or more messages; the control is marked invalid when present. */
  error?: string | readonly string[];
  children: (control: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

function FieldFrame({ label, optional, hint, error, children }: FieldFrameProps) {
  const { t, tx } = useI18n();
  const id = useId();
  const messages = error === undefined ? [] : typeof error === "string" ? [error] : error;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = messages.length > 0 ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
        {optional ? <span className="font-normal text-muted"> {t("(optional)")}</span> : null}
      </label>
      {children({ id, describedBy, invalid: messages.length > 0 })}
      {hint ? (
        <p id={hintId} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
      {errorId ? (
        <p id={errorId} className="text-[13px] font-medium text-danger">
          {messages.map(tx).join(" ")}
        </p>
      ) : null}
    </div>
  );
}

type Common = Omit<FieldFrameProps, "children">;

export function TextField({ label, optional, hint, error, className = "", ...props }: Common & ComponentProps<"input">) {
  return (
    <FieldFrame label={label} optional={optional} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={`${CONTROL} ${className}`}
          {...props}
        />
      )}
    </FieldFrame>
  );
}

export function SelectField({ label, optional, hint, error, className = "", ...props }: Common & ComponentProps<"select">) {
  return (
    <FieldFrame label={label} optional={optional} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <select
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={`${CONTROL} ${className}`}
          {...props}
        />
      )}
    </FieldFrame>
  );
}

export function TextAreaField({
  label,
  optional,
  hint,
  error,
  className = "",
  ...props
}: Common & ComponentProps<"textarea">) {
  return (
    <FieldFrame label={label} optional={optional} hint={hint} error={error}>
      {({ id, describedBy, invalid }) => (
        <textarea
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          className={`${CONTROL} resize-y ${className}`}
          {...props}
        />
      )}
    </FieldFrame>
  );
}

/** A checkbox with its label to the right; the whole row is the 44 px target. */
export function CheckboxField({ label, className = "", ...props }: { label: ReactNode } & ComponentProps<"input">) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-start gap-2.5 py-2.5 text-sm ${className}`}>
      <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-primary" {...props} />
      <span>{label}</span>
    </label>
  );
}
