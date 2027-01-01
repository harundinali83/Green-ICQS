// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SolarScreen } from "@/components/solar/SolarScreen";
import { getSolarOverview } from "@/server/solar";

// GI-36: the Solar page.

afterEach(cleanup);
const rowsOf = (name: string) => within(screen.getByRole("table", { name })).getAllByRole("row").slice(1);

/** The text of the headline card with this label. */
const card = (label: string) => screen.getByText(label).parentElement?.textContent;

describe("SolarScreen", () => {
  it("says the system is planned and its figures projected", () => {
    render(<SolarScreen solar={getSolarOverview()} />);
    expect(screen.getByText("Planned, not installed.")).toBeTruthy();
    expect(screen.getByText("Projected")).toBeTruthy();
  });

  it("starts at 30% and follows the chosen share", () => {
    render(<SolarScreen solar={getSolarOverview()} />);
    expect(screen.getByText("9.19 GWh")).toBeTruthy();
    expect(card("Grid bill avoided a year")).toContain("RM 4.17M");
    expect(card("Estimated net saving a year under SARE")).toContain("RM 647,441");
    expect(screen.getByText(/12 of 12 months reach/)).toBeTruthy();
    expect(screen.getByText("6,790 tCO₂e")).toBeTruthy();
    const before = rowsOf("Solar by month")[0].textContent;

    fireEvent.click(screen.getByRole("radio", { name: "25%" }));
    expect(screen.getByText("7.66 GWh")).toBeTruthy();
    expect(card("Estimated net saving a year under SARE")).toContain("RM 539,534");
    expect(screen.getByText(/4 of 12 months reach/)).toBeTruthy();
    expect(screen.getByText("5,658,456 kg CO₂e")).toBeTruthy();
    expect(rowsOf("Solar by month")[0].textContent).not.toBe(before);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Dec 5");
  });

  it("says the RM figures rest on an assumed price and the average tariff", () => {
    render(<SolarScreen solar={getSolarOverview()} />);
    expect(card("Estimated net saving a year under SARE")).toContain("Assumes solar costs RM 0.384/kWh");
    expect(card("Grid bill avoided a year")).toContain("average tariff");
    expect(screen.getByText("The RM figures are estimates.").parentElement?.textContent).toContain("or a loss");
  });

  it("marks each month against the target and lists the whole range", () => {
    render(<SolarScreen solar={getSolarOverview()} />);
    fireEvent.click(screen.getByRole("radio", { name: "25%" }));
    const months = rowsOf("Solar by month");
    expect(months).toHaveLength(12);
    expect(months[1].textContent).toContain("On target");
    expect(months[11].textContent).toContain("Below target");
    expect(rowsOf("Yearly solar savings across the target range")).toHaveLength(3);
  });
});
