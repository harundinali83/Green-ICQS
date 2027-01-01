# GI-35 — Design refresh

**GitHub issue:** [#71](https://github.com/harundinali83/Green-ICQS/issues/71) · **Labels:** mvp, frontend

**Area:** frontend · **Depends on:** GI-13, GI-17, GI-19, GI-21, GI-27, GI-33, GI-34

**Goal:** the app looks like one finished product, and the overview leads with what the running anomalies cost and which one to act on first.

**Why:** the overview listed figures without saying what to do next, and the data-source labels (GI-33) looked like severity badges.

**Scope**

- **Navigation.** From the `lg` width (1024 px) the header is a fixed sidebar, with the role switcher and Reset demo at its foot. Below that it is a bar at the top, with a row of icon tabs.
- **Overview.** A new "Excess cost now" panel shows the total RM/day of the open, ongoing anomalies and links to the one to act on first. Latest anomalies moves up beside it and shows RM/day for each. The energy and carbon cards move to the bottom.
- **Act on this first** (owner approved, 1 Jan 2027): the costliest ongoing anomaly with no work order, whatever its severity, chosen from every such anomaly and not only the five listed.
- **Ended anomalies** (owner approved, 1 Jan 2027): an open anomaly that has ended counts neither in the total nor as the one to act on first.
- **Data-source labels.** "Demo baseline", "Reported" and "Synthetic" become a quiet note with a dot instead of a pill.
- **Anomaly page.** The impact tiles move above the chart.
- **Look.** Card shadow and radius, table header background, and smaller page titles on phones.
- **Print.** The header is left out on every page, not only the report.
- **Tests and docs.** Unit, service and component tests; ARCHITECTURE.md, README.md and `tickets/README.md`.

**Out of scope:** new rules, factors or figures, the database, and `mockup/`. The mockups keep the old design as a record (owner approved, 1 Jan 2027); this ticket replaces them for layout.

**Acceptance criteria**

- [ ] From 1024 px the nav is a fixed sidebar with the role switcher and Reset demo at its foot, and it covers no content.
- [ ] At 390, 375 and 320 px no page scrolls sideways, and the role switcher shows each full role name.
- [ ] The current page is marked with `aria-current="page"` and not by colour alone.
- [ ] "Excess cost now" shows the sum of RM/day over the open, ongoing anomalies, and says so when there are none.
- [ ] "Act on this first" names the costliest ongoing anomaly with no work order, also when more than five are open. It is left out when every ongoing anomaly has a work order. Tests cover both.
- [ ] Data-source labels are still written as text and do not look like severity badges.
- [ ] No printed page includes the header or sidebar, and the "Excess cost now" panel stays readable on paper.
- [ ] Every figure that was on a screen before keeps its value, and the demo still goes from RM 14,394 to RM 39,455.
- [ ] The e2e demo, accessibility and phone checks pass.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
