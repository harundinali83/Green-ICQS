import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/domain/enums";

// GI-15: the role helper and the setRole action. next/headers is replaced by a
// cookie jar, so the tests run without a request.

const jar = new Map<string, string>();
const setCalls: { name: string; value: string; options: Record<string, unknown> }[] = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => {
      setCalls.push({ name, value, options });
      jar.set(name, value);
    },
  }),
}));

const auth = await import("@/server/auth");
const { setRole } = await import("@/server/actions/role");
const {
  authorize,
  can,
  DEFAULT_ROLE,
  defaultRouteFor,
  getRole,
  MUTATING_ACTIONS,
  parseRole,
  raisedByLabel,
  ROLE_COOKIE,
  ROLE_DISCLAIMER,
  ROLES,
} = auth;

function viewAs(role: string | undefined) {
  jar.clear();
  if (role !== undefined) jar.set(ROLE_COOKIE, role);
}

beforeEach(() => {
  jar.clear();
  setCalls.length = 0;
});

describe("Reviewer cannot change anything", () => {
  it.each(MUTATING_ACTIONS)("%s is forbidden for the Reviewer", async (action) => {
    expect(can("Reviewer", action)).toBe(false);
    viewAs("Reviewer");
    expect(await authorize(action)).toMatchObject({ ok: false, error: "forbidden" });
  });

  it.each(MUTATING_ACTIONS)("%s is allowed for the Facility Manager and Maintenance Lead", async (action) => {
    for (const role of ["FacilityManager", "MaintenanceLead"] as const) {
      expect(can(role, action)).toBe(true);
      viewAs(role);
      expect(await authorize(action)).toEqual({ ok: true, role });
    }
  });

  it("covers create, start, reopen, resolve, steps, notes and Reset demo", () => {
    expect([...MUTATING_ACTIONS].sort()).toEqual(
      ["addNote", "createWorkOrder", "reopenWorkOrder", "resetDemo", "resolveWorkOrder", "startWork", "toggleStep"].sort(),
    );
  });

  it("still lets the Reviewer switch role", async () => {
    expect(can("Reviewer", "setRole")).toBe(true);
    viewAs("Reviewer");
    expect(await setRole("FacilityManager")).toEqual({ ok: true, role: "FacilityManager", redirectTo: "/" });
  });
});

describe("defaultRouteFor", () => {
  it.each<[Role, string]>([
    ["FacilityManager", "/"],
    ["MaintenanceLead", "/work-orders"],
    ["Reviewer", "/report"],
  ])("%s lands on %s", (role, route) => {
    expect(defaultRouteFor(role)).toBe(route);
  });

  it("has a page for every role", () => {
    expect(ROLES).toHaveLength(3);
    for (const role of ROLES) expect(defaultRouteFor(role)).toMatch(/^\//);
  });
});

describe("the role cookie", () => {
  it("reads the role from the cookie", async () => {
    viewAs("MaintenanceLead");
    expect(await getRole()).toBe("MaintenanceLead");
  });

  it("falls back to the Facility Manager when the cookie is missing or unknown", async () => {
    viewAs(undefined);
    expect(await getRole()).toBe(DEFAULT_ROLE);
    viewAs("Admin");
    expect(await getRole()).toBe("FacilityManager");
    expect(parseRole("")).toBe("FacilityManager");
  });
});

describe("setRole", () => {
  it.each<[Role, string]>([
    ["FacilityManager", "/"],
    ["MaintenanceLead", "/work-orders"],
    ["Reviewer", "/report"],
  ])("stores %s in the cookie and returns %s", async (role, route) => {
    expect(await setRole(role)).toEqual({ ok: true, role, redirectTo: route });
    expect(jar.get(ROLE_COOKIE)).toBe(role);
    expect(setCalls[0].options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("rejects an unknown role without touching the cookie", async () => {
    viewAs("MaintenanceLead");
    expect(await setRole("Admin")).toMatchObject({ ok: false, error: "invalid-role" });
    expect(await setRole(undefined)).toMatchObject({ ok: false, error: "invalid-role" });
    expect(setCalls).toEqual([]);
    expect(jar.get(ROLE_COOKIE)).toBe("MaintenanceLead");
  });
});

describe("roles are for demonstration, not security", () => {
  it("says so in code", () => {
    expect(ROLE_DISCLAIMER).toMatch(/demonstration/);
    expect(ROLE_DISCLAIMER).toMatch(/not a security boundary/);
    const source = readFileSync(path.resolve(process.cwd(), "src/server/auth.ts"), "utf8");
    expect(source).toMatch(/DEMONSTRATION ONLY — NOT SECURITY/);
  });

  it("labels who raised an order", () => {
    expect(raisedByLabel("MaintenanceLead")).toBe("Raised by Maintenance Lead");
  });
});
