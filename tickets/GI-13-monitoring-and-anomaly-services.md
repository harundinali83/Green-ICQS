# GI-13 — Monitoring and anomaly services

**GitHub issue:** [#13](https://github.com/harundinali83/Green-ICQS/issues/13) · **Labels:** services, mvp

**Area:** services · **Depends on:** #7 (GI-07), #8 (GI-08), #11 (GI-11), #12 (GI-12)

**Goal:** the data for the overview, complex detail and anomaly detail screens.

**Scope**

- `getPortfolioOverview(period)`: pilot and all-19 annual spend; open anomalies by severity; active work orders by status; savings to date with tCO₂e; per complex, annual spend, share of the RM 26.87M, electricity and water % vs baseline, open anomalies by severity; latest anomalies.
- `getComplexDetail(id, utility, meterId)`: meters with alert counts; 14 days of hourly actual and baseline points with the anomaly band; today and last-7-days totals vs expected; excess RM/day; anomaly table with rule, deviation, est. cost and linked work order; open and resolved-in-30-days counts.
- `getAnomalyDetail(id)`: observed vs expected series around the onset, onset time, averages, excess per day and so far, RM/day, tCO₂e/day, rule condition, severity reason, likely cause, playbook steps, linked work order if any.
- Results cached per complex until the next reset (`unstable_cache`).
- `src/server/clock.ts`: `now()` returns `DEMO_NOW` when set (default `2026-12-02T23:59:59+08:00`), else the real time. All services pass it to the domain functions (GI-13, GI-14, GI-15, GI-16).

**Acceptance criteria**

- [ ] On the seed, the overview returns 5 open anomalies (1 critical, 1 high, 2 medium, 1 low) and RM 14,088 saved.
- [ ] BSI shows +9.4% electricity and A-101 at +38%, matching the mockups within rounding.
- [ ] A-101 returns 278 vs 202 kWh/h, 1,840 kWh/day and RM 940/day.
- [ ] An unknown complex or anomaly id returns not-found, not an error page.
- [ ] With the real date months after the seed, the screens still show the same numbers because `DEMO_NOW` is set.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
