import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// src/domain is pure TypeScript: no framework, no I/O, no database access.
// See ARCHITECTURE.md sections 3 and 6.
const domainRestrictedImports = {
  paths: [
    { name: "next", message: "src/domain must not import Next.js." },
    { name: "react", message: "src/domain must not import React." },
    { name: "react-dom", message: "src/domain must not import React." },
    { name: "fs", message: "src/domain must not do file I/O." },
    { name: "node:fs", message: "src/domain must not do file I/O." },
    { name: "fs/promises", message: "src/domain must not do file I/O." },
    { name: "node:fs/promises", message: "src/domain must not do file I/O." },
  ],
  patterns: [
    {
      group: ["next/*", "react/*", "react-dom/*"],
      message: "src/domain must not import Next.js or React.",
    },
    {
      group: ["@/db", "@/db/*", "**/db", "**/db/*"],
      message: "src/domain must not import src/db; use the data-access layer.",
    },
  ],
};

// Services and components reach the database only through the repositories in
// src/data (ticket GI-12, ARCHITECTURE.md section 3): never Drizzle, the Neon
// driver or src/db.
const dataAccessRestrictedImports = {
  patterns: [
    {
      group: ["drizzle-orm", "drizzle-orm/*", "@neondatabase/*"],
      message: "Use the repositories from @/data; only src/data talks to the database.",
    },
    {
      group: ["@/db", "@/db/*", "**/db", "**/db/*"],
      message: "Use the repositories from @/data; only src/data imports src/db.",
    },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/server/**/*.{ts,tsx,js,mjs}", "src/components/**/*.{ts,tsx,js,mjs}"],
    rules: {
      "no-restricted-imports": ["error", dataAccessRestrictedImports],
    },
  },
  {
    files: ["src/domain/**/*.{ts,tsx,js,mjs}"],
    rules: {
      "no-restricted-imports": ["error", domainRestrictedImports],
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "src/domain must not do network I/O." },
      ],
      // Time comes from the demo clock (`now` parameter), never the system clock.
      "no-restricted-properties": [
        "error",
        {
          object: "Date",
          property: "now",
          message: "src/domain must take `now` as a parameter, not read Date.now().",
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "src/domain must take `now` as a parameter, not call new Date().",
        },
        {
          selector: "CallExpression[callee.name='Date'][arguments.length=0]",
          message: "src/domain must take `now` as a parameter, not call Date().",
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Static mockups: a design reference, not part of the app.
    "mockup/**",
  ]),
]);

export default eslintConfig;
