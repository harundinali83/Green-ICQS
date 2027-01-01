import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yIssues, open, waitForHealthy } from "./support";

// The ministry's crest and name head every page, so the header must always say
// the app is a demo with synthetic data (GI-38). The notice is a short label
// from 1024 to 1279 px and a line of text at other widths: exactly one shows.

const NOTICES = {
  en: ["Demo · synthetic data", "MOHA · Demo with synthetic meter data"],
  ms: ["Demo · data sintetik", "KDN · Demo dengan data meter sintetik"],
} as const;

const WIDTHS = [
  { width: 390, short: false },
  { width: 1023, short: false },
  { width: 1024, short: true },
  { width: 1279, short: true },
  { width: 1280, short: false },
];

test.beforeAll(async ({ request }) => {
  await waitForHealthy(request);
});

for (const locale of ["en", "ms"] as const) {
  test(`the header says it is a demo at every width (${locale})`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "icqs-locale", value: locale, url: baseURL! }]);
    await open(page, "/");
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    const header = page.getByRole("banner");
    const [label, line] = NOTICES[locale];

    for (const { width, short } of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await expect(header.getByText(label, { exact: true }), `label at ${width}px`).toBeVisible({ visible: short });
      await expect(header.getByText(line, { exact: true }), `line at ${width}px`).toBeVisible({ visible: !short });
      const overflow = (await page.evaluate(() => document.documentElement.scrollWidth)) - width;
      expect(overflow, `scrolls sideways by ${overflow}px at ${width}px`).toBeLessThanOrEqual(0);

      if (short) {
        // The label stays inside its link, clear of the navigation beside it.
        const box = (await header.getByText(label, { exact: true }).boundingBox())!;
        const nav = (await header.getByRole("navigation").boundingBox())!;
        expect(box.x + box.width, `label meets the navigation at ${width}px`).toBeLessThanOrEqual(nav.x);
      }
    }

    await page.setViewportSize({ width: 1024, height: 800 });
    await expectNoSeriousA11yIssues(page, `the overview at 1024px (${locale})`);
  });
}
