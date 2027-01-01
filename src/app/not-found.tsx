import Link from "next/link";
import { useI18n } from "#i18n";
import { buttonClasses } from "@/components/ui/Button";

// Shown for any unknown URL and wherever a page calls notFound() (GI-17):
// an unknown complex, anomaly or work order, such as /work-orders/WO-999.

export default function NotFound() {
  const { t } = useI18n();
  return (
    <div className="flex max-w-2xl flex-col gap-4 rounded-card border border-border bg-surface p-6 sm:p-8">
      <h1 className="m-0 text-[28px]">{t("Page not found")}</h1>
      <p className="m-0">
        {t(
          "There is no complex, anomaly or work order at this address. It may have been removed when the demo was reset, or the link may be mistyped.",
        )}
      </p>
      <div>
        <Link href="/" className={buttonClasses("primary")}>
          {t("Back to overview")}
        </Link>
      </div>
    </div>
  );
}
