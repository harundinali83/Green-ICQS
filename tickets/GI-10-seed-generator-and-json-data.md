# GI-10 — Seed generator and JSON data

**GitHub issue:** [#10](https://github.com/harundinali83/Green-ICQS/issues/10) · **Labels:** mvp, domain

**Area:** domain · **Depends on:** #5 (GI-05), #8 (GI-08)

**Goal:** seed data that reproduces the numbers on the mockups.

**Scope**

- `scripts/generate-seed.ts` with a fixed random seed: 3 complexes, their meters (with names and generic zone labels only) and about 8 weeks of hourly readings up to 2 Dec 2026.
- `data/README.md` states that all data is synthetic, that figures are public capstone figures, and that zones are made up. The repository is public.
- Injected anomalies: A-101 BSI AHU-3 +38% from 27 Nov 14:00; A-102 BSI inspection-bay lighting from 30 Nov 22:00; A-103 KSAB water main 3.8× at night from 29 Nov 01:00; A-104 KSAB Chiller-1 baseload +14% from 24 Nov; A-105 BKH cold-chain +8% from 21 Nov.
- `data/teams.json`: Mechanical team A, Mechanical team B, BMS contractor, Plumbing contractor.
- `data/work-orders.json`: resolved WO-022, WO-025 and WO-027 with their steps, notes and savings; active WO-029 (In progress) and WO-030 (Open).
- `data/portfolio.json`: all 19 complexes total RM 26.87M a year.

**Acceptance criteria**

- [ ] Running the generator twice gives identical files.
- [ ] All seed files pass the GI-04 schemas in a test.
- [ ] The rules detect exactly A-101 to A-105 on the seed, with the severities on the overview.
- [ ] Seeded savings total RM 14,088 over 3 resolved actions, as on the overview.
- [ ] No seed file contains a real room, floor or equipment location.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
