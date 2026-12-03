import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ComplexDetail } from "@/components/complex/ComplexDetail";
import { parseComplexQuery } from "@/components/complex/complexQuery";
import { ComplexIdSchema } from "@/domain/types";
import { getComplexDetail } from "@/server/monitoring";
import Loading from "../../loading";

// The complex detail screen (GI-20), route `/complexes/[id]`, with the view in
// the query: `?utility=water&meter=<meterId>` (complexQuery.ts).
//
// Cache Components: `params` and `searchParams` are URL data, so they are read
// inside <Suspense> and the page renders at request time (`connection()`), as
// the overview does. An unknown complex is not found; an unknown utility or
// meter in the query falls back to the default view.

async function ComplexView({ params, searchParams }: PageProps<"/complexes/[id]">) {
  await connection();
  const [{ id: rawId }, query] = await Promise.all([params, searchParams]);
  const id = ComplexIdSchema.safeParse(rawId);
  if (!id.success) notFound();
  const view = parseComplexQuery(query);

  let detail = await getComplexDetail(id.data, view.utility, view.meter);
  // A meter that is not this complex's (for this utility): show the default meter.
  if (!detail && view.meter !== undefined) detail = await getComplexDetail(id.data, view.utility);
  if (!detail) notFound();

  return <ComplexDetail detail={detail} />;
}

export default function ComplexPage(props: PageProps<"/complexes/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ComplexView {...props} />
    </Suspense>
  );
}
