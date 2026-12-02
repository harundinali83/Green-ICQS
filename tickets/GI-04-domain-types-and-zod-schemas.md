# GI-04 — Domain types and zod schemas

**GitHub issue:** [#4](https://github.com/harundinali83/Green-ICQS/issues/4) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #1 (GI-01)

**Goal:** one source of truth for every shape the database, services and screens share.

**Scope**

- zod schemas, with types inferred by `z.infer`, for: Complex, Meter, Reading, Baseline, Anomaly, WorkOrder, WorkOrderStep, WorkOrderNote, WorkOrderEvent, Team, SavingsEstimate.
- Enums: `Severity` (low, medium, high, critical), `WorkOrderStatus` (Open, InProgress, Resolved), `RootCause` (clogged filters, faulty or uncontrolled VSD, stuck damper, wrong set-point, leak, schedule override, other), `Role` (FacilityManager, MaintenanceLead, Reviewer).
- Meter carries a display `name` and a generic `location` ("AHU-3", "Zone A"). Real floor plans, rooms or equipment positions of the border complexes are never modelled (`ARCHITECTURE.md` section 12).
- Short display ids: anomalies `A-101`, work orders `WO-031`. An anomaly's label is assigned in a stable order (by start time) so it stays the same when the rules re-run.
- **Demo clock:** every time-relative function (today, last 7 days, ongoing for N days, last 30 days) takes `now` as a parameter instead of reading the system clock, so the demo always runs at the seed's end date.
- Input schemas for every form: create work order, change status, tick a step, add a note, mark resolved.

**Acceptance criteria**

- [ ] Every type in `ARCHITECTURE.md` section 5.1 plus the new ones above has a schema.
- [ ] Invalid inputs (unknown severity, empty title, due date in the past, resolved date in the future) fail validation in tests.
- [ ] No file in `src/domain` imports anything outside `src/domain` and `zod`.
- [ ] No function in `src/domain` calls `Date.now()` or `new Date()` without an argument (lint rule or test).

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
