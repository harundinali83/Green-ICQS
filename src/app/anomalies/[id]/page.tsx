import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AnomalyDetail } from "@/components/anomaly/AnomalyDetail";
import { CreateWorkOrderDialog } from "@/components/anomaly/CreateWorkOrderDialog";
import { anomalyHref } from "@/components/overview/PortfolioOverview";
import { localDate } from "@/domain/time";
import { defaultDueDate, workOrderTitle } from "@/domain/workOrderDraft";
import { can, getRole } from "@/server/auth";
import { getI18n } from "@/server/locale";
import { getAnomalyDetail } from "@/server/monitoring";
import { listTeams } from "@/server/workOrders";
import Loading from "../../loading";

// The anomaly detail screen (GI-21), route `/anomalies/[id]`. The id is the
// anomaly's id or its display label ("A-101"); either is found, anything else
// is not found. `?create=1` opens the create work order dialog (GI-22) over it,
// for roles that may create one and only while the anomaly has no work order.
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

async function AnomalyView({ params, searchParams }: PageProps<"/anomalies/[id]">) {
  await connection();
  const [{ id }, query, role, { tx }] = await Promise.all([params, searchParams, getRole(), getI18n()]);
  // Anomaly ids hold ":" and "+", which links percent-encode (`anomalyHref`).
  // Try the param as given, then decoded, so either form finds the anomaly.
  const decoded = safeDecode(id);
  const detail = (await getAnomalyDetail(id)) ?? (decoded !== id ? await getAnomalyDetail(decoded) : null);
  if (!detail) notFound();

  const canCreate = can(role, "createWorkOrder");
  const creating = query.create === "1" && canCreate && detail.workOrder === null;
  const teams = creating ? await listTeams() : [];
  const { anomaly, complex, meter } = detail;

  return (
    <>
      <AnomalyDetail detail={detail} canCreate={canCreate} />
      {creating ? (
        <CreateWorkOrderDialog
          anomaly={{ id: anomaly.id, label: anomaly.label, severity: anomaly.severity }}
          complexLabel={`${complex.shortName} · ${tx(meter.name)}`}
          defaultTitle={workOrderTitle({
            ruleId: detail.why.ruleId,
            meterName: meter.name,
            complexShortName: complex.shortName,
            location: meter.location,
          })}
          defaultDueDate={defaultDueDate(detail.now)}
          minDueDate={localDate(detail.now)}
          playbook={detail.playbook}
          teams={teams}
          closeHref={anomalyHref(anomaly.id)}
        />
      ) : null}
    </>
  );
}

export default function AnomalyPage(props: PageProps<"/anomalies/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <AnomalyView {...props} />
    </Suspense>
  );
}
