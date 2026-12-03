import { describe, expect, it } from "vitest";
import { readSeedFiles } from "../../scripts/load-seed";
import type { Repositories } from "@/data";
import { InMemoryComplexRepository, InMemoryReadingRepository, InMemoryWorkOrderStore } from "@/data/memory";
import { parseSeed } from "@/db/seed";
import { repositoryContract } from "./repository-contract";

// The in-memory fakes (GI-12) pass the same contract as the Postgres
// repositories (tests/integration/repositories.test.ts), so service tests
// that use them see the same behaviour as the app.

const seed = parseSeed(readSeedFiles());

function seededRepositories(): Repositories {
  return {
    complexes: new InMemoryComplexRepository(seed),
    readings: new InMemoryReadingRepository(seed.readings),
    workOrders: new InMemoryWorkOrderStore({ workOrders: seed.workOrders, teams: seed.teams }),
  };
}

const repos = seededRepositories();
repositoryContract("in-memory", () => repos);

describe("in-memory fakes", () => {
  it("do not share state between instances", async () => {
    const a = seededRepositories().workOrders;
    const b = seededRepositories().workOrders;
    const wo30 = (await a.getByNumber(30))!;
    await a.addNote({ workOrderId: wo30.id, author: "Test", text: "Only in a", createdAt: wo30.createdAt });
    expect(await b.notes(wo30.id)).toEqual([]);
  });

  it("return copies, so changing a result does not change the store", async () => {
    const store = seededRepositories().workOrders;
    const wo30 = (await store.getByNumber(30))!;
    wo30.title = "Changed by the caller";
    expect((await store.getByNumber(30))!.title).not.toBe("Changed by the caller");
  });

  it("start empty when given no data", async () => {
    const store = new InMemoryWorkOrderStore();
    expect(await store.list()).toEqual([]);
    expect(await store.peekNextNumber()).toBe(1);
  });
});
