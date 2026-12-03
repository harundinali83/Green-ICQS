import { expect, test } from "@playwright/test";
import { DIALOG_PAGES, PAGES, expectNoSeriousA11yIssues, open, waitForHealthy } from "./support";

// axe on every screen (GI-27): no serious or critical WCAG 2.1 A/AA issues.
// Reads only; the dialogs here are opened by URL and never submitted. The
// Reset demo dialog and WO-031 in each status are scanned in demo.spec.ts.

test.beforeAll(async ({ request }) => {
  await waitForHealthy(request);
});

for (const { name, path } of PAGES) {
  test(`axe: ${name}`, async ({ page }) => {
    await open(page, path);
    await expectNoSeriousA11yIssues(page, `${name} (${path})`);
  });
}

for (const { name, path, dialog } of DIALOG_PAGES) {
  test(`axe: ${name}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
    await expectNoSeriousA11yIssues(page, `${name} (${path})`);
  });
}
