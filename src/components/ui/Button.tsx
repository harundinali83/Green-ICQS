import Link from "next/link";
import type { ComponentProps } from "react";

// Buttons (GI-17): every one is at least 44 px tall, the touch-target size
// the mockups use. `variant` picks the look; a link styled as a button is
// `ButtonLink`.

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost" | "on-dark" | "accent";

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-button px-[18px] py-2.5 text-[15px] " +
  "font-semibold no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover hover:text-white",
  secondary: "border border-field bg-surface font-medium text-ink hover:bg-page hover:text-ink",
  danger: "bg-danger-solid text-white hover:bg-danger-solid-hover hover:text-white",
  ghost: "font-medium text-ink-soft hover:bg-page hover:text-ink",
  // The header: white text on the ministry blue, outlined.
  "on-dark":
    "rounded-control border border-header-border bg-transparent px-3.5 text-sm font-normal text-white hover:bg-header-active hover:text-white",
  // The one main action on a dark panel (gold, GI-38).
  accent: "bg-header-accent text-header hover:bg-white hover:text-header",
};

export function buttonClasses(variant: ButtonVariant = "primary", extra = ""): string {
  return `${BASE} ${VARIANTS[variant]} ${extra}`.trim();
}

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button type={type} className={buttonClasses(variant, className)} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={buttonClasses(variant, className)} {...props} />;
}
