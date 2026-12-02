# GI-18 — Chart components

**GitHub issue:** [#18](https://github.com/harundinali83/Green-ICQS/issues/18) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #17 (GI-17)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Goal:** the three chart types the mockups use, built once.

**Scope**

- Actual vs baseline line chart (Recharts): solid actual, dashed baseline, shaded anomaly period or excess area, optional onset marker with label.
- Stacked share bar with legend (complexes by utility burden).
- Progress-to-target bar with RM 0, RM 4.0M and RM 5.3M marks.
- Each chart has an `aria-label` summary and a "Show data" table fallback.

**Acceptance criteria**

- [ ] Charts render from view-model data with no hard-coded values.
- [ ] Charts resize to the container at phone width.
- [ ] The data table fallback lists the same values as the chart.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
