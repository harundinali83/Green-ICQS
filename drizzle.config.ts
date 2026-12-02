import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// drizzle-kit settings for `npm run db:generate` and `npm run db:migrate`.
//
// DATABASE_URL picks the Neon branch. Locally it comes from .env.local (the
// `dev` branch); in CI it is a throwaway branch; on Vercel it is the deploy's
// own branch (`npm run vercel-build`), which is the only way production
// `main` is migrated.
if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // db:generate does not connect, so an empty value is fine there.
    url: process.env.DATABASE_URL ?? "",
  },
  migrations: {
    table: "__drizzle_migrations",
    schema: "drizzle",
  },
  strict: true,
  verbose: true,
});
