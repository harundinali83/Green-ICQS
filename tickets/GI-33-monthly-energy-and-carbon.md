# GI-33 — Monthly energy and carbon

**GitHub issue:** [#67](https://github.com/harundinali83/Green-ICQS/issues/67) · **Labels:** mvp, domain, frontend

**Area:** full stack · **Depends on:** GI-05, GI-19, GI-29

**Goal:** the app shows the monthly energy consumption (kWh) and emissions (tCO₂e) of the pilot site, Bangunan Sultan Iskandar (BSI), and a calculator for savings.

**Why:** the owner's Carbon Literacy commitment is to add an energy baseline and a carbon calculator to the dashboard at the JKR solar benchmark factor, 0.739 kgCO₂e/kWh.

**Scope**

- `data/monthly-electricity.json`: monthly kWh for all of 2026, for BSI and for all 19 complexes together. The other complexes, KSAB and BKH included, count only in that total (owner's decision, 1 Jan 2027). The owner asked for these figures in the app; the owner confirmed on 1 Jan 2027 that they may be public in this repository.
- `src/domain/energy.ts`, `src/server/energy.ts`: validation, emissions and the calculator.
- `/energy`: headline figures, emissions by month, BSI against all 19, a monthly table, the calculator and the method. There is no mockup; it follows the existing screens.
- Overview: two cards for BSI's energy consumption and emissions.
- One emission factor, 0.739, across the app (replaces 0.74 from GI-29), with the seed regenerated.
- Badges that mark figures as Demo baseline, Reported or Synthetic.

**Out of scope:** kWh per day and per m², target tracker, EECA status, bill upload, carbon check on work orders. Making the other screens BSI only is on hold as a later ticket.

**Acceptance criteria**

- [x] The yearly kWh of BSI and of all 19 match the source report, and no other complex's monthly kWh is in the app or its data.
- [x] The app shows 12 months of 2026 as monthly energy consumption, with no per-month labels (owner's decision, 31 Dec 2026); `data/README.md` records how each month was set.
- [x] Every electricity emission in the app uses 0.739 kgCO₂e/kWh, and the source is shown.
- [x] The calculator gives kg and tonnes of CO₂e, kWh and RM for any kWh and saving %, and rejects bad entries.
- [x] Overview, complex, anomaly, work-order and report screens say where their figures come from.
- [x] `/energy` has no serious axe issue and does not scroll sideways at 390 px.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
