import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { WorkOrderDetail } from "@/components/workOrders/WorkOrderDetail";
import { can, getRole } from "@/server/auth";
import { getWorkOrderDetail } from "@/server/workOrders";
import Loading from "../../loading";

// The work-order screen (GI-24), route `/work-orders/[id]`. The id is the
// order's display label ("WO-031", as every link uses) or its uuid; anything
// else is not found. The role decides whether the edit controls show (the
// Reviewer sees none); the server actions check again. `?resolve=1` is where
// the resolve dialog (GI-25) opens; until then it shows the screen as is.
//
// Cache Components: `params` and the role cookie are request data, so they
// are read inside <Suspense> and the page renders at request time.

async function WorkOrderView({ params }: PageProps<"/work-orders/[id]">) {
  await connection();
  const [{ id }, role] = await Promise.all([params, getRole()]);
  const detail = await getWorkOrderDetail(decodeURIComponentSafe(id));
  if (!detail) notFound();
  return <WorkOrderDetail detail={detail} canEdit={can(role, "toggleStep")} />;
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
