// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CarbonCalculator, parseEntry } from "@/components/energy/CarbonCalculator";
import { EnergyScreen } from "@/components/energy/EnergyScreen";
import { PortfolioOverview } from "@/components/overview/PortfolioOverview";
import { getEnergyOverview } from "@/server/energy";
import type { PortfolioOverview as Overview } from "@/server/monitoring";

// GI-33: the Energy & carbon page, the calculator and the overview cards.

const energy = getEnergyOverview();
afterEach(cleanup);

const text = (el: Element) => el.textContent?.replace(/\s+/g, " ").trim() ?? "";
const resultFor = (label: string) => screen.getByText(label).parentElement?.querySelector("dd")?.textContent;

describe("EnergyScreen", () => {
  it("compares the pilot site with all 19 complexes and names no other one", () => {
    render(<EnergyScreen energy={energy} />);
    const table = screen.getByRole("table", { name: "Energy consumption and emissions compared with all ICQS complexes" });
    const rows = within(table).getAllByRole("row").slice(1).map(text);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toBe("Bangunan Sultan Iskandar30,627,64022,633.858.9%");
    expect(rows[1]).toBe("All 19 ICQS complexes52,017,08938,440.6100.0%");
    expect(document.body.textContent).not.toMatch(/KSAB|BKH|Abu Bakar|Kayu Hitam/);
  });

  it("shows the pilot site's yearly figures", () => {
    render(<EnergyScreen energy={energy} />);
    expect(screen.getByText(/^Monthly energy consumption of Bangunan Sultan Iskandar, 2026/)).toBeTruthy();
    expect(screen.getByText("30.63 GWh")).toBeTruthy();
    expect(screen.getByText("22,634 tCO₂e")).toBeTruthy();
  });

  it("lists 12 months of consumption", () => {
    render(<EnergyScreen energy={energy} />);
    const table = screen.getByRole("table", { name: "Monthly energy consumption and emissions" });
    const rows = within(table).getAllByRole("row").slice(1).map(text);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toMatch(/^Jan2,522,6971,864.3$/);
    expect(rows[11]).toMatch(/^Dec2,584,5151,910.0$/);
  });
});

describe("CarbonCalculator", () => {
  const presets = [
    { id: "a", label: "A", kWh: 1000 },
    { id: "b", label: "B", kWh: 2000 },
  ];

  it("recalculates from the preset, the kWh and the saving", () => {
    render(<CarbonCalculator presets={presets} />);
    expect(resultFor("Emissions before saving")).toBe("739 kg CO₂e");
    expect(resultFor("Electricity avoided")).toBe("150 kWh");
    fireEvent.change(screen.getByLabelText("Start from"), { target: { value: "b" } });
    expect(resultFor("Emissions before saving")).toBe("1,478 kg CO₂e");
    fireEvent.change(screen.getByLabelText("Electricity use (kWh)"), { target: { value: "10,000" } });
    fireEvent.change(screen.getByLabelText("Saving (%)"), { target: { value: "20" } });
    expect((screen.getByLabelText("Start from") as HTMLSelectElement).value).toBe("custom");
    expect(resultFor("Emissions avoided")).toBe("1,478 kg CO₂e");
    expect(resultFor("Cost avoided")).toBe("RM 908");
  });

  it("shows an error instead of a result for a bad entry", () => {
    render(<CarbonCalculator presets={presets} />);
    fireEvent.change(screen.getByLabelText("Saving (%)"), { target: { value: "120" } });
    expect(screen.getByText("Enter a saving between 0 and 100%")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Electricity use (kWh)"), { target: { value: "" } });
    expect(screen.getByText("Enter the electricity use in kWh, e.g. 1,000,000")).toBeTruthy();
    expect(screen.queryByText("Emissions avoided")).toBeNull();
  });

  it("reads separators and rejects text", () => {
    expect(parseEntry("1,000,000")).toBe(1_000_000);
    expect(parseEntry(" ")).toBeNaN();
    expect(parseEntry(" 7.5 ")).toBe(7.5);
    for (const bad of ["12a", "7,5", "0,050", "1,00", "1 5", "0x10", "1e3", "1,2345", "."]) expect(parseEntry(bad), bad).toBeNaN();
    expect(parseEntry("-5")).toBe(-5);
  });
});

describe("overview energy cards", () => {
  it("shows energy consumption and emissions, linked to the page", () => {
    const none = { critical: 0, high: 0, medium: 0, low: 0, total: 0 };
    const overview = {
      spend: { pilotComplexCount: 1, portfolioComplexCount: 19, otherComplexCount: 0, otherShareOfPortfolio: 0, otherAnnualRM: 0, pilotAnnualRM: 1, portfolioAnnualRM: 1 },
      period: { from: "2026-11-26", to: "2026-12-02" },
      openAnomalies: none,
      activeWorkOrders: { total: 0, open: 0, inProgress: 0 },
      savings: { savedRM: 0, avoidedTCO2e: 0, resolvedCount: 0 },
      complexes: [],
      excess: { rmPerDay: 0, ongoingCount: 0, actFirst: null },
      latestAnomalies: [],
    } as unknown as Overview;
    render(<PortfolioOverview overview={overview} energy={energy} />);
    const cards = within(screen.getByRole("region", { name: "Electricity and carbon" }));
    expect(cards.getByText("30.63 GWh")).toBeTruthy();
    expect(cards.getByText("22,634 tCO₂e")).toBeTruthy();
    expect(cards.getByText("Energy consumption, 2026 (BSI Johor)")).toBeTruthy();
    expect(cards.getAllByText("Demo baseline")).toHaveLength(2);
    expect(cards.getByRole("link").getAttribute("href")).toBe("/energy");
  });
});
