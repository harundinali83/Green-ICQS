import { defineConfig, devices } from "@playwright/test";

// End-to-end demo test and accessibility pass (GI-27).
//
//   E2E_BASE_URL unset → runs against http://localhost:3000, starting
//                        `npm run dev` if nothing is listening there yet.
//   E2E_BASE_URL set   → runs against that URL (CI: the PR's Vercel preview,
//                        found by .github/workflows/e2e.yml).
//
// The demo test presses Reset demo, which deletes every work order made in the
// app on the database behind that URL. So the tests run one at a time, in one
// worker, and never against production.

const baseURL = process.env.E2E_BASE_URL?.replace(/\/$/, "") || "http://localhost:3000";
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A cold Neon compute takes a few seconds on the first query.
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }], ["github"]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    // Vercel's preview protection lets a request through with this header
    // ("Protection Bypass for Automation"); the cookie keeps it for navigations.
    extraHTTPHeaders: bypass
      ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" }
      : undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
  },
  // The demo runs first: it resets the data, so the page checks after it
  // always see the same state (the seed plus a resolved WO-031).
  projects: [
    { name: "demo", testMatch: "demo.spec.ts", use: { ...devices["Desktop Chrome"] } },
    {
      name: "pages",
      testMatch: ["accessibility.spec.ts", "phone.spec.ts", "bsi-only.spec.ts", "language.spec.ts", "header.spec.ts"],
      dependencies: ["demo"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000/api/health",
        reuseExistingServer: true,
        timeout: 180_000,
      },
});
