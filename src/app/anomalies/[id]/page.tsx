import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AnomalyDetail } from "@/components/anomaly/AnomalyDetail";
import { can, getRole } from "@/server/auth";
import { getAnomalyDetail } from "@/server/monitoring";
import Loading from "../../loading";

// The anomaly detail screen (GI-21), route `/anomalies/[id]`. The id is the
// anomaly's id or its display label ("A-101"); either is found, anything else
// is not found.
//
// Cache Components: `params` and the role cookie are request data, so they are
// read inside <Suspense> and the page renders at request time (`connection()`),
// as the complex screen does.

/** A malformed escape such as "%E0%A4%A" is left as it is, so it is simply not found. */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function AnomalyView({ params }: PageProps<"/anomalies/[id]">) {
  await connection();
  const [{ id }, role] = await Promise.all([params, getRole()]);
  // Anomaly ids hold ":" and "+", which links percent-encode (`anomalyHref`).
  // Try the param as given, then decoded, so either form finds the anomaly.
  const decoded = safeDecode(id);
  const detail = (await getAnomalyDetail(id)) ?? (decoded !== id ? await getAnomalyDetail(decoded) : null);
  if (!detail) notFound();

  return <AnomalyDetail detail={detail} canCreate={can(role, "createWorkOrder")} />;
}

export default function AnomalyPage(props: PageProps<"/anomalies/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <AnomalyView {...props} />
    </Suspense>
  );
}
