import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yIssues, open, waitForHealthy } from "./support";

// The defence demo, end to end (GI-27). Each test.step is one step of the
// "Demo script" in README.md, with the same number and title: change them
// together.
//
// The figures assume the seed and the default demo clock (DEMO_NOW unset,
// 2 Dec 2026): the three seeded resolved orders total RM 14,394; resolving
// WO-031 adds RM 25,061 (1,840 kWh/day × 30 days × RM 0.454/kWh), RM 39,455 in all.

/** The "Cost avoided (est.)" card on the report. */
function costAvoided(page: Page) {
  return page.locator("div").filter({ has: page.getByText("Cost avoided (est.)", { exact: true }) }).last();
}

/** The toast whose text includes `text` (the page has other polite live regions). */
function toast(page: Page, text: string) {
  return page.getByRole("status").filter({ hasText: text }).first();
}

/** The Total row at the foot of the resolved actions table. */
function totalRow(page: Page) {
  return page.getByRole("region", { name: "Resolved actions" }).getByRole("row", { name: /^Total/ });
}

test.beforeAll(async ({ request }) => {
  await waitForHealthy(request);
});

test("defence demo: anomaly A-101 to a resolved WO-031 and RM 39,455 saved", async ({ page }) => {
  await test.step("1. Reset the demo", async () => {
    await open(page, "/");
    await page.getByRole("banner").getByRole("button", { name: "Reset demo" }).click();
    const dialog = page.getByRole("dialog", { name: "Reset the demo?" });
    await expect(dialog).toBeVisible();
    await expectNoSeriousA11yIssues(page, "the Reset demo dialog");
    await dialog.getByRole("button", { name: "Reset demo" }).click();
    await expect(toast(page, "the next new one is WO-031")).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  await test.step("2. Check the report before the fix: RM 14,394", async () => {
    await open(page, "/report");
    await expect(costAvoided(page)).toContainText("RM 14,394");
    await expect(costAvoided(page)).toContainText("3 resolved actions");
    await expect(totalRow(page)).toContainText("RM 14,394");
  });

  await test.step("3. Open BSI Johor from the overview", async () => {
    await open(page, "/");
    await page.getByRole("link", { name: "Bangunan Sultan Iskandar" }).click();
    await expect(page).toHaveURL(/\/complexes\/bsi-johor$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Bangunan Sultan Iskandar");
  });

  await test.step("4. Open anomaly A-101", async () => {
    await page.getByRole("link", { name: /^A-101 · / }).click();
    await expect(page).toHaveURL(/\/anomalies\//);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("A-101").first()).toBeVisible();
  });

  await test.step("5. Create work order WO-031", async () => {
    await page.getByRole("link", { name: "Create work order" }).click();
    const dialog = page.getByRole("dialog", { name: "Create work order" });
    await expect(dialog).toBeVisible();
    await expectNoSeriousA11yIssues(page, "the Create work order dialog");
    await dialog.getByLabel("Assign to").selectOption({ label: "Mechanical team A" });
    await dialog.getByRole("button", { name: "Create work order" }).click();
    await expect(page).toHaveURL(/\/work-orders$/);
    await expect(toast(page, "WO-031")).toBeVisible();
    await page.getByRole("link", { name: "WO-031" }).first().click();
    await expect(page).toHaveURL(/\/work-orders\/WO-031$/);
    await expect(page.getByRole("button", { name: "Start work" })).toBeVisible();
    await expectNoSeriousA11yIssues(page, "WO-031 (Open)");
  });

  await test.step("6. Start work", async () => {
    await page.getByRole("button", { name: "Start work" }).click();
    await expect(page.getByRole("link", { name: "Mark resolved" })).toBeVisible();
    await expectNoSeriousA11yIssues(page, "WO-031 (In progress)");
  });

  await test.step("7. Tick every recommended step", async () => {
    const checklist = page.getByRole("region", { name: "Recommended steps" });
    const steps = checklist.getByRole("checkbox");
    const count = await steps.count();
    expect(count, "WO-031 has recommended steps").toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      // The tick is saved on the server before the box shows it, so click and
      // wait rather than check(), which expects an immediate change.
      await steps.nth(i).click();
      await expect(steps.nth(i)).toBeChecked();
      await expect(checklist.getByRole("progressbar", { name: "Steps done" })).toHaveAttribute(
        "aria-valuenow",
        String(i + 1),
      );
    }
  });

  await test.step("8. Mark WO-031 resolved: RM 25,061 saved", async () => {
    await page.getByRole("link", { name: "Mark resolved" }).click();
    const dialog = page.getByRole("dialog", { name: "Mark WO-031 resolved" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("region", { name: "Savings estimate" })).toContainText("RM 25,061");
    await expectNoSeriousA11yIssues(page, "the Mark resolved dialog");
    await dialog.getByLabel("What was done").fill("Replaced the pre-filters and returned the VSD to BMS control.");
    await dialog.getByLabel("Root cause").selectOption({ index: 1 });
    await dialog.getByRole("button", { name: /^(Mark resolved|Resolve anyway)$/ }).click();
    await expect(toast(page, "WO-031 resolved")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expectNoSeriousA11yIssues(page, "WO-031 (Resolved)");
  });

  await test.step("9. Check the report after the fix: RM 39,455", async () => {
    await open(page, "/report");
    await expect(costAvoided(page)).toContainText("RM 39,455");
    await expect(costAvoided(page)).toContainText("+RM 25,061 from WO-031 today");
    await expect(totalRow(page)).toContainText("RM 39,455");
    await expectNoSeriousA11yIssues(page, "the report with WO-031 resolved");
  });
});
