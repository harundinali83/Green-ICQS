import { useI18n } from "#i18n";
import { ChartSkeleton, KpiSkeleton, SkeletonBlock, TableSkeleton } from "@/components/ui/Skeleton";

// Shown while a page's data loads (GI-17): the rough shape of a screen, so
// the layout does not jump when the real content arrives.

export default function Loading() {
  const { t } = useI18n();
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-7">
      <span className="sr-only">{t("Loading…")}</span>
      <div className="flex flex-col gap-2">
        <SkeletonBlock className="h-9 w-72 max-w-full" />
        <SkeletonBlock className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-4">
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
        <KpiSkeleton />
      </div>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <TableSkeleton />
        <ChartSkeleton />
      </div>
    </div>
  );
}
