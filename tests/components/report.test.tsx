// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import type { Role } from "@/domain/enums";
import { estimateSavings } from "@/domain/savings";
import type { WorkOrderResolution } from "@/domain/types";
import { transitionWorkOrder, type NewWorkOrder } from "@/domain/workOrder";
import { seededRepositories } from "../server/seed-repos";

// GI-26 acceptance criteria:
// - print styles hide the header controls and keep tables on whole pages;
// - every figure has its assumption visible on the same page;
// - the totals row equals the sum of the rows;
// - the subtitle and the progress-to-target panel say the figures are MVP
//   estimates on synthetic data (ARCHITECTURE.md 6.3).
// Plus: the seed with WO-031 resolved renders the mockup figures, the period
// selector is in the URL, the Reviewer sees the read-only banner, and an
// empty period says so.

const DEMO_NOW = "2026-12-02T23:59:59+08:00";
const TODAY = "2026-12-02";

let repos: Repositories;
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data")>()),
  getRepositories: () => repos,
}));
vi.mock("@/server/clock", () => ({ now: () => new Date(DEMO_NOW) }));

const { ReportScreen, lastDayText, reportSubtitle, splitAssumption, READ_ONLY_BANNER, EMPTY_ACTIONS } = await import(
  "@/components/report/ReportScreen"
);
const { parseReportQuery, reportHref, periodRange, addDays } = await import("@/components/report/reportQuery");
const { getSavingsReport, DEFAULT_REPORT_FROM } = await import("@/server/reporting");
const { ROLE_COOKIE } = await import("@/server/auth");
const { default: ReportPage } = await import("@/app/report/page");

/** Creates WO-031 from A-101 and resolves it on 2 Dec 2026: 1,840 kWh/day × 30 days. */
async function resolveWo031(r: Repositories): Promise<void> {
  const id = randomUUID();
  const at = "2026-12-02T09:00:00+08:00";
  const order: NewWorkOrder = {
    id,
    anomalyId: "ahu-overconsumption:bsi-ahu-3:2026-11-27T14:00:00+08:00",
    anomalyLabel: "A-101",
    complexId: "bsi-johor",
    meterId: "bsi-ahu-3",
    title: "Fix AHU-3 overconsumption",
    severity: "critical",
    status: "Open",
    assigneeTeamId: null,
    dueDate: null,
    raisedByRole: "FacilityManager",
    createdAt: at,
    startedAt: null,
    resolvedAt: null,
    updatedAt: at,
  };
  await r.workOrders.create({
    order,
    steps: [],
    event: { workOrderId: id, fromStatus: null, toStatus: "Open", actorRole: "FacilityManager", at },
  });
  const started = transitionWorkOrder(order, "InProgress", { now: "2026-12-02T10:00:00+08:00", actorRole: "MaintenanceLead" });
  await r.workOrders.transition(started);
  const resolved = transitionWorkOrder(started.order, "Resolved", { now: "2026-12-02T16:00:00+08:00", actorRole: "MaintenanceLead" });
  const resolution: WorkOrderResolution = {
    ...estimateSavings({ workOrderId: id, unit: "kWh", perDay: 1840 }),
    summary: "Replaced filters and reset the VSD.",
    resolvedOn: "2026-12-02",
    rootCause: "clogged-filters",
    verified: true,
  };
  await r.workOrders.resolve(resolved, resolution);
}

function deps() {
  return { repos, now: () => new Date(DEMO_NOW) };
}

async function renderScreen(range?: { from: string; to: string }, role: Role = "FacilityManager") {
  const report = await getSavingsReport(range, deps());
  render(<ReportScreen report={report} period="pilot" role={role} today={TODAY} />);
  return report;
}

/** Renders the page for a query as `role`: the Suspense boundary's child, awaited. */
async function renderPage(query: Record<string, string> = {}, role?: Role) {
  if (role) jar.set(ROLE_COOKIE, role);
  const props = { params: Promise.resolve({}), searchParams: Promise.resolve(query) } as PageProps<"/report">;
  const suspense = ReportPage(props) as ReactElement<{ children: ReactElement }>;
  const view = suspense.props.children as ReactElement<PageProps<"/report">>;
  const render_ = view.type as (p: PageProps<"/report">) => Promise<ReactElement>;
  return render(await render_(view.props));
}

const table = () => screen.getByRole("table", { name: /Resolved actions/ });
const textOf = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
/** A table row's cells, or a list item's spans, joined by single spaces. */
const rowText = (row: Element) =>
  [...row.querySelectorAll(row.tagName === "TR" ? "th, td" : ":scope > div > span")].map(textOf).join(" ");
/** A KPI card's text: label, value, detail and basis. */
const kpi = (label: string) => textOf(screen.getByText(label).parentElement!);
const num = (text: string) => Number(text.replace(/[^\d.]/g, ""));

beforeEach(async () => {
  repos = seededRepositories();
  await resolveWo031(repos);
  jar.clear();
});
afterEach(cleanup);

// ---------------------------------------------------------------- the URL

describe("reportQuery", () => {
  it("parses the period, falling back to the pilot for anything unknown", () => {
    expect(parseReportQuery({})).toBe("pilot");
    expect(parseReportQuery({ period: "30d" })).toBe("30d");
    expect(parseReportQuery({ period: ["7d", "30d"] })).toBe("7d");
    expect(parseReportQuery({ period: "year" })).toBe("pilot");
  });

  it("leaves the default out of the URL", () => {
    expect(reportHref("pilot")).toBe("/report");
    expect(reportHref("30d")).toBe("/report?period=30d");
  });

  it("covers today and the days before it, never before the pilot began", () => {
    expect(addDays("2026-12-02", -6)).toBe("2026-11-26");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(periodRange("pilot", TODAY, DEFAULT_REPORT_FROM)).toEqual({ from: "2026-10-01", to: TODAY });
    expect(periodRange("30d", TODAY, DEFAULT_REPORT_FROM)).toEqual({ from: "2026-11-03", to: TODAY });
    expect(periodRange("7d", TODAY, DEFAULT_REPORT_FROM)).toEqual({ from: "2026-11-26", to: TODAY });
    expect(periodRange("30d", "2026-10-10", DEFAULT_REPORT_FROM)).toEqual({ from: "2026-10-01", to: "2026-10-10" });
    expect(periodRange("pilot", "2026-09-15", DEFAULT_REPORT_FROM)).toEqual({ from: "2026-09-15", to: "2026-09-15" });
  });
});

// ------------------------------------------------------------- the figures

describe("ReportScreen on the seed with WO-031 resolved", () => {
  it("shows the mockup's KPIs: RM 39,455, 79,200 kWh ≈ 285 GJ, 660 m³, 58.5 tCO₂e", async () => {
    await renderScreen();
    expect(kpi("Cost avoided (est.)")).toMatch(/^Cost avoided \(est\.\)RM 39,455\+RM 25,061 from WO-031 today ?Basis:/);
    expect(kpi("Electricity avoided")).toMatch(/^Electricity avoided79,200 kWh≈ 285 GJ ?Basis:/);
    expect(kpi("Water avoided")).toMatch(/^Water avoided660 m³1 leak repair ?Basis:/);
    expect(kpi("Emissions avoided")).toMatch(/^Emissions avoided58\.5 tCO₂eelectricity only ?Basis:/);
  });

  it("lists the resolved actions newest first, with New on WO-031 and — for water tCO₂e", async () => {
    await renderScreen();
    const rows = within(table()).getAllByRole("row").slice(1, -1);
    expect(rows.map(rowText)).toEqual([
      "WO-031 · Fix AHU-3 overconsumption New BSI Johor 2 Dec 55,200 kWh RM 25,061 40.8",
      expect.stringMatching(/^WO-027 · .* BSI Johor 12 Nov 7,800 kWh RM 3,541 5\.8$/),
      expect.stringMatching(/^WO-025 · .* BKH 4 Nov 16,200 kWh RM 7,355 12\.0$/),
      expect.stringMatching(/^WO-022 · .* KSAB 28 Oct 660 m³ RM 3,498 —$/),
    ]);
    expect(within(rows[0]).getByRole("link", { name: /WO-031/ }).getAttribute("href")).toBe("/work-orders/WO-031");
  });

  it("has a totals row equal to the sum of the rows", async () => {
    const report = await renderScreen();
    const rows = within(table()).getAllByRole("row");
    const body = rows.slice(1, -1);
    const total = rows[rows.length - 1];
    const cells = (row: Element) => within(row as HTMLElement).getAllByRole("cell");

    expect(rowText(total)).toBe("Total 79,200 kWh · 660 m³ RM 39,455 58.5");
    const sumOf = (col: number) => body.reduce((s, r) => s + (cells(r)[col].textContent === "—" ? 0 : num(cells(r)[col].textContent ?? "")), 0);
    // Columns after the row header: complex, resolved, avoided, RM, tCO₂e.
    expect(num(cells(total)[1].textContent ?? "")).toBe(sumOf(3));
    // Each row is rounded to 0.1 t, so the printed rows may differ from the total by up to 0.05 t each.
    expect(Math.abs(Number(cells(total)[2].textContent) - sumOf(4))).toBeLessThanOrEqual(0.05 * report.actions.length + 1e-9);
    expect(report.totals.avoidedTCO2e).toBeCloseTo(report.actions.reduce((s, a) => s + a.avoidedTCO2e, 0), 9);
    // And the unrounded data agree too, so rounding never breaks the sum.
    const sum = report.actions.reduce((s, a) => s + a.savedRM, 0);
    expect(report.totals.savedRM).toBeCloseTo(sum, 9);
  });

  it("shows savings by complex, most saved first", async () => {
    await renderScreen();
    const section = screen.getByRole("heading", { name: "Savings by complex" }).closest("section")!;
    expect(within(section).getAllByRole("listitem").map(rowText)).toEqual([
      "BSI Johor RM 28,602 · 2 actions",
      "BKH RM 7,355 · 1 action",
      "KSAB RM 3,498 · 1 action",
    ]);
  });

  it("shows progress toward the target: RM 0.48M / yr, 12.0% of the lower target, 3 of 19 complexes", async () => {
    await renderScreen();
    const panel = screen.getByRole("heading", { name: "Progress toward the annual target" }).closest("section")!;
    expect(textOf(panel)).toContain("RM 4.0M – RM 5.3M per year");
    expect(textOf(panel)).toContain("RM 0.48M / yr annualised run-rate");
    expect(textOf(panel)).toContain("12.0% of the lower target · pilot covers 3 of 19 complexes (82.6% of spend)");
    expect(within(panel).getByRole("img").getAttribute("aria-label")).toBeTruthy();
  });

  it("shows the three policy cards, with the period's tCO₂e and the water work orders", async () => {
    await renderScreen();
    const section = screen.getByRole("heading", { name: "Policy alignment" }).closest("section")!;
    const text = textOf(section);
    expect(text).toContain("EECA 2024 · ISO 50001");
    expect(text).toContain("21,600 GJ/yr threshold");
    expect(text).toContain("58.5 tCO₂e avoided in this period");
    expect(text).toMatch(/WST 2040.*\(WO-022, WO-030\)/);
  });
});

// ---------------------------------------------------- acceptance criteria

describe("GI-26 acceptance criteria", () => {
  it("says MVP estimates on synthetic data in the subtitle and the progress panel", async () => {
    const report = await renderScreen();
    expect(reportSubtitle(report)).toBe(
      "Pilot complexes · 1 Oct – 2 Dec 2026 · 4 resolved actions · MVP estimates on synthetic data",
    );
    expect(screen.getByText(reportSubtitle(report))).toBeTruthy();
    const panel = screen.getByRole("heading", { name: "Progress toward the annual target" }).closest("section")!;
    expect(textOf(panel)).toContain("MVP estimates on synthetic data");
  });

  it("puts every figure's assumption on the page: each KPI's basis and the full list", async () => {
    const report = await renderScreen();
    const page = textOf(document.body);
    // Each KPI card names its factors.
    expect(page).toContain("Basis: RM 0.454/kWh, RM 5.30/m³, 30 days of excess avoided per action");
    expect(page).toContain("Basis: 30 days of excess avoided per action; 1 kWh = 0.0036 GJ");
    expect(page).toContain("Basis: 0.739 kgCO₂e/kWh grid factor");
    // Every assumption from the service is listed, with its source.
    const section = screen.getByRole("heading", { name: "Assumptions behind these numbers" }).closest("section")!;
    for (const line of report.assumptions) {
      const { name, value } = splitAssumption(line);
      expect(within(section).getByText(name)).toBeTruthy();
      expect(textOf(section)).toContain(value);
    }
    expect(textOf(section)).toContain("RM 0.454/kWh · Energy Commission RP4 base tariff, Peninsular Malaysia, Jul 2025–Dec 2027");
    expect(textOf(section)).toContain("Hour-of-week median, trailing 4 weeks, per meter");
    expect(textOf(section)).toContain("daily excess avoided × 365");
  });

  it("marks the controls and the app header to be hidden in print, and keeps tables whole", async () => {
    await renderScreen();
    const root = document.querySelector("[data-print-report]");
    expect(root).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print / save as PDF" }).className).toContain("print:hidden");
    expect(screen.getByRole("navigation", { name: "Report period" }).className).toContain("print:hidden");
    expect(table().closest("section")!.className).toContain("print:break-inside-avoid");
    expect(table().querySelector("tfoot")).toBeTruthy();

    const css = readFileSync("src/app/globals.css", "utf8");
    const print = css.slice(css.indexOf("@media print"));
    expect(print).toMatch(/body:has\(\[data-print-report\]\) header\.on-dark \{\s*display: none;/);
    expect(print).toMatch(/\[data-print-report\] thead \{\s*display: table-header-group;/);
    expect(print).toMatch(/\[data-print-report\] tr \{\s*break-inside: avoid;/);
  });
});

// ---------------------------------------------------------- the page itself

describe("/report", () => {
  it("shows the Reviewer the read-only banner, and other roles none", async () => {
    await renderPage({}, "Reviewer");
    expect(screen.getByRole("note").textContent).toContain(READ_ONLY_BANNER);
    cleanup();
    await renderPage({}, "FacilityManager");
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("defaults to the whole pilot and marks the period link as current", async () => {
    await renderPage();
    const nav = screen.getByRole("navigation", { name: "Report period" });
    expect(within(nav).getByRole("link", { current: "page" }).textContent).toBe("Since pilot start");
    expect(kpi("Cost avoided (est.)")).toContain("RM 39,455");
  });

  it("narrows the figures to the period in the URL", async () => {
    await renderPage({ period: "7d" });
    // Only WO-031 (2 Dec) falls in 26 Nov – 2 Dec.
    expect(screen.getByText(/26 Nov – 2 Dec 2026 · 1 resolved action ·/)).toBeTruthy();
    expect(within(table()).getAllByRole("row")).toHaveLength(3);
    expect(rowText(within(table()).getAllByRole("row")[2])).toBe("Total 55,200 kWh RM 25,061 40.8");
  });
});

// ---------------------------------------------------- edges and wording

describe("an empty period", () => {
  it("says no actions were resolved and shows zeros", async () => {
    await renderScreen({ from: "2026-11-20", to: "2026-11-25" });
    expect(screen.getByText(EMPTY_ACTIONS)).toBeTruthy();
    expect(screen.getByText("No savings in this period.")).toBeTruthy();
    expect(kpi("Cost avoided (est.)")).toMatch(/^Cost avoided \(est\.\)RM 00 resolved actions ?Basis:/);
    expect(screen.queryByText("New")).toBeNull();
  });
});

describe("lastDayText", () => {
  it("says 'today' only when the period ends on the demo date", async () => {
    const report = await getSavingsReport(undefined, deps());
    expect(lastDayText(report, TODAY)).toBe("+RM 25,061 from WO-031 today");
    expect(lastDayText(report, "2026-12-03")).toBe("+RM 25,061 from WO-031 on 2 Dec");
    const earlier = await getSavingsReport({ from: "2026-10-01", to: "2026-11-30" }, deps());
    expect(lastDayText(earlier, TODAY)).toBeNull();
  });
});

describe("splitAssumption", () => {
  it("separates the name, the value and the demo caveat", () => {
    expect(splitAssumption("Water tariff: RM 2.80/m³ (demo value, confirm with the state water operator)")).toEqual({
      name: "Water tariff",
      value: "RM 2.80/m³",
      caveat: "demo value, confirm with the state water operator",
    });
    expect(splitAssumption("Duration avoided: 30 days of excess per resolved anomaly (demo assumption)")).toEqual({
      name: "Duration avoided",
      value: "30 days of excess per resolved anomaly",
      caveat: "demo assumption",
    });
    expect(splitAssumption("Annualising: daily excess avoided × 365")).toEqual({
      name: "Annualising",
      value: "daily excess avoided × 365",
    });
  });

  it("separates a confirmed factor's source, and leaves other brackets in the value", () => {
    expect(splitAssumption("Water tariff: RM 5.30/m³ (Ranhill SAJ non-domestic tariff above 35 m³, from Aug 2025)")).toEqual({
      name: "Water tariff",
      value: "RM 5.30/m³",
      source: "Ranhill SAJ non-domestic tariff above 35 m³, from Aug 2025",
    });
    expect(splitAssumption("Energy: 1 kWh = 0.0036 GJ (3.6 MJ); water adds no energy")).toEqual({
      name: "Energy",
      value: "1 kWh = 0.0036 GJ (3.6 MJ); water adds no energy",
    });
  });
});
