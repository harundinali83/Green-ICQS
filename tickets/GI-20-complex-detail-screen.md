# GI-20 — Complex detail screen

**GitHub issue:** [#20](https://github.com/harundinali83/Green-ICQS/issues/20) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #13 (GI-13), #18 (GI-18)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** `/complexes/[id]` · **Mockup:** [mockup/complex.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/complex.html)

**Scope:** breadcrumb; complex switcher; Electricity / Water toggle; meter chips with alert counts; actual vs baseline chart for 14 days; today, last 7 days and excess-cost tiles; anomalies table with rule, deviation, est. cost and work-order link.

**Acceptance criteria**

- [ ] Toggle and chip choices are kept in the URL so the view can be shared.
- [ ] Switching complex keeps the chosen utility.
- [ ] A meter with no anomalies shows the chart with no shaded band.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
