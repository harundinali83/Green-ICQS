# GI-29 — Decisions to confirm before the demo

**GitHub issue:** [#29](https://github.com/harundinali83/Green-ICQS/issues/29) · **Labels:** mvp, decisions

**Area:** decisions · **Depends on:** none

**Goal:** one place to track the decisions that block parts of other tickets, each with an owner.

**Scope:** confirm each item below, record the decision and its source in a comment on this issue, then tick it.

- [x] Electricity tariff (demo RM 0.51/kWh), water tariff (demo RM 2.80/m³) and grid emission factor (demo 0.76 kgCO₂e/kWh), with published sources cited in `factors.ts`. Blocks final sign-off of GI-05 and GI-26. **Decided: RM 0.454/kWh (RP4 base tariff), RM 5.30/m³ (Ranhill SAJ non-domestic > 35 m³), 0.740 kgCO₂e/kWh (ST 2024 Peninsular, provisional).**
- [x] 30 days as the default "duration avoided" for savings. Blocks GI-05. **Decided: 30 days, a stated modelling assumption.**
- [x] Reviewers share one demo state, which is why the database is shared Postgres. Affects GI-11, GI-14 and GI-28. **Decided: yes, one shared demo state.**
- [x] Severity bands below critical (above RM 500/day is critical). Blocks GI-07. **Decided: high > RM 200/day, medium > RM 50/day, low otherwise.**
- [x] Off-hours windows per complex for the lighting rule. Blocks GI-07. **Decided: 22:00–06:00 at every complex (stored per complex).**
- [x] ORM: Drizzle (proposed) or Prisma. Blocks GI-02. **Decided: Drizzle.**
- [x] Where the static mockups are hosted once the app takes over the Vercel project. Blocks GI-01. **Decided: own Vercel project (`mockup/` root).** Replaced by GI-32 on 29 Dec 2026: the mockups are no longer deployed.
- [x] The `DEMO_NOW` date used for the defence. Affects GI-10 and GI-13. **Decided: 2026-12-02T23:59:59+08:00 (the seed ends there).**
- [x] Baseline window the anomaly rules compare against. Affects GI-10 and GI-13. **Decided: 4 weeks ending 14 days before `DEMO_NOW` (18 Nov 2026, 23:59:59).**

**Acceptance criteria**

- [x] Every item has an owner and a recorded decision.
- [x] `factors.ts` cites the published sources for its values.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
