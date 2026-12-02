# GI-05 — Tariffs, emission factor and savings

**GitHub issue:** [#5](https://github.com/harundinali83/Green-ICQS/issues/5) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #4 (GI-04)

**Goal:** the RM, kWh, m³ and tCO₂e numbers on the anomaly, work-order, resolve and report screens.

**Scope**

- `factors.ts`: electricity RM 0.51/kWh, water RM 2.80/m³, grid 0.76 kgCO₂e/kWh, duration avoided 30 days. Each has a source note and a `demo: true` flag until confirmed.
- `savings.ts`: excess per day in units, RM and tCO₂e; savings for a resolved order; annualised run-rate (daily excess avoided × 365); progress against the RM 4.0M–5.3M target.
- Every result carries its `assumptions[]` strings, as listed on the report screen.

**Acceptance criteria**

- [ ] WO-031: 1,840 kWh/day × 30 days gives 55,200 kWh, RM 28,152 and 42.0 tCO₂e.
- [ ] A-101: 1,840 kWh/day excess gives about RM 940/day and 1.40 tCO₂e/day.
- [ ] A water-only order (WO-022) gives RM and m³ but zero tCO₂e.
- [ ] Changing a factor changes every figure that uses it and its assumption text.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
