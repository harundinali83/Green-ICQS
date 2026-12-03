// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import type { Role } from "@/domain/enums";
import type { AnomalyDetail as Detail, MonitoringDeps } from "@/server/monitoring";
import { analyseComplex } from "@/server/monitoring/analysis";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import { seededRepositories } from "../server/seed-repos";

// GI-21 acceptance criteria:
// - when a work order exists, the button becomes a link to it;
// - the Reviewer does not see the create button;
// - water anomalies show m³ units and no emissions tile.
// Plus: A-101 renders as mockup/anomaly.html, and the page finds an anomaly by
// label or (encoded) id and is not found otherwise.
//
// The page runs for real: next/headers is a cookie jar (the role), notFound
// throws, and getAnomalyDetail reads the seed in memory at the demo date.

const DEMO_NOW = "2026-12-02T23:59:59+08:00";
let deps: MonitoringDeps;

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("@/server/monitoring", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/monitoring")>();
  return {
    ...actual,
    getAnomalyDetail: (idOrLabel: string, d?: MonitoringDeps) => actual.getAnomalyDetail(idOrLabel, d ?? deps),
  };
});

const { getAnomalyDetail } = await import("@/server/monitoring");
const { AnomalyDetail, createWorkOrderHref, emissionFactorText } = await import("@/components/anomaly/AnomalyDetail");
const { ROLE_COOKIE } = await import("@/server/auth");
const { default: AnomalyPage } = await import("@/app/anomalies/[id]/page");

async function detailOf(label: string): Promise<Detail> {
  const detail = await getAnomalyDetail(label, deps);
  if (!detail) throw new Error(`no anomaly ${label}`);
  return detail;
}

/** Renders the page for `id` as `role`: the Suspense boundary's child, awaited. */
async function renderPage(id: string, role?: Role) {
  if (role) jar.set(ROLE_COOKIE, role);
  const props = { params: Promise.resolve({ id }), searchParams: Promise.resolve({}) } as PageProps<"/anomalies/[id]">;
  const suspense = AnomalyPage(props) as ReactElement<{ children: ReactElement }>;
  const view = suspense.props.children as ReactElement<PageProps<"/anomalies/[id]">>;
  const render_ = view.type as (p: PageProps<"/anomalies/[id]">) => Promise<ReactElement>;
  return render(await render_(view.props));
}

const createButton = () => screen.queryByRole("link", { name: /Create work order/ });

beforeAll(() => {
  const repos: Repositories = seededRepositories();
  deps = {
    repos,
    analyse: (id, now, days) => analyseComplex(repos, id, now, days),
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
  };
});

beforeEach(() => jar.clear());
afterEach(cleanup);

describe("AnomalyDetail helpers", () => {
  it("opens the create dialog on the anomaly's own page", () => {
    expect(createWorkOrderHref("A-101")).toBe("/anomalies/A-101?create=1");
    expect(createWorkOrderHref("ahu:x:2026-11-27T14:00:00+08:00")).toBe(
      "/anomalies/ahu%3Ax%3A2026-11-27T14%3A00%3A00%2B08%3A00?create=1",
    );
  });

  it("states the grid emission factor", () => {
    expect(emissionFactorText()).toBe("at 0.76 kgCO₂e/kWh (demo factor)");
  });
});

describe("AnomalyDetail screen", () => {
  it("renders A-101 as the mockup", async () => {
    const detail = await detailOf("A-101");
    render(<AnomalyDetail detail={detail} canCreate />);

    const crumbs = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByRole("link", { name: "Overview" }).getAttribute("href")).toBe("/");
    expect(crumbs.getByRole("link", { name: "BSI Johor" }).getAttribute("href")).toBe("/complexes/bsi-johor");
    expect(crumbs.getByText("A-101").getAttribute("aria-current")).toBe("page");

    expect(screen.getByText("Critical")).toBeTruthy();
    expect(screen.getByText(/A-101 · No work order yet/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "AHU-3 drawing 38% above baseline" })).toBeTruthy();
    expect(screen.getByText(/BSI Johor · AHU-3, .* · detected 27 Nov 2026, 14:00 · ongoing for 5 days/)).toBeTruthy();

    expect(screen.getByRole("heading", { level: 2, name: "Observed vs expected · 26 – 28 Nov 2026" })).toBeTruthy();
    expect(screen.getByRole("img", { name: /AHU-3 hourly consumption/ })).toBeTruthy();
    expect(screen.getByText("Excess")).toBeTruthy();
    expect(screen.getByText(/Dashed red line: onset at 27 Nov, 14:00/)).toBeTruthy();

    const tiles = within(screen.getByRole("region", { name: "Impact" }));
    expect(tiles.getByText("278 kWh/h")).toBeTruthy();
    expect(tiles.getByText("vs 202 kWh/h expected")).toBeTruthy();
    expect(tiles.getByText("1,840 kWh/day")).toBeTruthy();
    expect(tiles.getByText("≈ 9,200 kWh so far")).toBeTruthy();
    expect(tiles.getByText(/^RM 9[34]\d\/day$/)).toBeTruthy();
    expect(tiles.getByText("at RM 0.51/kWh (demo factor)")).toBeTruthy();
    expect(tiles.getByText("1.40 tCO₂e/day")).toBeTruthy();
    expect(tiles.getByText("at 0.76 kgCO₂e/kWh (demo factor)")).toBeTruthy();

    expect(screen.getByText("ahu-overconsumption")).toBeTruthy();
    expect(screen.getByText("Consumption > baseline × 1.25 for ≥ 6 consecutive hours")).toBeTruthy();
    expect(screen.getByText("Hour-of-week median, trailing 4 weeks")).toBeTruthy();
    expect(screen.getByText(detail.why.severityReason)).toBeTruthy();
    expect(screen.getByText(detail.likelyCause)).toBeTruthy();
    const steps = screen.getByRole("heading", { name: "Recommended steps" }).parentElement as HTMLElement;
    expect(within(steps).getAllByRole("listitem")).toHaveLength(5);
    expect(within(steps).getByText("These steps are copied into the work order.")).toBeTruthy();

    expect(createButton()?.getAttribute("href")).toBe(createWorkOrderHref(detail.anomaly.id));
  });

  it("puts a data table of the 72 hours behind the chart", async () => {
    const detail = await detailOf("A-101");
    expect(detail.chart.points).toHaveLength(72);
    render(<AnomalyDetail detail={detail} canCreate />);
    expect(screen.getByText("Show data").tagName).toBe("SUMMARY");
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(72 + 1);
    expect(screen.getByText(/Onset\s+27 Nov, 14:00/, { selector: "li" })).toBeTruthy();
  });

  it("links to the work order instead of offering to create one", async () => {
    const detail = await detailOf("A-103");
    render(<AnomalyDetail detail={detail} canCreate />);
    expect(createButton()).toBeNull();
    const view = screen.getByRole("link", { name: "View WO-030" });
    expect(view.getAttribute("href")).toBe("/work-orders/WO-030");
    expect(screen.getByRole("link", { name: "WO-030" }).getAttribute("href")).toBe("/work-orders/WO-030");
    expect(screen.getByText("Open")).toBeTruthy();
  });

  it("shows a water anomaly in m³ with no emissions tile", async () => {
    const detail = await detailOf("A-103");
    expect(detail.meter.utility).toBe("water");
    render(<AnomalyDetail detail={detail} canCreate />);

    const tiles = within(screen.getByRole("region", { name: "Impact" }));
    expect(tiles.getByText("Excess water")).toBeTruthy();
    expect(tiles.getByText(/m³\/h$/)).toBeTruthy();
    expect(tiles.getByText(/m³\/day$/)).toBeTruthy();
    expect(tiles.getByText("at RM 2.80/m³ (demo factor)")).toBeTruthy();
    expect(tiles.queryByText("Excess emissions")).toBeNull();
    expect(screen.queryByText(/CO₂/)).toBeNull();
    expect(screen.queryByText(/kWh/)).toBeNull();
    expect(tiles.getAllByText(/^(Observed \(avg\)|Excess water|Excess cost)$/)).toHaveLength(3);
  });

  it("offers no create button when the viewer may not create", async () => {
    render(<AnomalyDetail detail={await detailOf("A-101")} canCreate={false} />);
    expect(createButton()).toBeNull();
    expect(screen.getByText(/No work order yet/)).toBeTruthy();
  });

  it("says when an anomaly has ended", async () => {
    const detail = await detailOf("A-101");
    const ended: Detail = { ...detail, anomaly: { ...detail.anomaly, end: "2026-11-30T06:00:00+08:00" } };
    render(<AnomalyDetail detail={ended} canCreate />);
    expect(screen.getByText(/ended 30 Nov 2026, 06:00/)).toBeTruthy();
    expect(screen.queryByText(/ongoing for/)).toBeNull();
  });
});

describe("/anomalies/[id] page", () => {
  it("hides the create button from the Reviewer", async () => {
    await renderPage("A-101", "Reviewer");
    expect(screen.getByRole("heading", { level: 1, name: "AHU-3 drawing 38% above baseline" })).toBeTruthy();
    expect(createButton()).toBeNull();
  });

  it("shows it to the Facility Manager (the default) and the Maintenance Lead", async () => {
    await renderPage("A-101");
    expect(createButton()).toBeTruthy();
    cleanup();
    await renderPage("A-101", "MaintenanceLead");
    expect(createButton()).toBeTruthy();
  });

  it("finds an anomaly by its id, as given or percent-encoded", async () => {
    const { anomaly } = await detailOf("A-103");
    await renderPage(anomaly.id);
    expect(screen.getByRole("link", { name: "View WO-030" })).toBeTruthy();
    cleanup();
    await renderPage(encodeURIComponent(anomaly.id));
    expect(screen.getByRole("link", { name: "View WO-030" })).toBeTruthy();
  });

  it("is not found for an unknown or malformed id", async () => {
    await expect(renderPage("A-999")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(renderPage("%E0%A4%A")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
