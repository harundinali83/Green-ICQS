"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useI18n } from "#i18n";

// The main nav (GI-17). The current section is marked with aria-current="page"
// as well as the gold line under it (GI-38), so it does not rely on colour.

export const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/energy", label: "Energy & carbon" },
  { href: "/solar", label: "Solar" },
  { href: "/work-orders", label: "Work orders" },
  { href: "/report", label: "Report" },
] as const;

/**
 * Which nav item a path belongs to. Complex and anomaly pages sit under the
 * overview; "/work-orders/…" under Work orders.
 */
export function currentNavHref(pathname: string | null): (typeof NAV_ITEMS)[number]["href"] | null {
  if (!pathname) return null;
  if (pathname === "/work-orders" || pathname.startsWith("/work-orders/")) return "/work-orders";
  if (pathname === "/energy" || pathname.startsWith("/energy/")) return "/energy";
  if (pathname === "/solar" || pathname.startsWith("/solar/")) return "/solar";
  if (pathname === "/report" || pathname.startsWith("/report/")) return "/report";
  if (pathname === "/" || pathname.startsWith("/complexes/") || pathname.startsWith("/anomalies/")) return "/";
  return null;
}

const ICONS = {
  "/": <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z" />,
  "/energy": <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  "/solar": <path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />,
  "/work-orders": <path d="M9 4h6v3H9zM9 5H5v16h14V5h-4M8.5 14l2.5 2.5 4.5-5" />,
  "/report": <path d="M6 3h8l5 5v13H6zM14 3v5h5M9.5 13h6M9.5 17h6" />,
} as const satisfies Record<(typeof NAV_ITEMS)[number]["href"], ReactNode>;

/** Icon over label on a narrow screen; a plain row of names from `lg`. */
const LINK =
  "relative flex min-h-14 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-center text-[11px] sm:text-xs " +
  "leading-tight text-white no-underline transition-colors hover:bg-header hover:text-white " +
  "after:absolute after:inset-x-2 after:bottom-0 after:h-1 after:origin-left after:bg-header-accent after:transition-transform after:duration-300 " +
  "lg:min-h-16 lg:px-2.5 lg:font-display lg:text-base xl:px-3 xl:text-[17px] lg:whitespace-nowrap";

/** The nav with `current` marked; `NavLinks current={null}` is the loading fallback. */
export function NavLinks({ current }: { current: string | null }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("Main")} className="grid grid-cols-5 gap-1 lg:flex">
      {NAV_ITEMS.map((item) => {
        const active = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`${LINK} ${active ? "font-semibold after:scale-x-100" : "font-medium after:scale-x-0 hover:after:scale-x-100"}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 lg:hidden">
              {ICONS[item.href]}
            </svg>
            {t(item.label)}
          </Link>
        );
      })}
    </nav>
  );
}

export function MainNav() {
  return <NavLinks current={currentNavHref(usePathname())} />;
}
