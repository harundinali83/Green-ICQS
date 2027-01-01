"use client";

import { useI18n } from "#i18n";
import { Button } from "@/components/ui/Button";

// "Print / save as PDF" on the report (GI-26): the browser's own print
// dialog, where "Save as PDF" is one of the printers. Hidden in the printout.

export function PrintButton() {
  const { t } = useI18n();
  return (
    <Button variant="secondary" className="print:hidden" onClick={() => window.print()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <path d="M6 14h12v8H6z" />
      </svg>
      {t("Print / save as PDF")}
    </Button>
  );
}
