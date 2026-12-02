import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

// Guards the rule in eslint.config.mjs that keeps src/domain pure.
const eslint = new ESLint({ cwd: process.cwd() });

async function lintAs(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages
    .filter((m) => m.severity === 2)
    .map((m) => m.ruleId);
}

describe("src/domain import boundary", () => {
  // The first lint loads the whole ESLint config, which can take longer than
  // the default 5 s test timeout on a cold machine. Pay that cost once here.
  beforeAll(async () => {
    await lintAs("src/domain/warm-up.ts", "export {};\n");
  }, 60_000);

  it.each([
    ['import { NextResponse } from "next/server";'],
    ['import next from "next";'],
    ['import { useState } from "react";'],
    ['import { readFileSync } from "fs";'],
    ['import { readFile } from "node:fs/promises";'],
    ['import { db } from "@/db/client";'],
    ['import { db } from "../db/client";'],
  ])("rejects %s", async (line) => {
    const rules = await lintAs("src/domain/example.ts", `${line}\nexport {};\n`);
    expect(rules).toContain("no-restricted-imports");
  });

  it("rejects fetch", async () => {
    const rules = await lintAs(
      "src/domain/example.ts",
      'export const load = () => fetch("https://example.test");\n',
    );
    expect(rules).toContain("no-restricted-globals");
  });

  it.each([
    ["export const t = Date.now();", "no-restricted-properties"],
    ["export const t = new Date();", "no-restricted-syntax"],
    ["export const t = Date();", "no-restricted-syntax"],
  ])("rejects the system clock: %s", async (code, rule) => {
    const rules = await lintAs("src/domain/example.ts", `${code}\n`);
    expect(rules).toContain(rule);
  });

  it("allows new Date(value)", async () => {
    const rules = await lintAs(
      "src/domain/example.ts",
      "export const at = (ms: number) => new Date(ms);\n",
    );
    expect(rules).toEqual([]);
  });

  it("allows zod", async () => {
    const rules = await lintAs(
      "src/domain/example.ts",
      'import { z } from "zod";\nexport const id = z.string();\n',
    );
    expect(rules).toEqual([]);
  });

  it("does not restrict files outside src/domain", async () => {
    const rules = await lintAs(
      "src/server/example.ts",
      'import { readFileSync } from "fs";\nexport const read = readFileSync;\n',
    );
    expect(rules).toEqual([]);
  });
});
