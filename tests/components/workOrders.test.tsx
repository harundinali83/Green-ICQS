// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import type { ComplexId } from "@/domain/types";
import { analyseComplex } from "@/server/monitoring/analysis";
import { seededAnomalyLabels } from "@/server/monitoring/labels";
import { seededRepositories } from "../server/seed-repos";

// GI-23 acceptance criteria:
// - tab, filters and search are kept in the URL;
// - an empty result shows a clear message and a reset-filters link;
// - overdue due dates are marked in text, not colour alone.
// Plus: the screen renders `listWorkOrders` on the seed (after GI-22 creates
// WO-031) as mockup/work-orders.html, with "New" on WO-031 and "Recently
// resolved" with RM saved and a link to the report.

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/server", () => ({ connection: async () => {} }));
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));

let repos: Repositories;
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data")>()),
  getRepositories: () => repos,
}));
vi.mock("@/server/clock", () => ({ now: () => new Date("2026-12-02T23:59:59+08:00") }));
vi.mock("@/server/monitoring/cache", async () => ({
  cachedComplexAnalysis: (id: ComplexId, now: string, days: number) => analyseComplex(repos, id, now, days),
}));

const { WorkOrdersList, createdText, REPORT_HREF } = await import("@/components/workOrders/WorkOrdersList");
const { SEARCH_DEBOUNCE_MS } = await import("@/components/workOrders/WorkOrderFilters");
const { parseWorkOrdersQuery, workOrdersHref, resetFiltersHref, hasFilters } = await import(
  "@/components/workOrders/workOrdersQuery"
);
const { createWorkOrder, listWorkOrders } = await import("@/server/workOrders");
const { default: WorkOrdersPage } = await import("@/app/work-orders/page");

const DEMO_NOW = "2026-12-02T23:59:59+08:00";

function deps() {
  return {
    repos,
    analyse: (id: ComplexId, now: string, days: number) => analyseComplex(repos, id, now, days),
    now: () => new Date(DEMO_NOW),
    labels: seededAnomalyLabels(),
    newId: randomUUID,
  };
}

/** The screen for a URL query; `secondSite` adds one, so the complex filter shows (GI-34). */
async function renderView(query: Record<string, string> = {}, { secondSite = false } = {}) {
  const view = parseWorkOrdersQuery(query);
  const list = await listWorkOrders({ tab: view.tab, complexId: view.complex, severity: view.severity, search: view.q }, deps());
  const other = { ...list.complexes[0], id: "other-site", shortName: "Other site" };
  render(<WorkOrdersList list={secondSite ? { ...list, complexes: [...list.complexes, other] } : list} view={view} />);
  return { view, list };
}

function rowsOf(name: RegExp) {
  return within(screen.getByRole("table", { name })).getAllByRole("row").slice(1);
}

beforeEach(async () => {
  repos = seededRepositories();
  // GI-22: the demo's first step creates WO-031 from A-101.
  await createWorkOrder(
    "A-101",
    { title: "Fix AHU-3 overconsumption", assigneeTeamId: "mechanical-team-a", dueDate: "2026-12-04" },
    "FacilityManager",
    deps(),
  );
});

afterEach(() => {
  cleanup();
  router.push.mockClear();
  router.replace.mockClear();
  vi.useRealTimers();
});

// ---------------------------------------------------------------- URL state

describe("work-orders view URLs", () => {
  it("defaults to the All tab with no filters, left out of the URL", () => {
    expect(parseWorkOrdersQuery({})).toEqual({ tab: "all" });
    expect(workOrdersHref()).toBe("/work-orders");
    expect(workOrdersHref({ tab: "all", q: "  " })).toBe("/work-orders");
  });

  it("round-trips tab, complex, severity and search", () => {
    const href = workOrdersHref({ tab: "active", complex: "bsi-johor", severity: "high", q: " water main " });
    expect(href).toBe("/work-orders?tab=active&complex=bsi-johor&severity=high&q=water+main");
    const query = Object.fromEntries(new URL(href, "http://x").searchParams);
    expect(parseWorkOrdersQuery(query)).toEqual({ tab: "active", complex: "bsi-johor", severity: "high", q: "water main" });
  });

  it("falls back on unknown values and takes the first of repeated ones", () => {
    expect(parseWorkOrdersQuery({ tab: "closed", complex: "Not A Slug", severity: "urgent", q: "   " })).toEqual({
      tab: "all",
    });
    expect(parseWorkOrdersQuery({ tab: ["resolved", "active"], severity: ["low", "high"] } as never)).toEqual({
      tab: "resolved",
      severity: "low",
    });
  });

  it("cuts a very long search", () => {
    expect(parseWorkOrdersQuery({ q: "x".repeat(500) }).q).toHaveLength(100);
  });

  it("resets filters but keeps the tab", () => {
    const view = parseWorkOrdersQuery({ tab: "resolved", complex: "bsi-johor", q: "ahu" });
    expect(hasFilters(view)).toBe(true);
    expect(resetFiltersHref(view)).toBe("/work-orders?tab=resolved");
    expect(hasFilters({ tab: "active" })).toBe(false);
  });
});

// ------------------------------------------------------------------- screen

describe("WorkOrdersList screen", () => {
  it("renders the seed as the mockup: tabs, rows, New tag and recently resolved", async () => {
    await renderView();

    expect(screen.getByRole("heading", { level: 1, name: "Work orders" })).toBeTruthy();

    const tabs = within(screen.getByRole("navigation", { name: "Status" }));
    expect(tabs.getByRole("link", { name: "All 6" }).getAttribute("aria-current")).toBe("page");
    expect(tabs.getByRole("link", { name: "Active 3" }).getAttribute("href")).toBe("/work-orders?tab=active");
    expect(tabs.getByRole("link", { name: "Resolved 3" }).getAttribute("href")).toBe("/work-orders?tab=resolved");

    const rows = rowsOf(/All work orders/);
    expect(rows.map((r) => within(r).getAllByRole("link")[0].textContent)).toEqual([
      "WO-031 · Fix AHU-3 overconsumption",
      "WO-030 · Trace night-time flow on water main",
      "WO-029 · Investigate Chiller plant baseload creep",
      "WO-027 · Restore lighting schedule, Zone C",
      "WO-025 · Replace AHU-1 filters",
      "WO-022 · Repair leaking cistern",
    ]);

    const wo031 = within(rows[0]);
    expect(wo031.getByRole("link", { name: /WO-031/ }).getAttribute("href")).toBe("/work-orders/WO-031");
    expect(wo031.getByText(/From A-101 · created today, 23:59/)).toBeTruthy();
    expect(wo031.getByText("New")).toBeTruthy();
    expect(wo031.getByText("BSI Johor")).toBeTruthy();
    expect(wo031.getByText("Critical")).toBeTruthy();
    expect(wo031.getByText("Open")).toBeTruthy();
    expect(wo031.getByText("Mechanical team A")).toBeTruthy();
    expect(wo031.getByText("4 Dec")).toBeTruthy();

    // Only the order created today is new.
    expect(within(rows[1]).getByText(/From A-103 · created 29 Nov/)).toBeTruthy();
    rows.slice(1).forEach((r) => expect(within(r).queryByText("New")).toBeNull());

    const resolved = within(screen.getByRole("table", { name: /Recently resolved/ }));
    expect(resolved.getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual([
      "WO-027 · Restore lighting schedule, Zone CBSI JohorResolved 12 NovRM 3,541 est. saved",
      "WO-025 · Replace AHU-1 filtersBSI JohorResolved 4 NovRM 7,355 est. saved",
      "WO-022 · Repair leaking cisternBSI JohorResolved 28 OctRM 3,498 est. saved",
    ]);
    expect(screen.getByRole("link", { name: "See savings report" }).getAttribute("href")).toBe(REPORT_HREF);
    expect(REPORT_HREF).toBe("/report");
  });

  it("marks an overdue due date in words, not colour alone", async () => {
    await renderView({ tab: "active" });
    const rows = rowsOf(/Active work orders/);
    // WO-029 is in progress and was due 1 Dec; the demo date is 2 Dec.
    const wo029 = rows.find((r) => r.textContent?.includes("WO-029"));
    expect(wo029 && within(wo029).getByText("· Overdue")).toBeTruthy();
    expect(wo029?.textContent).toContain("1 Dec· Overdue");
    // Due later, or resolved: no flag.
    expect(screen.getAllByText("· Overdue")).toHaveLength(1);
  });

  it("never marks a resolved order overdue", async () => {
    await renderView({ tab: "resolved" });
    expect(screen.queryByText(/Overdue/)).toBeNull();
  });

  it("shows only the tab's orders and keeps the counts when switching tab", async () => {
    await renderView({ tab: "active" });
    const tabs = within(screen.getByRole("navigation", { name: "Status" }));
    expect(tabs.getByRole("link", { name: "Active 3" }).getAttribute("aria-current")).toBe("page");
    expect(tabs.getByRole("link", { name: "All 6" }).getAttribute("aria-current")).toBeNull();
    expect(rowsOf(/Active work orders/)).toHaveLength(3);
    expect(screen.getByRole("status").textContent).toBe("3 active work orders");
  });

  it("keeps the filters in the tab links and the counts follow them", async () => {
    await renderView({ complex: "bsi-johor", q: "water" }, { secondSite: true });
    const tabs = within(screen.getByRole("navigation", { name: "Status" }));
    expect(tabs.getByRole("link", { name: "Active 1" }).getAttribute("href")).toBe(
      "/work-orders?tab=active&complex=bsi-johor&q=water",
    );
    expect(tabs.getByRole("link", { name: "All 2" }).getAttribute("href")).toBe("/work-orders?complex=bsi-johor&q=water");
    expect((screen.getByRole("combobox", { name: "Complex" }) as HTMLSelectElement).value).toBe("bsi-johor");
    expect((screen.getByRole("searchbox", { name: "Search" }) as HTMLInputElement).value).toBe("water");
    expect(within(screen.getByRole("status")).getByRole("link", { name: "Reset filters" }).getAttribute("href")).toBe(
      "/work-orders",
    );
  });

  it("shows a clear message and a reset-filters link when nothing matches", async () => {
    await renderView({ tab: "active", severity: "low" });
    const table = screen.getByRole("table", { name: /Active work orders/ });
    expect(within(table).getByText("No active work orders match these filters.")).toBeTruthy();
    expect(within(table).getByRole("link", { name: "Reset filters" }).getAttribute("href")).toBe("/work-orders?tab=active");
    expect(screen.getByText("No resolved work orders match these filters.")).toBeTruthy();
  });

  it("says when there are no work orders at all", async () => {
    const { list, view } = await renderView();
    cleanup();
    render(
      <WorkOrdersList
        list={{ ...list, items: [], recentlyResolved: [], counts: { all: 0, active: 0, resolved: 0 } }}
        view={view}
      />,
    );
    expect(screen.getByText("No work orders yet. Create one from an anomaly.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to the overview" }).getAttribute("href")).toBe("/");
    expect(screen.getByText("No work orders resolved yet.")).toBeTruthy();
  });
});

// ----------------------------------------------------------------- filters

describe("WorkOrderFilters", () => {
  it("puts the complex and severity in the URL, keeping the tab", async () => {
    await renderView({ tab: "active" }, { secondSite: true });
    fireEvent.change(screen.getByRole("combobox", { name: "Complex" }), { target: { value: "bsi-johor" } });
    expect(router.push).toHaveBeenLastCalledWith("/work-orders?tab=active&complex=bsi-johor");
    fireEvent.change(screen.getByRole("combobox", { name: "Severity" }), { target: { value: "high" } });
    expect(router.push).toHaveBeenLastCalledWith("/work-orders?tab=active&severity=high");
  });

  it("clears a filter when 'All complexes' or 'Any severity' is chosen", async () => {
    await renderView({ complex: "bsi-johor", severity: "high" }, { secondSite: true });
    fireEvent.change(screen.getByRole("combobox", { name: "Complex" }), { target: { value: "" } });
    expect(router.push).toHaveBeenLastCalledWith("/work-orders?severity=high");
    fireEvent.change(screen.getByRole("combobox", { name: "Severity" }), { target: { value: "" } });
    expect(router.push).toHaveBeenLastCalledWith("/work-orders?complex=bsi-johor");
  });

  it("lists the severities most severe first", async () => {
    await renderView({}, { secondSite: true });
    const options = within(screen.getByRole("combobox", { name: "Severity" })).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Any severity", "Critical", "High", "Medium", "Low"]);
    const complexes = within(screen.getByRole("combobox", { name: "Complex" })).getAllByRole("option");
    expect(complexes.map((o) => o.textContent)).toEqual(["All complexes", "BSI Johor", "Other site"]);
  });

  it("has no complex filter with the pilot site alone (GI-34)", async () => {
    await renderView();
    expect(screen.queryByRole("combobox", { name: "Complex" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Severity" })).toBeTruthy();
  });

  it("replaces the URL with the search after a pause, and at once on Enter", async () => {
    vi.useFakeTimers();
    await renderView({ tab: "active" });
    const box = screen.getByRole("searchbox", { name: "Search" });
    fireEvent.change(box, { target: { value: "ah" } });
    fireEvent.change(box, { target: { value: "ahu" } });
    expect(router.replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenLastCalledWith("/work-orders?tab=active&q=ahu");

    fireEvent.change(box, { target: { value: "chiller" } });
    fireEvent.submit(screen.getByRole("search", { name: "Filter work orders" }));
    expect(router.replace).toHaveBeenLastCalledWith("/work-orders?tab=active&q=chiller");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(router.replace).toHaveBeenCalledTimes(2);
  });
});

// --------------------------------------------------------------------- page

describe("/work-orders page", () => {
  async function renderPage(query: Record<string, string>) {
    const element = await WorkOrdersPage({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    } as unknown as PageProps<"/work-orders">);
    // The page is <Suspense><WorkOrdersView/></Suspense>: render the async child directly.
    const child = (element as { props: { children: { type: (p: unknown) => Promise<React.ReactElement>; props: unknown } } })
      .props.children;
    render(await child.type(child.props));
  }

  it("reads the view from the URL", async () => {
    await renderPage({ tab: "resolved", severity: "medium" });
    const tabs = within(screen.getByRole("navigation", { name: "Status" }));
    expect(tabs.getByRole("link", { name: "Resolved 2" }).getAttribute("aria-current")).toBe("page");
    expect(rowsOf(/Resolved work orders/).map((r) => within(r).getAllByRole("link")[0].textContent)).toEqual([
      "WO-027 · Restore lighting schedule, Zone C",
      "WO-022 · Repair leaking cistern",
    ]);
  });

  it.each(["nowhere", "ksab", "bsi-johor"])("ignores complex=%s and lists every order, unfiltered (GI-34)", async (complex) => {
    await renderPage({ complex });
    expect(screen.getByRole("status").textContent).toBe("6 work orders");
    expect(within(screen.getByRole("navigation", { name: "Status" })).getByRole("link", { name: "All 6" })).toBeTruthy();
  });

  it("finds orders by their Malay title only when the page is in Malay (GI-37)", async () => {
    jar.set("icqs-locale", "ms");
    await renderPage({ q: "tangki air pam" });
    expect(screen.getByRole("status").textContent).toMatch(/^1 /);
    cleanup();
    jar.delete("icqs-locale");
    await renderPage({ q: "tangki air pam" });
    expect(screen.getByRole("status").textContent).toMatch(/^0 /);
  });

  it("finds orders by their meter's Malay name (GI-37)", async () => {
    jar.set("icqs-locale", "ms");
    await renderPage({ q: "lampu LP-2" });
    expect(screen.getByRole("status").textContent).toMatch(/^1 /);
  });
});

describe("createdText", () => {
  it("says 'today' with the time for a new order, else the date", () => {
    expect(createdText({ createdAt: "2026-12-02T09:12:00+08:00", isNew: true })).toBe("created today, 09:12");
    expect(createdText({ createdAt: "2026-11-29T08:40:00+08:00", isNew: false })).toBe("created 29 Nov");
  });
});
