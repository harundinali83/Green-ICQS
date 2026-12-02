# GI-27 — End-to-end demo test and accessibility pass

**GitHub issue:** [#27](https://github.com/harundinali83/Green-ICQS/issues/27) · **Labels:** quality, mvp

**Area:** quality · **Depends on:** #19 (GI-19), #20 (GI-20), #21 (GI-21), #22 (GI-22), #23 (GI-23), #24 (GI-24), #25 (GI-25), #26 (GI-26)

**Goal:** prove the full defence demo works on a preview URL.

**Scope:** a Playwright test that resets the demo, opens BSI, opens A-101, creates WO-031, starts it, ticks steps, resolves it and checks the report total of RM 42,240; an axe accessibility scan of every page; a phone-width screenshot check. A workflow `.github/workflows/e2e.yml` waits for the PR's Vercel preview deployment to succeed, then runs the test against its URL, passing the `VERCEL_AUTOMATION_BYPASS_SECRET` GitHub secret so Vercel's preview protection lets it through.

**Acceptance criteria**

- [ ] The test passes in CI against the Vercel preview with its seeded Neon branch.
- [ ] The workflow fails clearly (not by timing out silently) if the preview deployment fails.
- [ ] No serious or critical axe issues on any page.
- [ ] The demo script in the README matches the test steps.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
