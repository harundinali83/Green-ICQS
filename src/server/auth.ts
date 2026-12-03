import { cookies } from "next/headers";
import { RoleSchema, type Role } from "@/domain/enums";

// The role helper (ticket GI-15, ARCHITECTURE.md 7.2).
//
// DEMONSTRATION ONLY — NOT SECURITY. The role is whatever the "Viewing as"
// switcher last put in a cookie; anyone can change it. It decides which
// actions the screens offer and where each role lands, nothing more. Real
// sign-in would replace this file with an auth provider (ARCHITECTURE.md 13).

/** Shown in the footer and the read-only banner, and stated here in code. */
export const ROLE_DISCLAIMER =
  "The role switcher is for demonstration and is not a security boundary.";

export const ROLE_COOKIE = "icqs-role";

/** The role when the cookie is missing or holds anything else. */
export const DEFAULT_ROLE: Role = "FacilityManager";

export const ROLES = RoleSchema.options;

export const ROLE_LABELS = {
  FacilityManager: "Facility Manager",
  MaintenanceLead: "Maintenance Lead",
  Reviewer: "Reviewer",
} as const satisfies Record<Role, string>;

/** "Raised by Facility Manager": how a work order or event shows who made it. */
export function raisedByLabel(role: Role): string {
  return `Raised by ${ROLE_LABELS[role]}`;
}

/**
 * Every server action that changes data. Each one calls `authorize` with its
 * name first (GI-14, GI-16 and the Reset demo button wire them up).
 */
export const MUTATING_ACTIONS = [
  "createWorkOrder",
  "startWork",
  "reopenWorkOrder",
  "resolveWorkOrder",
  "toggleStep",
  "addNote",
  "resetDemo",
] as const;
export type MutatingAction = (typeof MUTATING_ACTIONS)[number];

/** `setRole` changes only the viewer's own cookie, so every role may use it. */
export type Action = MutatingAction | "setRole";

/** True when `role` may perform `action`. The Reviewer can change nothing. */
export function can(role: Role, action: Action): boolean {
  if (action === "setRole") return true;
  return role !== "Reviewer";
}

/** Where each role lands (ARCHITECTURE.md 7.2). */
export function defaultRouteFor(role: Role): "/" | "/work-orders" | "/report" {
  switch (role) {
    case "FacilityManager":
      return "/";
    case "MaintenanceLead":
      return "/work-orders";
    case "Reviewer":
      return "/report";
  }
}

/** A cookie value → a role; anything unknown gives `DEFAULT_ROLE`. */
export function parseRole(value: string | undefined | null): Role {
  const parsed = RoleSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_ROLE;
}

/** The viewer's role, from the cookie. */
export async function getRole(): Promise<Role> {
  const store = await cookies();
  return parseRole(store.get(ROLE_COOKIE)?.value);
}

/** What every mutating server action returns when the role may not do it. */
export interface Forbidden {
  ok: false;
  error: "forbidden";
  message: string;
}

export function forbidden(role: Role, action: Action): Forbidden {
  return {
    ok: false,
    error: "forbidden",
    message: `${ROLE_LABELS[role]} cannot ${action}. Reviewers have a read-only view.`,
  };
}

/**
 * The check at the top of every mutating server action: the viewer's role, or
 * `Forbidden` to return as is. The role also goes on the events it writes.
 */
export async function authorize(action: Action): Promise<{ ok: true; role: Role } | Forbidden> {
  const role = await getRole();
  return can(role, action) ? { ok: true, role } : forbidden(role, action);
}
