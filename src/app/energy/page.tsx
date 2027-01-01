import type { Metadata } from "next";
import { EnergyScreen } from "@/components/energy/EnergyScreen";
import { getEnergyOverview } from "@/server/energy";
import { getI18n } from "@/server/locale";

// Energy & carbon (GI-33), route `/energy`. The data is a versioned file, so
// the page needs no database, demo clock or role.

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("Energy & carbon") };
}

export default function EnergyPage() {
  return <EnergyScreen energy={getEnergyOverview()} />;
}
