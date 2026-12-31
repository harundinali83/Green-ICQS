import type { Metadata } from "next";
import { EnergyScreen } from "@/components/energy/EnergyScreen";
import { getEnergyOverview } from "@/server/energy";

// Energy & carbon (GI-33), route `/energy`. The data is a versioned file, so
// the page is static: no database, demo clock or role.

export const metadata: Metadata = { title: "Energy & carbon" };

export default function EnergyPage() {
  return <EnergyScreen energy={getEnergyOverview()} />;
}
