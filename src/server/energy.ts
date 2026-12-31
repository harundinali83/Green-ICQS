import { z } from "zod";
import { buildEnergyOverview, MonthlyElectricitySchema, type EnergyOverview } from "@/domain/energy";
import { ComplexSchema } from "@/domain/types";
import electricityJson from "../../data/monthly-electricity.json";
import complexesJson from "../../data/complexes.json";

// Monthly electricity of the pilot complexes (GI-33). The data is a versioned
// file, not demo state: nobody edits it in the app and Reset demo leaves it
// alone, so it has no database table and the page needs no database.

let overview: EnergyOverview | undefined;

export function getEnergyOverview(): EnergyOverview {
  overview ??= buildEnergyOverview(MonthlyElectricitySchema.parse(electricityJson), z.array(ComplexSchema).parse(complexesJson));
  return overview;
}
