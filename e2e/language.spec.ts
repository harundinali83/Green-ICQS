import { expect, test } from "@playwright/test";
import { DIALOG_PAGES, PAGES, expectNoSeriousA11yIssues, open, waitForHealthy } from "./support";

// The language switch (GI-37). Reads only: it sets a cookie in this browser.
// Every screen in Malay has no serious axe issue and fits a 390 px phone,
// where the longer Malay words are most likely to overflow.

const PHONE_WIDTH = 390;

test.beforeAll(async ({ request }) => {
  await waitForHealthy(request);
});

test("switches to Bahasa Malaysia, keeps it, and switches back", async ({ page }) => {
  await open(page, "/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByRole("button", { name: /Bahasa Malaysia/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  await expect(page.getByRole("link", { name: "Arahan kerja" }).first()).toBeVisible();

  await open(page, "/work-orders");
  await expect(page.getByRole("heading", { level: 1, name: "Arahan kerja" })).toBeVisible();

  await page.getByRole("button", { name: /English/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Work orders" })).toBeVisible();
});

test.describe("in Bahasa Malaysia", () => {
  test.use({ viewport: { width: PHONE_WIDTH, height: 844 } });

  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: "icqs-locale", value: "ms", url: baseURL! }]);
  });

  for (const { name, path } of PAGES) {
    test(`axe and phone width: ${name}`, async ({ page }) => {
      await open(page, path);
      await expect(page.locator("html")).toHaveAttribute("lang", "ms");
      const overflow = (await page.evaluate(() => document.documentElement.scrollWidth)) - PHONE_WIDTH;
      expect(overflow, `${path} scrolls sideways by ${overflow}px`).toBeLessThanOrEqual(0);
      await expectNoSeriousA11yIssues(page, `${name} in Malay (${path})`);
    });
  }

  for (const { name, path } of DIALOG_PAGES) {
    test(`axe: ${name}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yIssues(page, `${name} in Malay (${path})`);
    });
  }
});
