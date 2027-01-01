import { expect, test } from "@playwright/test";
import { PAGES, open, waitForHealthy } from "./support";

// GI-34: the app is about the pilot site alone. Read against the deployed
// database, so it also shows that the seed load removed the old sites.

const REMOVED = /KSAB|Sultan Abu Bakar|\bBKH\b|Bukit Kayu Hitam/i;

test.beforeAll(async ({ request }) => {
  await waitForHealthy(request);
});

for (const { name, path } of PAGES) {
  test(`${name} names no removed site`, async ({ page }) => {
    await open(page, path);
    await expect(page.locator("body")).not.toContainText(REMOVED);
  });
}

for (const id of ["ksab", "bkh"]) {
  test(`/complexes/${id} shows Page not found`, async ({ page }) => {
    await open(page, `/complexes/${id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  });
}

test("an old complex filter link still lists the orders", async ({ page }) => {
  await open(page, "/work-orders?complex=ksab");
  await expect(page.getByRole("link", { name: /^WO-030 · / }).first()).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Complex" })).toHaveCount(0);
});
