import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { z } from "zod";

// One database client per server instance, connected to this environment's
// Neon branch: `dev` locally, one branch per Vercel preview, `main` in
// production. The connection string comes only from DATABASE_URL.
//
// The client is created on first use, not at import, so `next build` and the
// tests can import this module without a database.
//
// Runtime: Node.js (the Route Handler default). Node 24 has a built-in
// WebSocket, so the driver needs no `ws` package. Do not import this from an
// Edge route: there a Pool cannot outlive a single request.

const databaseUrlSchema = z
  .string({ error: "DATABASE_URL is not set." })
  .trim()
  .min(1, { error: "DATABASE_URL is not set." })
  .refine((value) => /^postgres(ql)?:\/\//.test(value), {
    error: "DATABASE_URL must be a postgres:// connection string.",
  });

export type Db = NeonDatabase;

let instance: Db | undefined;

/** Reads and validates DATABASE_URL. The error never contains the value. */
export function readDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const result = databaseUrlSchema.safeParse(env.DATABASE_URL);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "DATABASE_URL is invalid.");
  }
  return result.data;
}

/** The app's single Drizzle instance on the Neon serverless (WebSocket) driver. */
export function getDb(): Db {
  if (!instance) {
    const pool = new Pool({ connectionString: readDatabaseUrl() });
    instance = drizzle({ client: pool });
  }
  return instance;
}
