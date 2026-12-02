# GI-23 — Work orders list screen

**GitHub issue:** [#23](https://github.com/harundinali83/Green-ICQS/issues/23) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #14 (GI-14), #17 (GI-17)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Route:** `/work-orders` · **Mockup:** [mockup/work-orders.html](https://github.com/harundinali83/Green-ICQS/blob/main/mockup/work-orders.html)

**Scope:** tabs All, Active, Resolved with counts; filters for complex and severity; search; table (work order, complex, severity, status, assigned to, due); "New" tag on just-created orders; "Recently resolved" list with RM saved and a link to the report.

**Acceptance criteria**

- [ ] Tab, filters and search are kept in the URL.
- [ ] An empty result shows a clear message and a reset-filters link.
- [ ] Overdue due dates are marked in text, not colour alone.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
