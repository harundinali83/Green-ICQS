// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import type { Role } from "@/domain/enums";
import type { Locale } from "@/domain/locale";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { seededRepositories } from "../server/seed-repos";

// GI-22 acceptance criteria:
// - field errors from the server action show beside each field;
// - on success the user lands on the work orders list with the toast
//   "WO-031 created from anomaly A-101 and assigned to Mechanical team A";
// - focus is trapped in the dialog and Escape closes it.
//
// The page and the real server action run against the seed in memory at the
// demo date (2 Dec 2026): next/headers is a cookie jar (the role), next/cache
// is a no-op, and the router is a spy. jsdom has no showModal(), so it is
// stubbed to set `open`; the focus trap itself is the browser's (a modal
// <dialog> makes the rest of the page inert), so the tests check that the
// dialog is opened modally and that Esc (the "cancel" event) closes it.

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

const router = { push: vi.fn(), replace: vi.fn() };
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
const { default: AnomalyPage } = await import("@/app/anomalies/[id]/page");
const { WORK_ORDERS_HREF } = await import("@/components/anomaly/CreateWorkOrderDialog");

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

/** Renders the anomaly page for `id` with `query`, as `role`, inside the toast provider. */
async function renderPage(id: string, query: Record<string, string>, role: Role = "FacilityManager", locale: Locale = "en") {
  jar.set(ROLE_COOKIE, role);
  const props = {
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(query),
  } as PageProps<"/anomalies/[id]">;
  const suspense = AnomalyPage(props) as ReactElement<{ children: ReactElement }>;
  const view = suspense.props.children as ReactElement<PageProps<"/anomalies/[id]">>;
  const render_ = view.type as (p: PageProps<"/anomalies/[id]">) => Promise<ReactElement>;
  const page = await render_(view.props);
  return render(
    <LocaleProvider locale={locale}>
      <ToastProvider>{page}</ToastProvider>
    </LocaleProvider>,
  );
}

const dialog = () => screen.queryByRole("dialog", { name: "Create work order" });

function field(name: string): HTMLInputElement {
  return within(dialog() as HTMLElement).getByLabelText(name) as HTMLInputElement;
}

function errorOf(control: HTMLElement): string | null {
  const ids = control.getAttribute("aria-describedby")?.split(" ") ?? [];
  const texts = ids.map((id) => document.getElementById(id)?.textContent ?? "");
  return texts.join(" ").trim() || null;
}

async function submit() {
  await act(async () => {
    fireEvent.click(within(dialog() as HTMLElement).getByRole("button", { name: "Create work order" }));
  });
}

describe("Create work order dialog: opening", () => {
  it("opens modally from ?create=1 on A-101, prefilled as the mockup", async () => {
    await renderPage("A-101", { create: "1" });
    const d = dialog();
    expect(d).toBeTruthy();
    expect(showModal).toHaveBeenCalledTimes(1);

    const box = within(d as HTMLElement);
    expect(box.getByRole("link", { name: "A-101" }).getAttribute("href")).toMatch(/^\/anomalies\/[^?]+$/);
    expect(field("Title").value).toBe("Fix AHU-3 overconsumption — BSI Johor, Zone A");
    expect(field("Complex").value).toBe("BSI Johor · AHU-3");
    expect(field("Complex").readOnly).toBe(true);
    expect(field("Severity").value).toBe("Critical");
    expect(field("Severity").readOnly).toBe(true);
    expect(field("Due date").value).toBe("2026-12-04");
    expect(field("Due date").min).toBe("2026-12-02");

    const teams = within(field("Assign to")).getAllByRole("option").map((o) => o.textContent);
    expect(teams).toEqual([
      "Choose a team…",
      "BMS contractor",
      "Mechanical team A",
      "Mechanical team B",
      "Plumbing contractor",
    ]);

    const steps = within(box.getByRole("group", { name: /Recommended steps/ })).getAllByRole("checkbox");
    expect(steps).toHaveLength(5);
    expect(steps.every((s) => (s as HTMLInputElement).checked)).toBe(true);
    expect(box.getByText(/The work order starts as/)).toBeTruthy();
  });

  it("is not shown without ?create=1", async () => {
    await renderPage("A-101", {});
    expect(dialog()).toBeNull();
  });

  it("is not shown to the Reviewer", async () => {
    await renderPage("A-101", { create: "1" }, "Reviewer");
    expect(dialog()).toBeNull();
  });

  it("is not shown when the anomaly already has a work order (A-103, WO-030)", async () => {
    await renderPage("A-103", { create: "1" });
    expect(dialog()).toBeNull();
    expect(screen.getByRole("link", { name: "View WO-030" })).toBeTruthy();
  });
});

describe("Create work order dialog: closing", () => {
  it("Escape goes back to the anomaly without ?create=1", async () => {
    await renderPage("A-101", { create: "1" });
    const d = dialog() as HTMLElement;
    fireEvent(d, new Event("cancel", { cancelable: true }));
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace.mock.calls[0][0]).toMatch(/^\/anomalies\/[^?]+$/);
  });

  it("Cancel and × do the same", async () => {
    await renderPage("A-101", { create: "1" });
    const box = within(dialog() as HTMLElement);
    fireEvent.click(box.getByRole("button", { name: "Cancel" }));
    fireEvent.click(box.getByRole("button", { name: "Close" }));
    expect(router.replace).toHaveBeenCalledTimes(2);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("starts focus on the title, inside the dialog", async () => {
    await renderPage("A-101", { create: "1" });
    expect(document.activeElement).toBe(field("Title"));
  });
});

describe("Create work order dialog: submitting", () => {
  it("shows the server's field errors beside each field", async () => {
    const before = (await repos.workOrders.list({})).length;
    await renderPage("A-101", { create: "1" });
    fireEvent.change(field("Title"), { target: { value: "  " } });
    fireEvent.change(field("Due date"), { target: { value: "2026-12-01" } });
    const box = within(dialog() as HTMLElement);
    for (const step of box.getAllByRole("checkbox")) fireEvent.click(step);
    await submit();

    await waitFor(() => expect(errorOf(field("Title"))).toBe("Enter a title"));
    expect(field("Title").getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(field("Assign to"))).toBe("Choose a team");
    expect(errorOf(field("Due date"))).toBe("Due date cannot be in the past");
    const group = box.getByRole("group", { name: /Recommended steps/ });
    expect(errorOf(group)).toBe("Add at least one step");
    expect(router.push).not.toHaveBeenCalled();
    expect(await repos.workOrders.list({})).toHaveLength(before);
  });

  it("creates WO-031, toasts and lands on the work orders list", async () => {
    await renderPage("A-101", { create: "1" });
    fireEvent.change(field("Assign to"), { target: { value: "mechanical-team-a" } });
    const box = within(dialog() as HTMLElement);
    // Untick the last step: it is left out of the order.
    fireEvent.click(box.getAllByRole("checkbox")[4]);
    fireEvent.change(field("Notes for the team (optional)"), { target: { value: "Access via plant room 2." } });
    await submit();

    await waitFor(() => expect(router.push).toHaveBeenCalledWith(WORK_ORDERS_HREF));
    expect(WORK_ORDERS_HREF).toBe("/work-orders");
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("WO-031 created from anomaly A-101 and assigned to Mechanical team A");

    const orders = await repos.workOrders.list({});
    const created = orders.find((o) => o.number === 31);
    expect(created).toMatchObject({
      title: "Fix AHU-3 overconsumption — BSI Johor, Zone A",
      assigneeTeamId: "mechanical-team-a",
      dueDate: "2026-12-04",
      status: "Open",
    });
  });

  it("shows Malay but saves the untouched title and steps in English (GI-37)", async () => {
    jar.set("icqs-locale", "ms");
    const page = await renderPage("A-101", { create: "1" }, "FacilityManager", "ms");
    const box = within(screen.getByRole("dialog", { name: "Buat arahan kerja" }));
    expect((box.getByLabelText("Tajuk") as HTMLInputElement).value).toBe(
      "Atasi penggunaan berlebihan AHU-3 — BSI Johor, Zon A",
    );
    expect(box.getAllByRole("checkbox")).toHaveLength(5);
    expect(page.container.textContent).not.toMatch(/\b(the|and|with|baseline|work order)\b/i);

    await act(async () => fireEvent.click(box.getByRole("button", { name: "Buat arahan kerja" })));
    expect(errorOf(box.getByLabelText("Tugaskan kepada"))).toBe("Pilih pasukan");

    fireEvent.change(box.getByLabelText("Tugaskan kepada"), { target: { value: "mechanical-team-a" } });
    await act(async () => fireEvent.click(box.getByRole("button", { name: "Buat arahan kerja" })));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(WORK_ORDERS_HREF));
    expect(screen.getByRole("status").textContent).toBe(
      "WO-031 dibuat daripada anomali A-101 dan ditugaskan kepada Pasukan mekanikal A",
    );

    const created = (await repos.workOrders.list({})).find((o) => o.number === 31);
    expect(created?.title).toBe("Fix AHU-3 overconsumption — BSI Johor, Zone A");
    const steps = await repos.workOrders.steps(created!.id);
    expect(steps[1].text).toBe("Compare VSD speed with the BMS command; recalibrate if drifting.");
  });

  it("saves a title that was edited and put back in English (GI-37)", async () => {
    jar.set("icqs-locale", "ms");
    await renderPage("A-101", { create: "1" }, "FacilityManager", "ms");
    const box = within(screen.getByRole("dialog", { name: "Buat arahan kerja" }));
    const title = box.getByLabelText("Tajuk") as HTMLInputElement;
    const prefilled = title.value;
    fireEvent.change(title, { target: { value: "Semak AHU-3" } });
    fireEvent.change(title, { target: { value: `${prefilled} ` } });
    fireEvent.change(box.getByLabelText("Tugaskan kepada"), { target: { value: "mechanical-team-a" } });
    await act(async () => fireEvent.click(box.getByRole("button", { name: "Buat arahan kerja" })));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(WORK_ORDERS_HREF));

    const created = (await repos.workOrders.list({})).find((o) => o.number === 31);
    expect(created?.title).toBe("Fix AHU-3 overconsumption — BSI Johor, Zone A");
  });

  it("shows a refusal that is not about a field above the form", async () => {
    await renderPage("A-101", { create: "1" });
    // Another viewer creates the order first, then this one submits.
    const { createWorkOrder } = await import("@/server/actions/workOrders");
    await createWorkOrder({
      anomalyId: "A-101",
      title: "Fix AHU-3",
      assigneeTeamId: "mechanical-team-b",
      dueDate: "2026-12-04",
    });
    fireEvent.change(field("Assign to"), { target: { value: "mechanical-team-a" } });
    await submit();

    const alert = await within(dialog() as HTMLElement).findByRole("alert");
    expect(alert.textContent).toBe("A-101 already has an active work order, WO-031.");
    expect(router.push).not.toHaveBeenCalled();
  });
});
