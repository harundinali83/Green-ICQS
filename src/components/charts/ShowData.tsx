import type { ReactNode } from "react";
import { useI18n } from "#i18n";

// The "Show data" fallback under every chart (GI-18, ARCHITECTURE.md section
// 13): a native <details>, closed by default, so it works without JavaScript
// and keyboard and screen-reader users get the toggle for free.

export function ShowData({ children, label }: { children: ReactNode; label?: string }) {
  const { t } = useI18n();
  return (
    <details className="group text-sm">
      <summary className="w-fit cursor-pointer rounded-control font-medium text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        {label ?? t("Show data")}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
