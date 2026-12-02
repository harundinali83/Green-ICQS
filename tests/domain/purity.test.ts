import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// src/domain may import only from src/domain itself and from zod
// (ticket GI-04, ARCHITECTURE.md section 3). The ESLint rule blocks the
// known offenders; this test is the allow-list.

const DOMAIN_DIR = path.resolve(process.cwd(), "src/domain");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|js|mjs|cjs)$/.test(entry.name) ? [full] : [];
  });
}

const SPECIFIER =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]/g;

function specifiers(code: string): string[] {
  return [...code.matchAll(SPECIFIER)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? "");
}

function isAllowed(file: string, spec: string): boolean {
  if (spec === "zod") return true;
  if (!spec.startsWith(".")) return false;
  const target = path.resolve(path.dirname(file), spec);
  const rel = path.relative(DOMAIN_DIR, target);
  return !rel.startsWith("..") && !path.isAbsolute(rel);
}

const files = sourceFiles(DOMAIN_DIR);

describe("src/domain purity", () => {
  it("has source files to check", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files.map((f) => [path.relative(process.cwd(), f), f]))(
    "%s imports only src/domain and zod",
    (_rel, file) => {
      const code = readFileSync(file, "utf8");
      const bad = specifiers(code).filter((spec) => !isAllowed(file, spec));
      expect(bad).toEqual([]);
    },
  );

  it("the import scanner catches the shapes it must", () => {
    const fake = path.join(DOMAIN_DIR, "x.ts");
    const code = [
      'import { z } from "zod";',
      'import type { A } from "./types";',
      'export * from "../db/client";',
      'import "server-only";',
      'const m = await import("next/server");',
      'const fs = require("fs");',
    ].join("\n");
    expect(specifiers(code).filter((s) => !isAllowed(fake, s))).toEqual([
      "../db/client",
      "server-only",
      "next/server",
      "fs",
    ]);
  });
});
