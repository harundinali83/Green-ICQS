import Link from "next/link";
import { Suspense } from "react";
import { can, getRole } from "@/server/auth";
import { MainNav, NavLinks } from "./MainNav";
import { ResetDemoButton } from "./ResetDemoButton";
import { RoleSwitcher } from "./RoleSwitcher";

// The app header (GI-17), as in mockup/index.html. It wraps onto more rows
// on narrow screens instead of overflowing.
//
// Cache Components: the role comes from a cookie, a request-time read, so the
// part that needs it streams in behind its own <Suspense>; the logo and nav
// stay in the static shell. The nav reads the pathname, which can suspend on
// dynamic routes, so it has a boundary too.

export const PRODUCT_NAME = "ICQS Utility Savings Copilot";

export function AppHeader() {
  return (
    <header className="on-dark bg-header text-white">
      <div className="mx-auto flex max-w-content flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 text-white no-underline hover:text-white">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-header-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
          </svg>
          <span className="flex flex-col leading-tight">
            <span className="font-display text-[17px] font-semibold">{PRODUCT_NAME}</span>
            <span className="text-xs text-header-muted">MOHA · Demo with synthetic meter data</span>
          </span>
        </Link>
        <Suspense fallback={<NavLinks current={null} />}>
          <MainNav />
        </Suspense>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          <Suspense fallback={<HeaderControlsFallback />}>
            <HeaderControls />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

async function HeaderControls() {
  const role = await getRole();
  return (
    <>
      <RoleSwitcher role={role} />
      {can(role, "resetDemo") ? <ResetDemoButton /> : null}
    </>
  );
}

/** Keeps the header's height while the role streams in. */
function HeaderControlsFallback() {
  return (
    <span className="flex items-center gap-2 text-[13px] text-header-muted">
      Viewing as
      <span aria-hidden="true" className="inline-block h-11 w-44 rounded-control bg-header-active" />
    </span>
  );
}
