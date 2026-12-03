import { ESLint } from "eslint";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// Services never import Drizzle directly (GI-12, ARCHITECTURE.md section 3):
// src/server and src/components reach the database only through @/data.
// Guards the rule in eslint.config.mjs, and checks the real files too.

const eslint = new ESLint({ cwd: process.cwd() });

async function lintAs(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

describe("data-access boundary", () => {
  beforeAll(async () => {
    await lintAs("src/server/warm-up.ts", "export {};\n");
  }, 60_000);

  it.each([
    ['import { eq } from "drizzle-orm";'],
    ['import { pgTable } from "drizzle-orm/pg-core";'],
    ['import { Pool } from "@neondatabase/serverless";'],
    ['import { getDb } from "@/db/client";'],
    ['import { workOrders } from "@/db/schema";'],
    ['import { getDb } from "../db/client";'],
  ])("rejects %s in a service", async (line) => {
    expect(await lintAs("src/server/example.ts", `${line}\nexport {};\n`)).toContain("no-restricted-imports");
  });

  it("rejects Drizzle in a component", async () => {
    expect(await lintAs("src/components/Example.tsx", 'import { sql } from "drizzle-orm";\nexport {};\n')).toContain(
      "no-restricted-imports",
    );
  });

  it("allows the repositories", async () => {
    expect(
      await lintAs("src/server/example.ts", 'import { getRepositories } from "@/data";\nexport const r = getRepositories;\n'),
    ).toEqual([]);
  });

  it("allows Drizzle inside src/data", async () => {
    expect(await lintAs("src/data/example.ts", 'import { eq } from "drizzle-orm";\nexport const e = eq;\n')).toEqual([]);
  });

  it("no file in src/server imports Drizzle, the Neon driver or src/db", () => {
    const offenders = sourceFiles(path.join(process.cwd(), "src", "server")).filter((file) =>
      /from\s+["'](drizzle-orm|@neondatabase\/|@\/db|(\.\.?\/)+db\/)/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
