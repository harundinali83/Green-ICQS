import { expect, test } from "@playwright/test";
import { PAGES, open, waitForHealthy } from "./support";

// Phone width (GI-27): at 390 px no screen scrolls sideways. Wide tables may
// scroll inside their own region; the page itself must not. A full-page
// screenshot of each screen is attached to the report for a person to look at;
// it is not compared with a stored image, because fonts and charts render
// slightly differently on each machine.

const PHONE = { width: 390, height: 844 };

test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

test.beforeAll(async ({ request }) => {
  await waitForHealthy(request);
});

for (const { name, path } of PAGES) {
  test(`phone width: ${name}`, async ({ page }, testInfo) => {
    await open(page, path);
    // Not window.innerWidth: on a mobile viewport it grows with the page, so it
    // would hide the overflow (GI-35).
    const overflow = (await page.evaluate(() => document.documentElement.scrollWidth)) - PHONE.width;
    await testInfo.attach(`${name} at ${PHONE.width}px`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
    expect(overflow, `${path} scrolls sideways by ${overflow}px at ${PHONE.width}px wide`).toBeLessThanOrEqual(0);
  });
}
