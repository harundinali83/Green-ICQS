import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    // Database tests need a Neon branch: `npm run test:db` (vitest.db.config.mts).
    exclude: ["tests/integration/**", "node_modules/**"],
    environment: "node",
  },
});
