import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Repositories } from "@/data";
import { seededRepositories } from "./seed-repos";

// GI-17: the Reset demo server action. Same harness as the work-order actions:
// a cookie jar for the role, recorded revalidations, in-memory repositories.

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

const revalidated: string[] = [];
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidated.push(path),
  revalidateTag: () => {},
}));

let repos: Repositories;
vi.mock("@/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data")>()),
  getRepositories: () => repos,
}));

const { ROLE_COOKIE } = await import("@/server/auth");
const { resetDemo } = await import("@/server/actions/demo");

beforeEach(() => {
  repos = seededRepositories();
  jar.clear();
  revalidated.length = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resetDemo action", () => {
  it("puts the seeded work orders back and sends the viewer to their default page", async () => {
    jar.set(ROLE_COOKIE, "MaintenanceLead");
    const seeded = (await repos.workOrders.list()).length;
    const spy = vi.spyOn(repos.workOrders, "reset");
    const result = await resetDemo();
    expect(result).toEqual({
      ok: true,
      data: { workOrders: seeded, nextNumber: 31, redirectTo: "/work-orders" },
    });
    expect(spy).toHaveBeenCalledOnce();
    expect(revalidated).toContain("/");
  });

  it("refuses the Reviewer without touching the data", async () => {
    jar.set(ROLE_COOKIE, "Reviewer");
    const spy = vi.spyOn(repos.workOrders, "reset");
    const result = await resetDemo();
    expect(result).toMatchObject({ ok: false, error: "forbidden" });
    expect(spy).not.toHaveBeenCalled();
    expect(revalidated).toEqual([]);
  });

  it("explains that reset is off in production unless ALLOW_DEMO_RESET is true", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("ALLOW_DEMO_RESET", "");
    const spy = vi.spyOn(repos.workOrders, "reset");
    const result = await resetDemo();
    expect(result).toMatchObject({ ok: false, error: "reset-disabled" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns a friendly failure when the store throws", async () => {
    vi.spyOn(repos.workOrders, "reset").mockRejectedValue(new Error("connection lost"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await resetDemo();
    expect(result).toMatchObject({ ok: false, error: "reset-failed" });
    if (!result.ok) expect(result.message).not.toContain("connection lost");
  });
});
