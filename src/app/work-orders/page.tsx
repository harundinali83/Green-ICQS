import { connection } from "next/server";
import { Suspense } from "react";
import { WorkOrdersList } from "@/components/workOrders/WorkOrdersList";
import { parseWorkOrdersQuery } from "@/components/workOrders/workOrdersQuery";
import { getI18n } from "@/server/locale";
import { listWorkOrders } from "@/server/workOrders";
import Loading from "../loading";

// The work-orders list (GI-23), route `/work-orders`, with the view in the
// query: `?tab=active&complex=bsi-johor&severity=high&q=ahu` (workOrdersQuery.ts).
//
// Cache Components: `searchParams` is URL data and the list is read fresh on
// every request, so it renders at request time behind <Suspense>, as the
// overview and complex pages do. Unknown query values fall back to the default.

async function WorkOrdersView({ searchParams }: PageProps<"/work-orders">) {
  await connection();
  const { tx, txTitle } = await getI18n();
  let view = parseWorkOrdersQuery(await searchParams);
  // The search also looks at the words the viewer sees in their language.
  const query = (v: typeof view) => ({ tab: v.tab, complexId: v.complex, severity: v.severity, search: v.q, translate: { title: txTitle, name: tx } });
  let list = await listWorkOrders(query(view));
  // An unknown complex id, or only one complex and so no filter (GI-34): show every order.
  if (view.complex !== undefined && (list.complexes.length < 2 || !list.complexes.some((c) => c.id === view.complex))) {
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
