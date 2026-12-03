// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import type { Role } from "@/domain/enums";
import type { RecoveryCheck } from "@/domain/workOrder";
import { seededRepositories } from "../server/seed-repos";

// GI-25 acceptance criteria:
// - if verification fails, the dialog says so and asks for confirmation
//   ("Resolve anyway") before resolving;
// - the savings shown equal what is stored after resolving;
// - after resolving, the order appears in the report's resolved actions with
//   its stored savings.
//
// The page and the real server action run against the seed in memory at the
// demo date (2 Dec 2026), as in the create-dialog tests (GI-22): next/headers
// is a cookie jar (the role), next/cache a no-op, the router a spy, and
// showModal() is stubbed because jsdom has none.

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: () => {},
  revalidateTag: () => {},
  cacheLife: () => {},
  cacheTag: () => {},
}));
vi.mock("next/server", () => ({ connection: async () => {} }));

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => router,
}));

let repos: Repositories;
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data")>()),
  getRepositories: () => repos,
}));

const { ROLE_COOKIE } = await import("@/server/auth");
const { ToastProvider } = await import("@/components/ui/Toast");
const { default: WorkOrderPage } = await import("@/app/work-orders/[id]/page");
const { createWorkOrder, startWork, getWorkOrderDetail } = await import("@/server/workOrders");
const { getSavingsReport } = await import("@/server/reporting");
const { ResolveWorkOrderDialog, recoveryWarning, savingsSummary } = await import(
  "@/components/workOrders/ResolveWorkOrderDialog"
);

const showModal = vi.fn(function (this: HTMLDialogElement) {
  this.setAttribute("open", "");
});

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

beforeEach(() => {
  repos = seededRepositories();
  jar.clear();
  router.push.mockClear();
  router.replace.mockClear();
  showModal.mockClear();
});
afterEach(cleanup);

/** WO-031 from A-101 (GI-22), optionally started. */
async function createWo031({ start = true } = {}): Promise<string> {
  const { order } = await createWorkOrder(
    "A-101",
    { title: "Fix AHU-3 overconsumption", assigneeTeamId: "mechanical-team-a", dueDate: "2026-12-04" },
    "FacilityManager",
  );
  if (start) await startWork(order.id, "MaintenanceLead");
  return order.id;
}

/** The work-order page for `id` with `query`, as `role`, inside the toast provider. */
async function renderPage(id: string, query: Record<string, string>, role: Role = "MaintenanceLead") {
  jar.set(ROLE_COOKIE, role);
  const props = {
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(query),
  } as PageProps<"/work-orders/[id]">;
  const suspense = WorkOrderPage(props) as ReactElement<{ children: ReactElement }>;
  const view = suspense.props.children as ReactElement<PageProps<"/work-orders/[id]">>;
  const render_ = view.type as (p: PageProps<"/work-orders/[id]">) => Promise<ReactElement>;
  const page = await render_(view.props);
  return render(<ToastProvider>{page}</ToastProvider>);
}

const dialog = () => screen.queryByRole("dialog", { name: "Mark WO-031 resolved" });
const box = () => within(dialog() as HTMLElement);

function field(name: string | RegExp): HTMLInputElement {
  return box().getByLabelText(name) as HTMLInputElement;
}

function errorOf(control: HTMLElement): string | null {
  const ids = control.getAttribute("aria-describedby")?.split(" ") ?? [];
  const texts = ids.map((id) => document.getElementById(id)?.textContent ?? "");
  return texts.join(" ").trim() || null;
}

/** The submit button, whatever its label ("Mark resolved" or "Resolve anyway"). */
function submitButton(): HTMLButtonElement {
  return box().getByRole("button", { name: /^(Mark resolved|Resolve anyway|Resolving…)$/ }) as HTMLButtonElement;
}

async function submit() {
  await act(async () => {
    fireEvent.click(submitButton());
  });
}

function fill({ summary = "Replaced pre-filters and returned the VSD to BMS control.", rootCause = "faulty-vsd" } = {}) {
  fireEvent.change(field("What was done"), { target: { value: summary } });
  fireEvent.change(field("Root cause"), { target: { value: rootCause } });
}

describe("Mark resolved dialog: opening", () => {
  it("opens modally from ?resolve=1 on an In progress order, as the mockup", async () => {
    await createWo031();
    await renderPage("WO-031", { resolve: "1" });
    expect(dialog()).toBeTruthy();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(box().getByText("Fix AHU-3 overconsumption · BSI Johor")).toBeTruthy();

    expect(field("What was done").value).toBe("");
    expect(document.activeElement).toBe(field("What was done"));
    expect(field("Resolved on").value).toBe("2026-12-02");
    expect(field("Resolved on").max).toBe("2026-12-02");

    const causes = within(field("Root cause")).getAllByRole("option").map((o) => o.textContent);
    expect(causes).toEqual([
      "Choose a root cause…",
      "Clogged filters",
      "Faulty or uncontrolled VSD",
      "Stuck damper",
      "Wrong set-point",
      "Leak",
      "Schedule override",
      "Other",
    ]);
    expect(field(/AHU-3 consumption is back within 10% of baseline/)).toBeTruthy();
    expect(box().getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(box().getByText("How this is calculated")).toBeTruthy();
  });

  it("is not shown without ?resolve=1", async () => {
    await createWo031();
    await renderPage("WO-031", {});
    expect(dialog()).toBeNull();
  });

  it("is not shown to the Reviewer", async () => {
    await createWo031();
    await renderPage("WO-031", { resolve: "1" }, "Reviewer");
    expect(dialog()).toBeNull();
  });

  it("is not shown on an Open order", async () => {
    await createWo031({ start: false });
    await renderPage("WO-031", { resolve: "1" });
    expect(dialog()).toBeNull();
  });

  it("is not shown on a resolved order (WO-022)", async () => {
    await renderPage("WO-022", { resolve: "1" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Mark resolved dialog: closing", () => {
  it("Escape, Cancel and × go back to the order without ?resolve=1", async () => {
    await createWo031();
    await renderPage("WO-031", { resolve: "1" });
    fireEvent(dialog() as HTMLElement, new Event("cancel", { cancelable: true }));
    fireEvent.click(box().getByRole("button", { name: "Cancel" }));
    fireEvent.click(box().getByRole("button", { name: "Close" }));
    expect(router.replace).toHaveBeenCalledTimes(3);
    for (const [href] of router.replace.mock.calls) expect(href).toBe("/work-orders/WO-031");
  });
});

describe("Mark resolved dialog: verification", () => {
  it("says so when the check fails, leaves 'verified' off and asks to resolve anyway", async () => {
    await createWo031();
    const detail = (await getWorkOrderDetail("WO-031"))!;
    const recovery = detail.savings.kind === "estimate" ? detail.savings.recovery : null;
    // A-101 is still live at the demo date, so AHU-3 has not recovered.
    expect(recovery?.status).toBe("not-recovered");

    await renderPage("WO-031", { resolve: "1" });
    const warning = box().getByText(/^Verification failed: AHU-3 was more than 10% above baseline/);
    expect(field(/AHU-3 consumption is back/).checked).toBe(false);
    const button = submitButton();
    expect(button.textContent).toBe("Resolve anyway");
    expect(errorOf(button)).toBe(warning.textContent);
  });

  it("resolves as not verified after the confirmation", async () => {
    const id = await createWo031();
    await renderPage("WO-031", { resolve: "1" });
    fill();
    await submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/work-orders/WO-031", { scroll: false }));
    const stored = await repos.workOrders.resolution(id);
    expect(stored?.verified).toBe(false);
  });

  it("prefills 'verified' and offers Mark resolved when the check passes", async () => {
    const recovery: RecoveryCheck = { status: "recovered", hours: [] };
    render(
      <ToastProvider>
        <ResolveWorkOrderDialog
          workOrderId="00000000-0000-4000-8000-000000000000"
          label="WO-031"
          subtitle="Fix AHU-3 overconsumption · BSI Johor"
          meterName="AHU-3"
          unit="kWh"
          today="2026-12-02"
          savings={{
            kind: "estimate",
            unit: "kWh",
            perDay: 1840,
            recovery,
            estimate: {
              workOrderId: "00000000-0000-4000-8000-000000000000",
              avoidedKWh: 55200,
              avoidedM3: 0,
              savedRM: 28152,
              avoidedKgCO2e: 41952,
              assumptions: ["Duration avoided: 30 days"],
            },
          }}
          closeHref="/work-orders/WO-031"
        />
      </ToastProvider>,
    );
    expect(field(/AHU-3 consumption is back/).checked).toBe(true);
    expect(submitButton().textContent).toBe("Mark resolved");
    expect(box().queryByText(/^Verification/)).toBeNull();
  });

  it("words a check without enough data differently", () => {
    expect(recoveryWarning(null, "AHU-3")).toMatch(/^Verification could not be completed: AHU-3/);
    expect(recoveryWarning({ status: "insufficient-data", hours: [] }, "AHU-3")).toMatch(
      /^Verification could not be completed/,
    );
    expect(recoveryWarning({ status: "recovered", hours: [] }, "AHU-3")).toBeNull();
  });
});

describe("savingsSummary", () => {
  const figures = { savedRM: 1848, avoidedKWh: 0, avoidedM3: 660, avoidedKgCO2e: 0 };
  it("gives a water order RM and m³ only", () => {
    expect(savingsSummary(figures, "m3")).toBe("RM 1,848 · 660 m³");
  });
});

describe("Mark resolved dialog: submitting", () => {
  it("shows the server's field errors beside each field and resolves nothing", async () => {
    const id = await createWo031();
    await renderPage("WO-031", { resolve: "1" });
    fireEvent.change(field("What was done"), { target: { value: "   " } });
    fireEvent.change(field("Resolved on"), { target: { value: "2026-12-03" } });
    await submit();

    await waitFor(() => expect(errorOf(field("What was done"))).toBe("Add a summary of what was done"));
    expect(field("What was done").getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(field("Root cause"))).toBe("Choose a root cause");
    expect(errorOf(field("Resolved on"))).toBe("Resolved date cannot be in the future");
    expect(router.replace).not.toHaveBeenCalled();
    expect((await repos.workOrders.get(id))?.status).toBe("InProgress");
  });

  it("stores the savings it showed, toasts them, and the report lists the order", async () => {
    const id = await createWo031();
    await renderPage("WO-031", { resolve: "1" });
    const savings = box().getByRole("region", { name: "Savings estimate" });
    const shown = within(savings).getAllByText(/^(RM |[\d,]+ kWh$|[\d.]+ tCO₂e$)/).map((el) => el.textContent);
    expect(shown).toEqual(["RM 25,061", "55,200 kWh", "40.8 tCO₂e"]);

    fill({ rootCause: "clogged-filters" });
    fireEvent.click(field(/AHU-3 consumption is back/));
    await submit();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/work-orders/WO-031", { scroll: false }));

    const stored = (await repos.workOrders.resolution(id))!;
    expect(stored).toMatchObject({
      summary: "Replaced pre-filters and returned the VSD to BMS control.",
      rootCause: "clogged-filters",
      resolvedOn: "2026-12-02",
      verified: true,
    });
    expect(savingsSummary(stored, "kWh")).toBe("RM 25,061 · 55,200 kWh · 40.8 tCO₂e");
    expect(screen.getByRole("status").textContent).toContain("WO-031 resolved");
    expect(screen.getByRole("status").textContent).toContain("RM 25,061 · 55,200 kWh · 40.8 tCO₂e recorded");

    const report = await getSavingsReport();
    const row = report.actions.find((a) => a.workOrderId === id);
    expect(row).toMatchObject({
      label: "WO-031",
      resolvedOn: "2026-12-02",
      savedRM: stored.savedRM,
      avoidedKWh: stored.avoidedKWh,
      avoidedKgCO2e: stored.avoidedKgCO2e,
    });
  });
});
