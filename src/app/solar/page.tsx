import type { Metadata } from "next";
import { SolarScreen } from "@/components/solar/SolarScreen";
import { getSolarOverview } from "@/server/solar";

// Solar (GI-36), route `/solar`. Static, like `/energy`: no database, demo
// clock or role.

export const metadata: Metadata = { title: "Solar" };

export default function SolarPage() {
  return <SolarScreen solar={getSolarOverview()} />;
}
