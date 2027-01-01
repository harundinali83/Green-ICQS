import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { useI18n } from "#i18n";
import crest from "@/assets/moha-crest.png";
import { can, getRole } from "@/server/auth";
import { MotionToggle } from "../motion/MotionToggle";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { MainNav, NavLinks } from "./MainNav";
import { ResetDemoButton } from "./ResetDemoButton";
import { RoleSwitcher } from "./RoleSwitcher";

// The app header (GI-17), laid out like the ministry's own website (GI-38): a
// band with the crest and the ministry's name, then the brighter nav band with
// a gold line under the current page. From `lg` the crest band scrolls away and
// the nav band stays; `lg:-top-24` is the crest band's height. It is not
// printed (GI-35).
//
// Cache Components: the role comes from a cookie, a request-time read, so the
// part that needs it streams in behind its own <Suspense>. The nav reads the
// pathname, which can suspend on dynamic routes, so it has a boundary too.

/** The main title, and the line that says what it is. */
export const PRODUCT_NAME = "GreenICQS";
export const PRODUCT_TAGLINE = "ICQS Utility Savings Copilot";

const ROW = "mx-auto flex w-full max-w-content px-4 sm:px-8";

export function AppHeader() {
  const { t } = useI18n();
  return (
    <header className="on-dark z-20 scheme-dark text-white shadow-[0_6px_20px_rgb(18_63_139/0.22)] print:hidden lg:sticky lg:-top-24">
      <div className="bg-header">
        <div className={`${ROW} flex-col justify-between gap-3 py-3 lg:h-24 lg:flex-row lg:items-center lg:py-0`}>
          <MinistryName />
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2 sm:items-center lg:flex-nowrap">
            <Suspense fallback={<HeaderControlsFallback />}>
              <HeaderControls />
            </Suspense>
          </div>
        </div>
      </div>
      <div className="bg-nav">
        <div className={`${ROW} flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-2 lg:flex-nowrap lg:pt-0`}>
          <Link href="/" className="flex min-h-11 min-w-0 flex-1 flex-col justify-center leading-tight text-white no-underline hover:text-white xl:flex-row xl:items-center xl:justify-start xl:gap-3">
            <span className="flex items-center gap-2">
              <span className="font-display text-2xl leading-none font-bold xl:text-[28px]">{PRODUCT_NAME}</span>
              {/* Stands in for the longer notice below, which has no room from 1024 to 1279 px. */}
              <span className="hidden rounded-full border border-header-text px-2 py-0.5 text-xs leading-none whitespace-nowrap text-white lg:max-xl:inline">
                {t("Demo · synthetic data")}
              </span>
            </span>
            <span className="mt-1 flex min-w-0 flex-col xl:mt-0 xl:border-l xl:border-header-border xl:pl-3">
              <span className="font-display text-sm leading-tight font-semibold">{PRODUCT_TAGLINE}</span>
              <span className="text-xs text-header-text lg:max-xl:hidden">{t("MOHA · Demo with synthetic meter data")}</span>
            </span>
          </Link>
          <div className="order-last w-full lg:order-none lg:w-auto">
            <Suspense fallback={<NavLinks current={null} />}>
              <MainNav />
            </Suspense>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <MotionToggle />
          </div>
        </div>
      </div>
    </header>
  );
}

/** The crest and the ministry's name, in both languages whatever the app's language is. */
function MinistryName() {
  return (
    <div className="flex items-center gap-3 sm:gap-4">
      {/* Twice the shown size, so it stays sharp without loading the full picture. */}
      <Image src={crest} alt="" width={176} height={136} priority className="h-12 w-auto shrink-0 sm:h-[68px]" />
      <p className="m-0 flex flex-col font-display leading-tight">
        <span lang="ms" className="text-base font-bold tracking-[0.01em] uppercase sm:text-xl">
          Kementerian Dalam Negeri
        </span>
        <span lang="en" className="text-base font-bold tracking-[0.01em] uppercase sm:text-xl">
          Ministry of Home Affairs
        </span>
        <span lang="ms" className="mt-1 hidden border-t border-header-border pt-1 text-[13px] text-header-text sm:block">
          Keselamatan. Tanggungjawab. Bersama
        </span>
      </p>
    </div>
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
    <span className="flex flex-col gap-1 text-[13px] text-header-muted sm:flex-row sm:items-center sm:gap-2">
      {t("Viewing as")}
      <span aria-hidden="true" className="inline-block h-11 w-44 rounded-control bg-header-active" />
    </span>
  );
}
