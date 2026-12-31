import AxeBuilder from "@axe-core/playwright";
import { expect, type APIRequestContext, type Page } from "@playwright/test";

// Shared helpers for the GI-27 end-to-end tests.

/**
 * Every screen, with the seeded data that is always there after a deploy or a
 * Reset demo: the three pilot complexes, an electricity and a water anomaly,
 * and a work order in each status (WO-030 Open, WO-029 In progress, WO-027
 * Resolved). WO-031 is scanned in each status during the demo test.
 */
export const PAGES = [
  { name: "Portfolio overview", path: "/" },
  { name: "Complex: BSI Johor", path: "/complexes/bsi-johor" },
  { name: "Complex: KSAB", path: "/complexes/ksab" },
  { name: "Complex: BKH", path: "/complexes/bkh" },
  { name: "Anomaly A-101 (electricity)", path: "/anomalies/A-101" },
  { name: "Anomaly A-103 (water)", path: "/anomalies/A-103" },
  { name: "Energy & carbon", path: "/energy" },
  { name: "Work orders", path: "/work-orders" },
  { name: "Work order WO-030 (Open)", path: "/work-orders/WO-030" },
  { name: "Work order WO-029 (In progress)", path: "/work-orders/WO-029" },
  { name: "Work order WO-027 (Resolved)", path: "/work-orders/WO-027" },
  { name: "Savings & policy report", path: "/report" },
  { name: "Page not found", path: "/work-orders/WO-999" },
] as const;

/**
 * The pages with a dialog open by their URL. A-105 has no work order after a
 * reset or the demo (A-101 has WO-031 by then), so it offers Create.
 */
export const DIALOG_PAGES = [
  { name: "Create work order dialog", path: "/anomalies/A-105?create=1", dialog: "Create work order" },
  { name: "Mark resolved dialog", path: "/work-orders/WO-029?resolve=1", dialog: "Mark WO-029 resolved" },
] as const;

/**
 * Waits until the app and its database answer (`/api/health` → 200). A Neon
 * compute that has been idle takes a few seconds to wake up.
 */
export async function waitForHealthy(request: APIRequestContext, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = "no response";
  while (Date.now() < deadline) {
    // Redirects are followed: with the bypass secret Vercel answers 307 back to
    // the same URL to set its cookie. Without it, Vercel's preview protection
    // redirects to its login page, which answers 200 and would pass for a
    // healthy app, so the final URL must still be /api/health (GI-27).
    const response = await request.get("/api/health", { timeout: 30_000 }).catch((error: unknown) => {
      last = error instanceof Error ? error.message : String(error);
      return null;
    });
    if (response) {
      const status = response.status();
      if (status === 401 || status === 403 || new URL(response.url()).pathname !== "/api/health") {
        throw new Error(
          `/api/health ended at ${response.url()} (HTTP ${status}): ` +
            "Vercel's Deployment Protection blocked the test. Set VERCEL_AUTOMATION_BYPASS_SECRET to the value of " +
            "Vercel → Project Settings → Deployment Protection → Protection Bypass for Automation (in GitHub for CI).",
        );
      }
      const body: unknown = await response.json().catch(() => null);
      if (response.ok() && (body as { status?: unknown } | null)?.status === "ok") return;
      last = `HTTP ${status}${body ? ` ${JSON.stringify(body)}` : ""}`;
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  throw new Error(`/api/health did not answer 200 within ${timeoutMs / 1000}s (last: ${last}).`);
}

/** Opens a page and waits for its streamed content (its <h1>) to arrive. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
}

/**
 * Runs axe (WCAG 2.1 A and AA) on what the page shows now and fails on any
 * serious or critical violation, listing each rule and the elements it hit.
 * Minor and moderate findings are not failures (GI-27).
 */
export async function expectNoSeriousA11yIssues(page: Page, where: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  const report = blocking.map(
    (v) => `${v.impact}: ${v.id} (${v.help})\n${v.nodes.map((n) => `    ${n.target.join(" ")}`).join("\n")}`,
  );
  expect(report, `Serious or critical axe issues on ${where}`).toEqual([]);
}
