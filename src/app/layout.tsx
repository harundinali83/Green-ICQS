import type { Metadata } from "next";
import { ROLE_DISCLAIMER } from "@/server/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "Green ICQS",
  description:
    "Energy and water monitoring, anomaly detection and work orders for ICQS complexes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
        {/* GI-15 states the disclaimer; GI-17 restyles this as the app footer. */}
        <footer className="px-6 py-4 text-center text-sm">
          Demo build · synthetic data only · {ROLE_DISCLAIMER}
        </footer>
      </body>
    </html>
  );
}
