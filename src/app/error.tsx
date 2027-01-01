"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useI18n } from "#i18n";
import { Button, buttonClasses } from "@/components/ui/Button";

// Shown when a page throws (GI-17), for example when a service cannot reach
// the database. In production Next hides server error messages, so the text
// is ours; `digest` matches the server log. "Try again" re-fetches the page.

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  useEffect(() => {
    console.error(error);
    heading.current?.focus();
  }, [error]);

  return (
    <div className="flex max-w-2xl flex-col gap-4 rounded-card border border-border bg-surface p-6 sm:p-8">
      <h1 ref={heading} tabIndex={-1} className="m-0 text-[28px] outline-none">
        {t("Something went wrong")}
      </h1>
      <p className="m-0">
        {t(
          "This page could not be loaded. The database may be waking up; that takes a few seconds. Try again, or go back to the overview.",
        )}
      </p>
      {digest ? <p className="m-0 text-[13px] text-muted">{t("Reference: {digest}", { digest })}</p> : null}
      <div className="flex flex-wrap gap-2.5">
        <Button onClick={() => retry()}>{t("Try again")}</Button>
        <Link href="/" className={buttonClasses("secondary")}>
          {t("Back to overview")}
        </Link>
      </div>
    </div>
  );
}
