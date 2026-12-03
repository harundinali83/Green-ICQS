# GI-30 — Refresh ARCHITECTURE.md after GI-27

**GitHub issue:** [#59](https://github.com/harundinali83/Green-ICQS/issues/59) · **Labels:** mvp, docs

**Area:** docs · **Depends on:** GI-27, GI-28, GI-29

**Goal:** `ARCHITECTURE.md` describes the repository as it is after GI-27 to GI-29, so reviewers read no stale status or missing files.

**Scope:** docs only. GI-28 recorded the Neon decision and GI-29 confirmed the demo decisions; this ticket brings the document up to date with the work merged since.

- Header: the build-status banner lists everything built through GI-29 and no longer says `e2e.yml` is still to come.
- Section 10: add `cleanup-preview-branches.yml`, `data/anomaly-labels.json` and the `tests/components`, `tests/db` and `tests/integration` folders to the layout.
- Section 11: name the `ci` and `db` jobs of `ci.yml`, add `cleanup-preview-branches.yml` to the workflow and secrets tables, and state that all three secrets are set.
- Section 13: Drizzle came in with GI-02 and is used from GI-03.
- `tickets/GI-28-…md`: replace `migrate.yml` with the migration step in Vercel's build (see GI-03), and correct the `WorkOrderStore` ticket to GI-12.

Out of scope: GI-29's decisions themselves. They were confirmed on #29, and section 13 records them.

**Acceptance criteria**

- [ ] No section says a merged ticket's work is still to come.
- [ ] Every workflow in `.github/workflows` appears in sections 10 and 11, with the secrets it uses.
- [ ] The section 10 layout matches the top-level folders of `data/`, `tests/` and `.github/workflows/`.
- [ ] Every Mermaid diagram renders on GitHub.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
