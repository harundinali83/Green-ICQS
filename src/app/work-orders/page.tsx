import { connection } from "next/server";
import { Suspense } from "react";
import { WorkOrdersList } from "@/components/workOrders/WorkOrdersList";
import { parseWorkOrdersQuery } from "@/components/workOrders/workOrdersQuery";
import { listWorkOrders } from "@/server/workOrders";
import Loading from "../loading";

// The work-orders list (GI-23), route `/work-orders`, with the view in the
// query: `?tab=active&complex=ksab&severity=high&q=ahu` (workOrdersQuery.ts).
//
// Cache Components: `searchParams` is URL data and the list is read fresh on
// every request, so it renders at request time behind <Suspense>, as the
// overview and complex pages do. Unknown query values fall back to the default.

async function WorkOrdersView({ searchParams }: PageProps<"/work-orders">) {
  await connection();
  let view = parseWorkOrdersQuery(await searchParams);
  const query = (v: typeof view) => ({ tab: v.tab, complexId: v.complex, severity: v.severity, search: v.q });
  let list = await listWorkOrders(query(view));
  // A well-formed but unknown complex id: show every complex instead.
  if (view.complex !== undefined && !list.complexes.some((c) => c.id === view.complex)) {
    view = { ...view, complex: undefined };
    list = await listWorkOrders(query(view));
  }
  return <WorkOrdersList list={list} view={view} />;
}

export default function WorkOrdersPage(props: PageProps<"/work-orders">) {
  return (
    <Suspense fallback={<Loading />}>
      <WorkOrdersView {...props} />
    </Suspense>
  );
}
