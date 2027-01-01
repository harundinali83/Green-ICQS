"use client";

import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { useI18n } from "#i18n";
import type { Locale } from "@/domain/locale";
import { setLocale } from "@/server/actions/locale";
import { useToast } from "../ui/Toast";

// English or Bahasa Malaysia (GI-37). The choice goes in a cookie and the
// viewer stays on the same page, with its filters. Each name is written in its
// own language, so either reader finds theirs; the top bar has room only for
// the short form.

const LANGUAGES = [
  { locale: "en", short: "EN", name: "English" },
  { locale: "ms", short: "BM", name: "Bahasa Malaysia" },
] as const satisfies readonly { locale: Locale; short: string; name: string }[];

export function LanguageSwitcher() {
  const { locale, t, tx } = useI18n();
  const router = useRouter();
  const showToast = useToast();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(locale);

  function choose(next: Locale) {
    if (next === shown) return;
    startTransition(async () => {
      setShown(next);
      const result = await setLocale(next);
      // Every page's text changed, so none may come from the router cache.
      if (result.ok) router.refresh();
      else showToast({ tone: "error", title: t("Could not switch language."), message: tx(result.message) });
    });
  }

  return (
    <div
      role="group"
      aria-label={t("Language")}
      aria-busy={pending || undefined}
      className="flex shrink-0 gap-1 rounded-control border border-header-border p-0.5"
    >
      {LANGUAGES.map(({ locale: value, short, name }) => {
        const selected = value === shown;
        return (
          <button
            key={value}
            type="button"
            lang={value}
            aria-pressed={selected}
            aria-label={`${short} – ${name}`}
            onClick={() => choose(value)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-2 text-[13px] whitespace-nowrap transition-colors lg:flex-auto ${
              selected ? "bg-white font-semibold text-header" : "text-header-text hover:bg-header-active hover:text-white"
            }`}
          >
            <span className="lg:hidden">{short}</span>
            <span className="hidden lg:inline">{name}</span>
          </button>
        );
      })}
    </div>
  );
}
