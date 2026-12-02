# GI-17 — Design tokens and app shell

**GitHub issue:** [#17](https://github.com/harundinali83/Green-ICQS/issues/17) · **Labels:** frontend, mvp

**Area:** frontend · **Depends on:** #1 (GI-01)

**Design:** [Screen mockups in mockup/](https://github.com/harundinali83/Green-ICQS/tree/main/mockup)

**Goal:** the shared look and frame every screen sits in.

**Scope**

- Tailwind theme from the mockups: header `#10302A`, primary `#0E6B60`, page `#F4F5F2`, text `#18211E`, muted `#55605B`, borders `#DADDD6`; Inter for body, Space Grotesk for headings; 12 px card radius; 1280 px content width.
- Shared components: header with logo, nav (Overview, Work orders, Report), "Viewing as" role switcher, Reset demo button; footer disclaimer; breadcrumb; KPI card; card section; severity badge (Critical, High, Medium, Low); status badge; data table; toast; modal dialog; buttons and form fields with 44 px targets.
- Reset demo asks for confirmation, calls `resetDemo()` and shows a toast.
- App-wide `loading.tsx` (skeletons for cards, tables and charts), `error.tsx` (message plus retry) and `not-found.tsx` (unknown complex, anomaly or work order, with a link back to the overview).
- Number formatting helpers for RM, kWh, m³, tCO₂e and percentages, and dates in Asia/Kuala_Lumpur time, used by every screen.

**Acceptance criteria**

- [ ] Severity is shown by text as well as colour; all text meets 4.5:1 contrast.
- [ ] The nav marks the current page with `aria-current`.
- [ ] Switching role updates the cookie, re-renders without a full reload and goes to that role's default page (GI-15).
- [ ] `/work-orders/WO-999` shows the not-found page; a thrown service error shows the error page with retry.
- [ ] The header wraps cleanly at 375 px.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
