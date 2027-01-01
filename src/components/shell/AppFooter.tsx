import { useI18n } from "#i18n";
import { ROLE_DISCLAIMER } from "@/server/auth";

// The footer disclaimer (GI-17). The sentence about the role switcher comes
// from ROLE_DISCLAIMER (GI-15), so it is stated in one place.

export function AppFooter() {
  const { t, tx } = useI18n();
  return (
    <footer className="mx-auto w-full max-w-content px-4 pt-2 pb-8 text-xs text-muted sm:px-8">
      {t("Demo build · figures are for demonstration; meter readings, anomalies and work orders are synthetic")} ·{" "}
      {tx(ROLE_DISCLAIMER)}
    </footer>
  );
}
