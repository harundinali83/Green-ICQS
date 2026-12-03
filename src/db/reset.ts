import seedWorkOrdersJson from "../../data/work-orders.json";
import { getDb, type Db } from "./client";
import { workOrders } from "./schema";
import { lastSeededNumber, moveWorkOrderSequence, parseSeedWorkOrders, writeWorkOrders } from "./seed";

// Reset demo (ticket GI-11, ARCHITECTURE.md 8.2): puts the work orders back to
// the seeded state before a presentation. The Reset demo button (GI-17) calls
// it through a server action.
//
// It deletes every work order (their steps, notes, events and resolutions go
// with them, `on delete cascade`), reloads the five seeded orders from
// data/work-orders.json and moves the number sequence so the next order is
// WO-031, all in one transaction. The reference data (portfolio, complexes,
// meters, readings, teams) cannot be changed in the app, so it is left as
// `npm run db:seed` loaded it.
//
// The seed file is imported, not read from disk, so it is bundled with the
// server function on Vercel.

/**
 * Why Reset demo must not run here, or null when it may. Production allows it
 * only when ALLOW_DEMO_RESET is "true" (set in Vercel's Production
 * environment variables when the demo is presented there).
 */
export function resetRefusal(env: Record<string, string | undefined>): string | null {
  if (env.VERCEL_ENV === "production" && env.ALLOW_DEMO_RESET !== "true") {
    return "Reset demo is turned off in production. Set ALLOW_DEMO_RESET=true to allow it.";
  }
  return null;
}

export interface ResetResult {
  /** Work orders left: the seeded ones. */
  workOrders: number;
  /** The display number the next new order gets (31 → "WO-031"). */
  nextNumber: number;
}

/** Deletes all work-order data and reloads the seeded work orders. */
export async function resetDemo(
  db: Db = getDb(),
  env: Record<string, string | undefined> = process.env,
): Promise<ResetResult> {
  const refusal = resetRefusal(env);
  if (refusal) throw new Error(refusal);

  const orders = parseSeedWorkOrders(seedWorkOrdersJson);
  const last = lastSeededNumber(orders);
  await db.transaction(async (tx) => {
    await tx.delete(workOrders);
    await writeWorkOrders(tx, orders);
    // Only the seeded orders are left, so the sequence lands on the last
    // seeded number and the next order is WO-031.
    await moveWorkOrderSequence(tx, last);
  });
  return { workOrders: orders.length, nextNumber: last + 1 };
}
