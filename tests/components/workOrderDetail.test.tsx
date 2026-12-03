// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import type { Role } from "@/domain/enums";
import { seededRepositories } from "../server/seed-repos";

// GI-24 acceptance criteria:
// - the actions shown depend on status and role (Open shows "Start work");
// - ticking a step or adding a note updates the page without a full reload;
// - a resolved order shows its recorded savings and no edit controls.
//
// The page and the real server actions run against the seed in memory at the
// demo date (2 Dec 2026), as in the create-dialog tests: next/headers is a
// cookie jar (the role) and next/cache a no-op, so the screen is updated by
// the components' own state, never by a reload.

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
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

let repos: Repositories;
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data")>()),
  getRepositories: () => repos,
}));

const { ROLE_COOKIE } = await import("@/server/auth");
const { ToastProvider } = await import("@/components/ui/Toast");
const { default: WorkOrderPage } = await import("@/app/work-orders/[id]/page");
const { createWorkOrder, getWorkOrderDetail } = await import("@/server/workOrders");
const { resolveWorkOrderHref, headerLine } = await import("@/components/workOrders/WorkOrderDetail");
const { stepDetail } = await import("@/components/workOrders/WorkOrderChecklist");

// Seeded orders (data/work-orders.json).
const WO_022 = "7c73aa9a-b324-4dab-82fa-0b4aa67444f5"; // Resolved

beforeEach(() => {
  repos = seededRepositories();
  jar.clear();
});
afterEach(cleanup);

/** The page for `id`, as `role`, inside the toast provider. */
async function renderPage(id: string, role: Role = "MaintenanceLead") {
  jar.set(ROLE_COOKIE, role);
  const props = { params: Promise.resolve({ id }), searchParams: Promise.resolve({}) } as PageProps<"/work-orders/[id]">;
  const suspense = WorkOrderPage(props) as ReactElement<{ children: ReactElement }>;
  const view = suspense.props.children as ReactElement<PageProps<"/work-orders/[id]">>;
  const render_ = view.type as (p: PageProps<"/work-orders/[id]">) => Promise<ReactElement>;
  const page = await render_(view.props);
  return render(<ToastProvider>{page}</ToastProvider>);
}

/** The demo's first step (GI-22): WO-031 from A-101. */
async function createWo031() {
  await createWorkOrder(
    "A-101",
    { title: "Fix AHU-3 overconsumption", assigneeTeamId: "mechanical-team-a", dueDate: "2026-12-04" },
    "FacilityManager",
  );
}

const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const steps = () => screen.getByRole("region", { name: "Recommended steps" });
const notes = () => screen.getByRole("region", { name: "Notes & activity" });

describe("getWorkOrderDetail", () => {
  it("finds an order by label or uuid, and nothing else", async () => {
    expect((await getWorkOrderDetail("WO-022"))?.order.id).toBe(WO_022);
    expect((await getWorkOrderDetail(WO_022))?.order.label).toBe("WO-022");
    expect(await getWorkOrderDetail("WO-999")).toBeNull();
    expect(await getWorkOrderDetail("not-an-id")).toBeNull();
  });

  it("gives WO-031 the mockup's header, linked anomaly and savings estimate", async () => {
    await createWo031();
    const detail = await getWorkOrderDetail("WO-031");
    expect(detail).not.toBeNull();
    const d = detail!;
    expect(d.order.status).toBe("Open");
    expect(headerLine(d)).toBe("BSI Johor · AHU-3, Zone A · Mechanical team A · due 4 Dec 2026");
    expect(d.anomaly).toMatchObject({ label: "A-101", ruleId: "ahu-overconsumption", live: true });
    expect(d.anomaly.title).toMatch(/^AHU-3 drawing \d+% above baseline$/);
    expect(d.savings.kind).toBe("estimate");
    expect(d.resolution).toBeNull();
    expect(d.checklist.readOnly).toBe(false);
  });

  it("gives a resolved order its stored savings and resolution", async () => {
    const d = (await getWorkOrderDetail("WO-022"))!;
    expect(d.savings.kind).toBe("stored");
    expect(d.resolution).not.toBeNull();
    expect(d.checklist.readOnly).toBe(true);
    // A-088 is outside the readings: no anomaly page to link to.
    expect(d.anomaly).toMatchObject({ label: "A-088", live: false, title: null });
  });
});

describe("stepDetail", () => {
  it("joins the done time and the note", () => {
    expect(stepDetail({ doneAt: "2026-12-02T09:55:00+08:00", note: "replaced" })).toBe("Done 2 Dec, 09:55 · replaced");
    expect(stepDetail({ doneAt: null, note: "seen" })).toBe("seen");
    expect(stepDetail({ doneAt: null, note: null })).toBeNull();
  });
});

describe("Work order screen: actions by status and role", () => {
  it("shows only Start work on an Open order", async () => {
    await createWo031();
    await renderPage("WO-031");
    expect(screen.getByRole("heading", { level: 1, name: "Fix AHU-3 overconsumption" })).toBeTruthy();
    expect(button("Start work")).toBeTruthy();
    expect(button("Move back to Open")).toBeNull();
    expect(screen.queryByRole("link", { name: "Mark resolved" })).toBeNull();
  });

  it("starts work in place: the buttons change to Move back to Open and Mark resolved", async () => {
    await createWo031();
    const view = await renderPage("WO-031");
    await act(async () => {
      fireEvent.click(button("Start work")!);
    });
    expect((await repos.workOrders.getByNumber(31))?.status).toBe("InProgress");
    // The page re-renders with the revalidated detail (here, by hand).
    jar.set(ROLE_COOKIE, "MaintenanceLead");
    view.unmount();
    await renderPage("WO-031");
    expect(button("Start work")).toBeNull();
    expect(button("Move back to Open")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mark resolved" }).getAttribute("href")).toBe(resolveWorkOrderHref("WO-031"));
    expect(screen.getByRole("listitem", { current: "step" }).textContent).toMatch(/In progress · current/);
  });

  it("shows Move back to Open and Mark resolved on an In progress order", async () => {
    await renderPage("WO-029");
    expect(button("Start work")).toBeNull();
    expect(button("Move back to Open")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mark resolved" })).toBeTruthy();
  });

  it("gives the Reviewer no buttons, no checkboxes and no note form", async () => {
    await renderPage("WO-029", "Reviewer");
    expect(button("Move back to Open")).toBeNull();
    expect(screen.queryByRole("link", { name: "Mark resolved" })).toBeNull();
    expect(within(steps()).queryAllByRole("checkbox")).toHaveLength(0);
    expect(within(notes()).queryByRole("textbox")).toBeNull();
    expect(screen.getByText(/this work order is read-only/)).toBeTruthy();
  });
});

describe("Work order screen: checklist and notes update in place", () => {
  it("ticking a step saves it, updates the progress and offers a note", async () => {
    await renderPage("WO-029");
    expect(within(steps()).getByText("2 of 5 done")).toBeTruthy();
    const unticked = within(steps())
      .getAllByRole("checkbox")
      .find((c) => !(c as HTMLInputElement).checked)!;
    await act(async () => {
      fireEvent.click(unticked);
    });
    expect(within(steps()).getByText("3 of 5 done")).toBeTruthy();
    expect((unticked as HTMLInputElement).checked).toBe(true);

    const note = within(steps()).getByLabelText(/Note on this step/);
    fireEvent.change(note, { target: { value: "Set-point matches design" } });
    await act(async () => {
      fireEvent.click(within(steps()).getByRole("button", { name: "Save note" }));
    });
    expect(within(steps()).queryByLabelText(/Note on this step/)).toBeNull();
    expect(within(steps()).getByText(/Set-point matches design/)).toBeTruthy();

    const saved = await repos.workOrders.steps((await repos.workOrders.getByNumber(29))!.id);
    expect(saved.filter((s) => s.doneAt !== null)).toHaveLength(3);
    expect(saved.some((s) => s.note === "Set-point matches design")).toBe(true);
  });

  it("adding a note puts it at the top of the feed and clears the box", async () => {
    await renderPage("WO-029");
    const box = within(notes()).getByLabelText("Add a note") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Waiting for the VSD spare part" } });
    await act(async () => {
      fireEvent.click(within(notes()).getByRole("button", { name: "Add note" }));
    });
    const first = within(notes()).getAllByRole("listitem")[0];
    expect(first.textContent).toMatch(/Maintenance Lead/);
    expect(first.textContent).toMatch(/Waiting for the VSD spare part/);
    expect(box.value).toBe("");
  });

  it("an empty note shows the error beside the box", async () => {
    await renderPage("WO-029");
    await act(async () => {
      fireEvent.click(within(notes()).getByRole("button", { name: "Add note" }));
    });
    expect(within(notes()).getByText("Write a note before adding it")).toBeTruthy();
  });
});

describe("Work order screen: a resolved order", () => {
  it("shows its recorded savings and resolution, and no edit controls", async () => {
    await renderPage("WO-022");
    const savings = screen.getByRole("region", { name: "Recorded savings" });
    expect(within(savings).getByText(/^RM [\d,]+$/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Resolution" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Savings when resolved" })).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("link", { name: "Mark resolved" })).toBeNull();
  });

  it("an unknown order is not found", async () => {
    await expect(renderPage("WO-999")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
