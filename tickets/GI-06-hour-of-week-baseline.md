# GI-06 — Hour-of-week baseline

**GitHub issue:** [#6](https://github.com/harundinali83/Green-ICQS/issues/6) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #4 (GI-04)

**Goal:** the dashed "expected" line on the complex and anomaly charts.

**Scope:** `computeBaseline(readings, windowWeeks = 4)` returns the median for each of the 168 hours of the week; `expectedFor(baseline, timestamp)` returns one value; times are in Asia/Kuala_Lumpur.

**Acceptance criteria**

- [ ] A flat series gives a flat baseline; a weekday/weekend pattern is kept.
- [ ] One large spike does not move the median.
- [ ] Fewer than 4 weeks of data uses what exists and says so in the result.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
