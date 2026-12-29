# GI-32 — Keep one Vercel project

**GitHub issue:** [#65](https://github.com/harundinali83/Green-ICQS/issues/65) · **Labels:** mvp, docs

**Area:** docs · **Depends on:** GI-01, GI-29

**Goal:** the repository describes one deployed product, `green-icqs`, now that the separate mockup project is gone.

**Why:** two Vercel projects deployed from this repository, and the mockup was mistaken for the product. On 29 December 2026 the owner had `green-icqs-mockup` deleted from Vercel and the GitHub homepage link pointed at https://green-icqs.vercel.app. This replaces the GI-29 decision to host the mockups in their own Vercel project.

**Scope:** docs, one comment and the `e2e` preview wait; no app behaviour changes.

- `README.md`: the folder table and the deployment section say the mockups are a design reference and are not deployed.
- `ARCHITECTURE.md` section 10: the same for the `mockup/` line.
- `eslint.config.mjs`: correct the comment on the `mockup/**` ignore.
- `tickets/GI-29-…md`: note on the hosting decision that this ticket replaces it.
- `scripts/wait-for-vercel-preview.sh`: with one project left, Vercel names its commit status `Vercel` instead of `Vercel – green-icqs`, so the `e2e` workflow would wait 20 minutes and fail. Accept either name.
- `mockup/` stays in the repository: frontend tickets and the reviewer follow it.

**Acceptance criteria**

- [x] Outside `tickets/`, no file says the mockups are deployed or have their own Vercel project.
- [x] The GI-29 hosting decision points to this ticket.
- [x] `mockup/` is unchanged and ESLint still ignores it.
- [x] The GitHub homepage link is https://green-icqs.vercel.app.
- [x] The `e2e` workflow finds the preview and passes with a single Vercel project.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
