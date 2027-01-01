import type { Metadata } from "next";
import { SolarScreen } from "@/components/solar/SolarScreen";
import { getI18n } from "@/server/locale";
import { getSolarOverview } from "@/server/solar";

// Solar (GI-36), route `/solar`. Like `/energy`, it needs no database, demo
// clock or role.

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("Solar") };
}

export default function SolarPage() {
  return <SolarScreen solar={getSolarOverview()} />;
}
