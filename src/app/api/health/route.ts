import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { checkDatabase } from "@/server/health";

// GET /api/health: runs `select 1` on this environment's Neon branch.
export async function GET() {
  // Always answer at request time; never prerender this route at build.
  await connection();

  const report = await checkDatabase(() => getDb().execute(sql`select 1`));

  return Response.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
