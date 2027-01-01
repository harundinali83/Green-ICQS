# GI-36 — Solar monitoring for the pilot site

**GitHub issue:** [#73](https://github.com/harundinali83/Green-ICQS/issues/73) · **Labels:** mvp, domain, frontend

**Area:** full stack · **Depends on:** GI-05, GI-33

**Goal:** the app shows how it would monitor a solar system at Bangunan Sultan Iskandar (BSI): energy generated (kWh), savings (RM) and emissions avoided (tCO₂e), against a target of 25–35% of yearly kWh.

**Why:** the capstone solution includes solar at BSI under SARE. The system comes later, so the page shows its potential now.

**Scope**

- `data/solar-irradiance.json`: average monthly sunshine in Johor Bahru (NASA POWER), to shape the months.
- `src/domain/solar.ts`, `src/server/solar.ts`, and the solar target and factors in `factors.ts`.
- `/solar`, in the nav: a 25/30/35% choice, headline figures, generation by month against the target, the target range, a monthly table, the method and what the feasibility study must confirm. There is no mockup; it follows `/energy`.
- RM is shown two ways: the grid bill avoided, and the net saving under SARE after paying for the solar kWh.
- A "Projected" data-source label.

**Out of scope:** live inverter or meter data, exports to the grid, roof-area and maximum-demand checks, the other 18 complexes, and the overview and report screens.

**Acceptance criteria**

- [ ] At 25% and 35%, emissions avoided are 5,658,456 and 7,921,839 kg CO₂e a year, as in the owner's Carbon Literacy form.
- [ ] Each scenario's 12 months add up to its year, and each month shows kWh, RM, tCO₂e and whether it meets the target.
- [ ] Changing the share updates the headline figures, the chart and the monthly table.
- [ ] The page says the system is planned and not installed, and labels its figures Projected.
- [ ] Grid bill avoided and net saving under SARE are separate figures, each with its source.
- [ ] No figure on another screen changes.
- [ ] `/solar` has no serious axe issue, and no page scrolls sideways at 390 px with the fifth nav item.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
