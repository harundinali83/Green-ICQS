import { z } from "zod";
import { AnomalyLabelSchema } from "@/data/seed-schemas";
import type { AnomalyLabels } from "@/domain/displayIds";
import seedLabels from "../../../data/anomaly-labels.json";

// The fixed display labels of the seeded anomalies (A-101 to A-105). They have
// no database table (ARCHITECTURE.md 8.1): the services pass them to
// `assignAnomalyLabels` as `existing`, so those anomalies keep their labels and
// any new one gets the next number.

let labels: AnomalyLabels | undefined;

export function seededAnomalyLabels(): AnomalyLabels {
  labels ??= new Map(z.array(AnomalyLabelSchema).parse(seedLabels).map((e) => [e.anomalyId, e.label]));
  return labels;
}
