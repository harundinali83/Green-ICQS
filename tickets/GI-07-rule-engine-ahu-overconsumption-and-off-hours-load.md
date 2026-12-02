# GI-07 — Rule engine, AHU overconsumption and off-hours load

**GitHub issue:** [#7](https://github.com/harundinali83/Green-ICQS/issues/7) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #5 (GI-05), #6 (GI-06)

**Goal:** detect A-101 and A-102 exactly as the anomaly screen explains them.

**Scope**

- The `Rule` interface from `ARCHITECTURE.md` 6.2, plus `condition` text for the "Why it was flagged" panel.
- `rules/config.ts`: AHU threshold baseline × 1.25 for ≥ 6 consecutive hours; off-hours windows per complex; severity bands by excess RM/day (critical above RM 500/day; other bands in config).
- `runRules()` returns anomalies with deterministic ids, start, end or ongoing, observed and expected averages, excess, likely cause and playbook steps.
- `ahu-overconsumption` and `off-hours-load` rules.

**Acceptance criteria**

- [ ] Each rule has a test that fires and a test that does not.
- [ ] Running the rules twice on the same data gives the same anomaly ids.
- [ ] An anomaly that has returned under threshold is marked ended, not ongoing.
- [ ] Severity changes with RM impact, not only percentage.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
