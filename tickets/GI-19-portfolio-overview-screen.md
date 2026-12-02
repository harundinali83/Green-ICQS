# GI-19 — Portfolio overview screen

**GitHub issue:** [#19](https://github.com/harundinali83/Green-ICQS/issues/19) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #13 (GI-13), #18 (GI-18)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** `/` · **Mockup:** [mockup/index.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/index.html)

**Scope:** 4 KPI cards (annual spend, open anomalies by severity, active work orders, savings to date); complexes by utility burden with share bar and table (spend, electricity and water vs baseline, open anomaly badges); latest anomalies list linking to each anomaly.

**Acceptance criteria**

- [ ] All numbers come from `getPortfolioOverview`.
- [ ] Increases above baseline use the warning colour and an ▲ arrow; decreases use ▼.
- [ ] Each complex and anomaly links to its detail page.
- [ ] The savings card is labelled as an MVP estimate on synthetic data (`ARCHITECTURE.md` 6.3).

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
