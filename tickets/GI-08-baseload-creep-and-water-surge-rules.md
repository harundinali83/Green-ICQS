# GI-08 — Baseload creep and water surge rules

**GitHub issue:** [#8](https://github.com/harundinali83/Green-ICQS/issues/8) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #7 (GI-07)

**Goal:** detect the KSAB and BKH anomalies on the overview.

**Scope:** `continuous-baseload-creep` (daily minimum load rising over the window) and `water-surge` (night flow above baseline × threshold, or a sudden daily jump), each with explanation and playbook.

**Acceptance criteria**

- [ ] Fires on Chiller-1 creep (+14%) and cold-chain baseload (+8%), not on normal variation.
- [ ] Fires on the KSAB night flow at 3.8× expected.
- [ ] Both rules have fire and no-fire tests.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
