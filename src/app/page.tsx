import { connection } from "next/server";
import { Suspense } from "react";
import { PortfolioOverview } from "@/components/overview/PortfolioOverview";
import { getEnergyOverview } from "@/server/energy";
import { getPortfolioOverview } from "@/server/monitoring";
import Loading from "./loading";

// The portfolio overview (GI-19), route `/`.
//
// Cache Components: the overview reads work orders fresh on every request
// (the per-complex analysis is cached inside the service), so it renders at
// request time behind <Suspense>; `connection()` keeps the build from
// prerendering it, and from needing the database.

async function Overview() {
  await connection();
  const overview = await getPortfolioOverview();
  return <PortfolioOverview overview={overview} energy={getEnergyOverview()} />;
}

export default function Home() {
  return (
    <Suspense fallback={<Loading />}>
      <Overview />
    </Suspense>
  );
}
