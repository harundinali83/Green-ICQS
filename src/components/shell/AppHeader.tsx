import Link from "next/link";
import { Suspense } from "react";
import { useI18n } from "#i18n";
import { can, getRole } from "@/server/auth";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { MainNav, NavLinks } from "./MainNav";
import { ResetDemoButton } from "./ResetDemoButton";
import { RoleSwitcher } from "./RoleSwitcher";

// The app header (GI-17). From `lg` it is a fixed sidebar, with the role
// switcher and Reset demo at its foot; below that, a bar at the top whose nav
// is a row of icon tabs. layout.tsx leaves room for the sidebar. It is not
// printed (GI-35). The language switch sits beside the product name, or under
// it in the sidebar (GI-37).
//
// Cache Components: the role comes from a cookie, a request-time read, so the
// part that needs it streams in behind its own <Suspense>. The nav reads the
// pathname, which can suspend on dynamic routes, so it has a boundary too.

export const PRODUCT_NAME = "ICQS Utility Savings Copilot";

export function AppHeader() {
  const { t } = useI18n();
  return (
    <header className="on-dark bg-header text-white print:hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-20 lg:w-64 lg:overflow-y-auto">
      <div className="flex flex-col gap-3 px-4 pt-3 pb-2 sm:px-8 lg:min-h-full lg:gap-8 lg:px-4 lg:py-6">
        <div className="flex items-center justify-between gap-3 lg:flex-col lg:items-stretch lg:gap-5">
          <Link href="/" className="flex min-w-0 items-center gap-3 text-white no-underline hover:text-white lg:px-2">
            <svg className="shrink-0" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-header-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" />
            </svg>
            <span className="flex flex-col leading-tight">
              <span className="font-display text-base leading-tight font-semibold">{PRODUCT_NAME}</span>
              <span className="text-xs text-header-muted">{t("MOHA · Demo with synthetic meter data")}</span>
            </span>
          </Link>
          <LanguageSwitcher />
        </div>
        <Suspense fallback={<NavLinks current={null} />}>
          <MainNav />
        </Suspense>
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2 border-t border-header-active pt-2 sm:items-center lg:mt-auto lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-3 lg:px-2 lg:pt-5">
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
  const { t } = useI18n();
  return (
    <span className="flex flex-col gap-1 text-[13px] text-header-muted sm:flex-row sm:items-center sm:gap-2 lg:flex-col lg:items-stretch lg:gap-1.5">
      {t("Viewing as")}
      <span aria-hidden="true" className="inline-block h-11 w-44 rounded-control bg-header-active lg:w-full" />
    </span>
  );
}
