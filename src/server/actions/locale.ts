"use server";

import { cookies } from "next/headers";
import { LocaleSchema, type Locale } from "@/domain/locale";
import { LOCALE_COOKIE } from "../locale";

// The header's language switch (GI-37). Like `setRole` it changes only the
// viewer's own cookie, so every role may use it.

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export type SetLocaleResult = { ok: true; locale: Locale } | { ok: false; error: "invalid-locale"; message: string };

export async function setLocale(input: unknown): Promise<SetLocaleResult> {
  const parsed = LocaleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid-locale", message: "Unknown language." };
  const store = await cookies();
  store.set(LOCALE_COOKIE, parsed.data, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true, locale: parsed.data };
}
