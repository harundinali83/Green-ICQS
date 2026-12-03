"use server";

import { cookies } from "next/headers";
import { RoleSchema, type Role } from "@/domain/enums";
import { authorize, defaultRouteFor, ROLE_COOKIE, type Forbidden } from "../auth";

// The header's "Viewing as" switcher (GI-15; the switcher itself is GI-17).
// Demonstration only, not security: see ROLE_DISCLAIMER in ../auth.

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export type SetRoleResult =
  | { ok: true; role: Role; redirectTo: ReturnType<typeof defaultRouteFor> }
  | { ok: false; error: "invalid-role"; message: string }
  | Forbidden;

/** Stores the role in the cookie and returns the page that role lands on. */
export async function setRole(input: unknown): Promise<SetRoleResult> {
  // Same order as every server action: role check, then input validation.
  const auth = await authorize("setRole");
  if (!auth.ok) return auth;
  const parsed = RoleSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "invalid-role", message: "Unknown role." };
  }

  const role = parsed.data;
  const store = await cookies();
  store.set(ROLE_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    secure: process.env.NODE_ENV === "production",
  });
  return { ok: true, role, redirectTo: defaultRouteFor(role) };
}
