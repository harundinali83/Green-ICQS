"use server";

import { revalidatePath } from "next/cache";
import { getRepositories, resetRefusal } from "@/data";
import { authorize, defaultRouteFor, type Forbidden } from "../auth";

// The header's Reset demo button (ticket GI-17; the reset itself is GI-11,
// ARCHITECTURE.md 8.2). Same order as every mutating action: authorize, then
// do the work, then revalidate. It takes no input.

export interface ResetDemoData {
  /** Work orders left: the seeded ones. */
  workOrders: number;
  /** The display number the next new order gets (31 → "WO-031"). */
  nextNumber: number;
  /** The viewer's default page, where the button sends them afterwards. */
  redirectTo: ReturnType<typeof defaultRouteFor>;
}

export type ResetDemoResult =
  | { ok: true; data: ResetDemoData }
  | { ok: false; error: "reset-disabled" | "reset-failed"; message: string }
  | Forbidden;

/** Puts the work orders back to the seed, for every viewer. */
export async function resetDemo(): Promise<ResetDemoResult> {
  const auth = await authorize("resetDemo");
  if (!auth.ok) return auth;

  const refusal = resetRefusal(process.env);
  if (refusal) return { ok: false, error: "reset-disabled", message: refusal };

  try {
    const { workOrders, nextNumber } = await getRepositories().workOrders.reset();
    revalidatePath("/", "layout");
    return { ok: true, data: { workOrders, nextNumber, redirectTo: defaultRouteFor(auth.role) } };
  } catch (error) {
    // The cause goes to the server log; the viewer gets a message they can act on.
    console.error("Reset demo failed", error);
    return {
      ok: false,
      error: "reset-failed",
      message: "The demo could not be reset. Wait a moment and try again.",
    };
  }
}
