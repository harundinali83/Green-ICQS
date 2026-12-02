# GI-26 — Savings & policy report screen

**GitHub issue:** [#26](https://github.com/harundinali83/Green-ICQS/issues/26) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #15 (GI-15), #18 (GI-18)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** `/report` · **Mockup:** [mockup/report.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/report.html)

**Scope:** read-only banner for Reviewer; period selector; 4 KPI cards (cost, electricity, water, emissions avoided); progress toward the annual target; savings by complex; resolved actions table with totals; assumptions list; policy alignment cards; "Print / save as PDF".

**Acceptance criteria**

- [ ] Print styles hide the header controls and keep tables on whole pages.
- [ ] Every figure has its assumption visible on the same page.
- [ ] Totals row equals the sum of the rows.
- [ ] The page subtitle and the progress-to-target panel say the figures are MVP estimates on synthetic data (`ARCHITECTURE.md` 6.3).

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
