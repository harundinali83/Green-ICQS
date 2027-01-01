import { projectSolar, SOLAR_SCENARIOS, SolarIrradianceSchema, type SolarProjection } from "@/domain/solar";
import irradianceJson from "../../data/solar-irradiance.json";
import { getEnergyOverview } from "./energy";

// The planned solar system at the pilot site (GI-36), one projection per
// scenario. Like the monthly electricity it comes from versioned files, so it
// needs no database. Once a system is installed, its meter readings replace
// the projected months here.

export interface SolarOverview {
  year: number;
  siteName: string;
  consumptionKWh: number;
  irradiance: { location: string; source: string };
  scenarios: SolarProjection[];
}

export function getSolarOverview(): SolarOverview {
  const energy = getEnergyOverview();
  const irradiance = SolarIrradianceSchema.parse(irradianceJson);
  return {
    year: energy.year,
    siteName: energy.pilot.name,
    consumptionKWh: energy.pilot.kWh,
    irradiance: { location: irradiance.location, source: irradiance.source },
    scenarios: SOLAR_SCENARIOS.map((percent) => projectSolar(energy, irradiance, percent)),
  };
}
