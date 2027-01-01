import Link from "next/link";
import { useI18n } from "#i18n";

// "Overview / BSI Johor / A-101" (GI-17). The last crumb is the current page:
// plain text with aria-current; the separators are hidden from screen readers.

export interface Crumb {
  label: string;
  /** Omit on the last crumb, the current page. */
  href?: string;
}

export function Breadcrumb({ items }: { items: readonly Crumb[] }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("Breadcrumb")} className="text-sm">
      <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0 text-muted">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${i}-${item.label}`} className="flex items-center gap-2">
              {item.href && !last ? (
                <Link href={item.href} className="font-medium">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={last ? "text-ink" : undefined}>
                  {item.label}
                </span>
              )}
              {last ? null : <span aria-hidden="true">/</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
