# GI-28 — Update ARCHITECTURE.md for the Neon database decision

**GitHub issue:** [#28](https://github.com/harundinali83/Green-ICQS/issues/28) · **Labels:** mvp, docs

**Area:** docs · **Depends on:** none

**Goal:** the architecture document matches what we are building, so reviewers and the team read one consistent design.

**Scope:** update `ARCHITECTURE.md` and answer the open questions in `BRIEF.md`.

- Section 1: data lives in Neon Postgres; the seed JSON is the versioned source loaded into it. Remove "no live runtime dependencies".
- Section 2: add Neon Postgres (`aws-ap-southeast-1`) and its per-preview branches to the system context diagram.
- Sections 3 and 10: add `src/db` (Drizzle client, schema, migrations) and `drizzle/`; repositories stay in `src/data`; add `mockup/`.
- Section 8: seed loader and Reset demo (GI-11); the new tables (GI-03) and the Postgres `WorkOrderStore` (GI-12); why the browser-local first step was dropped (one shared demo state for reviewers); the in-memory fakes kept for tests.
- Section 11: migrations applied by Vercel's `vercel-build` script, the `e2e.yml` workflow, and the `NEON_API_KEY`, `NEON_PROJECT_ID` and `VERCEL_AUTOMATION_BYPASS_SECRET` secrets. (Changed from a `migrate.yml` workflow when GI-03 was built; see GI-03.)
- Section 12: the demo clock (`DEMO_NOW`), generic zone labels instead of real locations, and Neon cold starts (warm the database before a presentation).
- Section 13 and `BRIEF.md` section 6: record the answers to the three open questions.

**Acceptance criteria**

- [x] No section still says data is bundled JSON with no external runtime dependency.
- [x] Every Mermaid diagram renders on GitHub.
- [ ] The team has reviewed and merged it before GI-02 is merged. (Not met: merged 10 minutes after GI-02, with no review; no effect, since the document matches GI-02. See the closing check on #28.)

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
