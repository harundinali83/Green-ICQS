import { beforeEach, describe, expect, it, vi } from "vitest";

// GI-37: the language switch writes one cookie, and the server reads it back.

const jar = new Map<string, { value: string; options: Record<string, unknown> }>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => jar.set(name, { value, options }),
  }),
}));

const { setLocale } = await import("@/server/actions/locale");
const { getI18n, LOCALE_COOKIE } = await import("@/server/locale");

beforeEach(() => jar.clear());

describe("language cookie", () => {
  it("is English until someone chooses", async () => {
    expect((await getI18n()).locale).toBe("en");
  });

  it("remembers Malay for a year", async () => {
    expect(await setLocale("ms")).toEqual({ ok: true, locale: "ms" });
    expect(jar.get(LOCALE_COOKIE)?.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 31_536_000 });
    expect((await getI18n()).locale).toBe("ms");
  });

  it("refuses anything else and writes nothing", async () => {
    expect(await setLocale("fr")).toMatchObject({ ok: false, error: "invalid-locale" });
    expect(jar.size).toBe(0);
  });
});
