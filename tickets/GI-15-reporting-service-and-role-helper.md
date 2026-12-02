# GI-15 — Reporting service and role helper

**GitHub issue:** [#15](https://github.com/harundinali83/Green-ICQS/issues/15) · **Labels:** services, mvp

**Area:** services · **Depends on:** #5 (GI-05), #12 (GI-12)

**Goal:** the savings and policy report, and role rules across the app.

**Scope**

- `getSavingsReport({from, to})`: cost, kWh, GJ, m³ and tCO₂e avoided; annualised run-rate and its share of the RM 4.0M–5.3M target; pilot coverage (3 of 19 complexes, 82.6% of spend); savings by complex; resolved actions table; assumptions list; policy notes for EECA 2024 / ISO 50001, RMK-13 and WST 2040.
- `src/server/auth.ts`: reads the role cookie; `can(role, action)`; Reviewer cannot change anything; role shown on events as "raised by".
- A `setRole` server action for the header switcher.
- `defaultRouteFor(role)` (`ARCHITECTURE.md` 7.2): Facility Manager lands on `/`, Maintenance Lead on `/work-orders`, Reviewer on `/report`. `setRole` returns it so the header can navigate there.

**Acceptance criteria**

- [ ] With WO-031 resolved, the report totals RM 42,240, 79,200 kWh, 660 m³ and 60.2 tCO₂e.
- [ ] Changing the date range changes totals and the resolved list.
- [ ] Every mutating action returns forbidden for Reviewer, tested per action.
- [ ] The UI and code both state that roles are for demonstration, not security.
- [ ] `defaultRouteFor` returns the right page for each of the 3 roles.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
