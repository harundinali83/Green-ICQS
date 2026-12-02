import { describe, expect, it, vi } from "vitest";
import { readDatabaseUrl } from "@/db/client";
import { checkDatabase } from "@/server/health";

describe("checkDatabase", () => {
  it("reports ok when the query succeeds", async () => {
    const ping = vi.fn().mockResolvedValue([{ "?column?": 1 }]);
    await expect(checkDatabase(ping)).resolves.toEqual({
      status: "ok",
      database: "ok",
    });
    expect(ping).toHaveBeenCalledOnce();
  });

  it("reports unavailable and hides the error details", async () => {
    const secret = "postgresql://user:s3cret@host/neondb";
    const log = vi.fn();
    const report = await checkDatabase(
      () => Promise.reject(new Error(`cannot reach ${secret}`)),
      log,
    );
    expect(report).toEqual({ status: "error", database: "unavailable" });
    expect(JSON.stringify(report)).not.toContain("s3cret");
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).not.toContain("s3cret");
  });
});

describe("readDatabaseUrl", () => {
  it("returns a postgres connection string", () => {
    const url = "postgresql://user:pw@host/neondb?sslmode=require";
    expect(readDatabaseUrl({ DATABASE_URL: url })).toBe(url);
  });

  it.each([undefined, "", "   "])("rejects a missing value (%j)", (value) => {
    expect(() => readDatabaseUrl({ DATABASE_URL: value })).toThrow(
      "DATABASE_URL is not set.",
    );
  });

  it("rejects a non-postgres value without echoing it", () => {
    expect(() => readDatabaseUrl({ DATABASE_URL: "mysql://u:hidden@h/db" })).toThrow(
      /^DATABASE_URL must be a postgres:\/\/ connection string\.$/,
    );
  });
});
