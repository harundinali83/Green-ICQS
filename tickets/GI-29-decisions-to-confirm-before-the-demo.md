# GI-29 — Decisions to confirm before the demo

**GitHub issue:** [#29](https://github.com/harundinali83/Green-ICQS/issues/29) · **Labels:** mvp, decisions

**Area:** decisions · **Depends on:** none

**Goal:** one place to track the decisions that block parts of other tickets, each with an owner.

**Scope:** confirm each item below, record the decision and its source in a comment on this issue, then tick it.

- [ ] Electricity tariff (demo RM 0.51/kWh), water tariff (demo RM 2.80/m³) and grid emission factor (demo 0.76 kgCO₂e/kWh), with published sources cited in `factors.ts`. Blocks final sign-off of GI-05 and GI-26.
- [ ] 30 days as the default "duration avoided" for savings. Blocks GI-05.
- [ ] Reviewers share one demo state, which is why the database is shared Postgres. Affects GI-11, GI-14 and GI-28.
- [ ] Severity bands below critical (above RM 500/day is critical). Blocks GI-07.
- [ ] Off-hours windows per complex for the lighting rule. Blocks GI-07.
- [ ] ORM: Drizzle (proposed) or Prisma. Blocks GI-02.
- [ ] Where the static mockups are hosted once the app takes over the Vercel project. Blocks GI-01.
- [ ] The `DEMO_NOW` date used for the defence. Affects GI-10 and GI-13.

**Acceptance criteria**

- [ ] Every item has an owner and a recorded decision.
- [ ] `factors.ts` cites the published sources for its values.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
