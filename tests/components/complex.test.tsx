// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ComplexDetail, deviationText, tariffText, worstOpenSeverity } from "@/components/complex/ComplexDetail";
import {
  complexViewHref,
  meterHref,
  parseComplexQuery,
  switchComplexHref,
  utilityHref,
  workOrderHref,
} from "@/components/complex/complexQuery";
import type { UtilityType } from "@/domain/enums";
import { getComplexDetail, type ComplexDetail as Detail, type MonitoringDeps } from "@/server/monitoring";
import { analyseComplex } from "@/server/monitoring/analysis";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import { seededRepositories } from "../server/seed-repos";

// GI-20 acceptance criteria:
// - the utility toggle and meter chips are kept in the URL, so a view can be shared;
// - switching complex keeps the chosen utility;
// - a meter with no anomalies shows the chart with no shaded band.
// Plus: the screen renders `getComplexDetail` on the seed as mockup/complex.html,
// a water view is in m³ at the water tariff, and the empty states.

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const DEMO_NOW = "2026-12-02T23:59:59+08:00";
let deps: MonitoringDeps;

async function detailOf(id: string, utility: UtilityType = "electricity", meterId?: string): Promise<Detail> {
  const detail = await getComplexDetail(id, utility, meterId, deps);
  if (!detail) throw new Error(`no detail for ${id}`);
  return detail;
}

beforeAll(() => {
  const repos = seededRepositories();
  deps = {
    repos,
    analyse: (id, now, days) => analyseComplex(repos, id, now, days),
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
  };
});

afterEach(() => {
  cleanup();
  push.mockClear();
});

describe("complex view URLs", () => {
  it("defaults to electricity and the service's meter", () => {
    expect(parseComplexQuery({})).toEqual({ utility: "electricity" });
  });

  it("reads utility and meter", () => {
    expect(parseComplexQuery({ utility: "water", meter: "bsi-water-main" })).toEqual({
      utility: "water",
      meter: "bsi-water-main",
    });
    expect(parseComplexQuery({ utility: ["water", "electricity"], meter: ["a", "b"] })).toEqual({
      utility: "water",
      meter: "a",
    });
  });

  it("falls back on an unknown utility and ignores an empty meter", () => {
    expect(parseComplexQuery({ utility: "gas", meter: "  " })).toEqual({ utility: "electricity" });
  });

  it("round-trips a view through its URL", () => {
    const href = complexViewHref("bsi-johor", { utility: "water", meter: "bsi-water-main" });
    expect(href).toBe("/complexes/bsi-johor?utility=water&meter=bsi-water-main");
    const query = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseComplexQuery(query)).toEqual({ utility: "water", meter: "bsi-water-main" });
  });

  it("leaves the default utility out of the URL", () => {
    expect(complexViewHref("bsi-johor")).toBe("/complexes/bsi-johor");
    expect(meterHref("bsi-johor", "electricity", "bsi-ahu-3")).toBe("/complexes/bsi-johor?meter=bsi-ahu-3");
  });

  it("drops the meter when the utility changes", () => {
    expect(utilityHref("bsi-johor", "water")).toBe("/complexes/bsi-johor?utility=water");
    expect(utilityHref("bsi-johor", "electricity")).toBe("/complexes/bsi-johor");
  });

  it("keeps the utility and drops the meter when the complex changes", () => {
    expect(switchComplexHref("other-site", "water")).toBe("/complexes/other-site?utility=water");
    expect(switchComplexHref("other-site", "electricity")).toBe("/complexes/other-site");
  });

  it("links a work order by its label", () => {
    expect(workOrderHref("WO-030")).toBe("/work-orders/WO-030");
  });
});

describe("ComplexDetail helpers", () => {
  it("prints a deviation, or a ratio when there is no percentage", () => {
    expect(deviationText({ deviationPercent: 38.2, ratio: null })).toBe("+38%");
    expect(deviationText({ deviationPercent: -12, ratio: null })).toBe("−12%");
    expect(deviationText({ deviationPercent: null, ratio: 3.8 })).toBe("3.8×");
    expect(deviationText({ deviationPercent: null, ratio: null })).toBe("—");
  });

  it("states the tariff of the utility", () => {
    expect(tariffText("electricity")).toBe("at RM 0.454/kWh");
    expect(tariffText("water")).toBe("at RM 5.30/m³");
  });
});

describe("ComplexDetail screen", () => {
  it("shows no complex switcher with the pilot site alone (GI-34)", async () => {
    const detail = await detailOf("bsi-johor");
    expect(detail.complexes.map((c) => c.id)).toEqual(["bsi-johor"]);
    render(<ComplexDetail detail={detail} />);
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("renders the default BSI electricity view as the mockup", async () => {
    const detail = await detailOf("bsi-johor");
    render(<ComplexDetail detail={detail} />);

    expect(screen.getByRole("heading", { level: 1, name: "Bangunan Sultan Iskandar" })).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", { name: "Overview" })).toBeTruthy();

    // The view is in the URL: the toggle and chips are links carrying it.
    const toggle = within(screen.getByRole("group", { name: "Utility" }));
    expect(toggle.getByRole("link", { name: "Electricity" }).getAttribute("aria-current")).toBe("true");
    expect(toggle.getByRole("link", { name: "Water" }).getAttribute("href")).toBe("/complexes/bsi-johor?utility=water");

    const chips = within(screen.getByRole("group", { name: "Meter" }));
    const ahu = chips.getByRole("link", { name: /AHU-3/ });
    expect(ahu.getAttribute("aria-current")).toBe("true");
    expect(ahu.textContent).toContain("1 alert");
    expect(chips.getByRole("link", { name: /Chiller plant/ }).getAttribute("href")).toBe(
      "/complexes/bsi-johor?meter=bsi-chiller-plant",
    );
    expect(chips.getAllByRole("link")).toHaveLength(detail.meters.length);

    expect(screen.getByRole("heading", { level: 2, name: /AHU-3 · .* — actual vs baseline/ })).toBeTruthy();
    expect(screen.getByText("Today (2 Dec)")).toBeTruthy();
    expect(screen.getByText("Excess cost while ongoing")).toBeTruthy();
    expect(screen.getByText("at RM 0.454/kWh")).toBeTruthy();
    expect(screen.getByText(/Anomaly period/, { selector: "li" })).toBeTruthy();
  });

  it("lists the complex's anomalies with links to the anomaly and its work order", async () => {
    const detail = await detailOf("bsi-johor");
    render(<ComplexDetail detail={detail} />);
    const table = screen.getByRole("table", { name: /Anomalies at BSI Johor/ });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(detail.anomalies.length);
    detail.anomalies.forEach((a, i) => {
      const row = within(rows[i]);
      expect(row.getByRole("link", { name: new RegExp(a.label) }).getAttribute("href")).toBe(
        `/anomalies/${encodeURIComponent(a.id)}`,
      );
      if (a.workOrder) {
        expect(row.getByRole("link", { name: a.workOrder.label }).getAttribute("href")).toBe(`/work-orders/${a.workOrder.label}`);
      } else {
        expect(row.getByText("None yet")).toBeTruthy();
      }
    });
    expect(screen.getByText(new RegExp(`^${detail.counts.open} open · `))).toBeTruthy();
  });

  it("draws no shaded band for a meter with no anomalies", async () => {
    const detail = await detailOf("bsi-johor", "electricity", "bsi-ahu-1");
    expect(detail.meter?.alertCount).toBe(0);
    expect(detail.chart.anomalyBands).toEqual([]);
    expect(detail.chart.points.length).toBeGreaterThan(0);

    render(<ComplexDetail detail={detail} />);
    expect(screen.getByRole("img", { name: /AHU-1 hourly consumption/ })).toBeTruthy();
    expect(screen.queryByText(/Anomaly period/, { selector: "li" })).toBeNull();
    expect(screen.getByText("No ongoing anomaly on this meter")).toBeTruthy();
  });

  it("shows a water view in m³ at the water tariff", async () => {
    const detail = await detailOf("bsi-johor", "water");
    render(<ComplexDetail detail={detail} />);
    const toggle = within(screen.getByRole("group", { name: "Utility" }));
    expect(toggle.getByRole("link", { name: "Water" }).getAttribute("aria-current")).toBe("true");
    expect(within(screen.getByRole("group", { name: "Meter" })).getByRole("link", { name: /Water main/ }).getAttribute("href")).toBe(
      "/complexes/bsi-johor?utility=water&meter=bsi-water-main",
    );
    expect(screen.getAllByText(/m³/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/kWh/)).toBeNull();
    if (detail.excessRMPerDay > 0) expect(screen.getByText("at RM 5.30/m³")).toBeTruthy();
  });

  it("keeps the utility when switching complex", async () => {
    const detail = await detailOf("bsi-johor", "water");
    const other = { ...detail.complexes[0], id: "other-site", shortName: "Other site" };
    render(<ComplexDetail detail={{ ...detail, complexes: [...detail.complexes, other] }} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Complex" }), { target: { value: "other-site" } });
    expect(push).toHaveBeenCalledWith("/complexes/other-site?utility=water");
  });

  it("says so when the complex has no meter for the utility", async () => {
    const detail = await detailOf("bsi-johor", "water");
    render(<ComplexDetail detail={{ ...detail, meters: [], meter: null }} />);
    expect(screen.getByText("BSI Johor has no water meter in the demo data.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Meter" })).toBeNull();
  });

  it("picks the chip colour from the meter's most severe open anomaly", async () => {
    const detail = await detailOf("bsi-johor");
    const ahu = detail.anomalies.find((a) => a.open && a.meterId === "bsi-ahu-3");
    expect(worstOpenSeverity(detail.anomalies, "bsi-ahu-3")).toBe(ahu?.severity);
    expect(worstOpenSeverity(detail.anomalies, "bsi-ahu-1")).toBeNull();
  });
});

describe("getComplexDetail for the page", () => {
  it("is null for an unknown complex, and for a meter of another utility", async () => {
    expect(await getComplexDetail("nowhere", "electricity", undefined, deps)).toBeNull();
    expect(await getComplexDetail("bsi-johor", "electricity", "bsi-water-main", deps)).toBeNull();
  });
});
