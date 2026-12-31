"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// The main nav (GI-17). The current section is marked with aria-current="page"
// as well as the lighter background, so it does not rely on colour.

export const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/energy", label: "Energy & carbon" },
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
  if (pathname === "/report" || pathname.startsWith("/report/")) return "/report";
  if (pathname === "/" || pathname.startsWith("/complexes/") || pathname.startsWith("/anomalies/")) return "/";
  return null;
}

const LINK =
  "inline-flex min-h-11 items-center rounded-control px-3.5 py-2.5 no-underline transition-colors hover:bg-header-active hover:text-white";

/** The nav with `current` marked; `NavLinks current={null}` is the loading fallback. */
export function NavLinks({ current }: { current: string | null }) {
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-1">
      {NAV_ITEMS.map((item) => {
        const active = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`${LINK} ${active ? "bg-header-active font-semibold text-white" : "font-medium text-header-text"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function MainNav() {
  return <NavLinks current={currentNavHref(usePathname())} />;
}
