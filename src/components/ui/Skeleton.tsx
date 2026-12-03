// Loading placeholders (GI-17) for cards, tables and charts. They are
// decoration: the wrapping region says "Loading" once, via role="status".

function Block({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-divider ${className}`} />;
}

export function KpiSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
      <Block className="h-3.5 w-2/5" />
      <Block className="h-8 w-3/5" />
      <Block className="h-3.5 w-4/5" />
    </div>
  );
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <Block className="h-5 w-1/3" />
      {Array.from({ length: rows }, (_, i) => (
        <Block key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-6">
      <Block className="h-5 w-1/4" />
      <Block className="h-56 w-full" />
    </div>
  );
}

export { Block as SkeletonBlock };
