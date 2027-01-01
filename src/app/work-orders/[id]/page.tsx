import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { workOrderHref } from "@/components/complex/complexQuery";
import { ResolveWorkOrderDialog } from "@/components/workOrders/ResolveWorkOrderDialog";
import { WorkOrderDetail } from "@/components/workOrders/WorkOrderDetail";
import { localDate } from "@/domain/time";
import { can, getRole } from "@/server/auth";
import { getI18n } from "@/server/locale";
import { getWorkOrderDetail } from "@/server/workOrders";
import Loading from "../../loading";

// The work-order screen (GI-24), route `/work-orders/[id]`. The id is the
// order's display label ("WO-031", as every link uses) or its uuid; anything
// else is not found. The role decides whether the edit controls show (the
// Reviewer sees none); the server actions check again. `?resolve=1` opens the
// mark resolved dialog (GI-25) over it, for an In progress order and a role
// that may resolve; otherwise the screen shows as is.
//
// Cache Components: `params` and the role cookie are request data, so they
// are read inside <Suspense> and the page renders at request time.

async function WorkOrderView({ params, searchParams }: PageProps<"/work-orders/[id]">) {
  await connection();
  const [{ id }, query, role, { tx, txTitle }] = await Promise.all([params, searchParams, getRole(), getI18n()]);
  const detail = await getWorkOrderDetail(decodeURIComponentSafe(id));
  if (!detail) notFound();
  const { order, complex, meter, savings } = detail;
  const resolving = query.resolve === "1" && can(role, "resolveWorkOrder") && order.status === "InProgress";

  return (
    <>
      <WorkOrderDetail detail={detail} canEdit={can(role, "toggleStep")} />
      {resolving ? (
        <ResolveWorkOrderDialog
          workOrderId={order.id}
          label={order.label}
          subtitle={`${txTitle(order.title)} · ${complex.shortName}`}
          meterName={tx(meter.name)}
          unit={meter.unit}
          today={localDate(detail.now)}
          savings={savings}
          closeHref={workOrderHref(order.label)}
        />
      ) : null}
    </>
  );
}

/** A malformed escape is left as it is, so it is simply not found. */
function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function WorkOrderPage(props: PageProps<"/work-orders/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <WorkOrderView {...props} />
    </Suspense>
  );
}
