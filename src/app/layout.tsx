import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { AppFooter } from "@/components/shell/AppFooter";
import { AppHeader, PRODUCT_NAME } from "@/components/shell/AppHeader";
import { ToastProvider } from "@/components/ui/Toast";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { getI18n } from "@/server/locale";
import "./globals.css";

// The app shell (GI-17): header, main and footer around every page. Fonts are
// self-hosted by next/font, so the browser never calls Google.
//
// Cache Components: the language (GI-37) is in a cookie and sets <html lang>
// and every word on the page, so the shell renders at request time. `instant =
// false` tells Next that is intended. Pages still stream in behind <Suspense>.

export const instant = false;

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: PRODUCT_NAME, template: `%s · ${PRODUCT_NAME}` },
    description: t("Energy and water monitoring, anomaly detection and work orders for Bangunan Sultan Iskandar."),
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale} className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col lg:pl-64 print:pl-0">
        <a
          href="#main"
          className="sr-only z-50 rounded-control bg-surface px-4 py-3 font-semibold focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
        >
          {t("Skip to main content")}
        </a>
        <LocaleProvider locale={locale}>
          <ToastProvider>
            <AppHeader />
            <main
              id="main"
              tabIndex={-1}
              className="mx-auto flex w-full max-w-content flex-1 flex-col gap-7 px-4 py-6 outline-none sm:px-8 sm:py-8"
            >
              {children}
            </main>
            <AppFooter />
          </ToastProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
