// Valid sample records shared by the domain tests. Generic zone labels only.
export const NOW = "2026-12-02T23:59:59+08:00";
export const WO_ID = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

export const complex = {
  id: "bsi-johor",
  name: "Bangunan Sultan Iskandar",
  shortName: "BSI Johor",
  state: "Johor",
  floorAreaM2: 120_000,
  annualUtilitySpendRM: 15_200_000,
};

export const meter = {
  id: "bsi-ahu-3",
  complexId: "bsi-johor",
  name: "AHU-3",
  location: "Zone A",
  utility: "electricity",
  system: "AHU",
  unit: "kWh",
};

export const reading = {
  meterId: "bsi-ahu-3",
  timestamp: "2026-12-02T14:00:00+08:00",
  value: 278,
};

export const detectedAnomaly = {
  id: "ahu-overconsumption:bsi-ahu-3:2026-11-28T08:00:00+08:00",
  meterId: "bsi-ahu-3",
  complexId: "bsi-johor",
  ruleId: "ahu-overconsumption",
  severity: "critical",
  start: "2026-11-28T08:00:00+08:00",
  end: null,
  observed: 278,
  expected: 202,
  excess: 76,
  likelyCause: "Clogged filters, a faulty VSD, a stuck damper or a wrong set-point",
};

export const workOrder = {
  id: WO_ID,
  number: 31,
  anomalyId: detectedAnomaly.id,
  anomalyLabel: "A-101",
  complexId: "bsi-johor",
  meterId: "bsi-ahu-3",
  title: "Inspect AHU-3 overconsumption",
  severity: "critical",
  status: "Open",
  assigneeTeamId: "mech-a",
  dueDate: "2026-12-05",
  raisedByRole: "FacilityManager",
  createdAt: "2026-12-02T09:00:00+08:00",
  startedAt: null,
  resolvedAt: null,
  updatedAt: "2026-12-02T09:00:00+08:00",
};
