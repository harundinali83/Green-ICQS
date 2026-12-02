import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// `npm run test:db`: integration tests against a migrated Neon branch.
// CI sets DATABASE_URL to a throwaway branch; locally it comes from
// .env.local (the `dev` branch). Never point this at production `main`.
if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    // One connection pool per file; run files one after another.
    fileParallelism: false,
  },
});
