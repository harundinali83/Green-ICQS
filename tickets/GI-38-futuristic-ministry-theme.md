# GI-38 — Futuristic ministry theme

**GitHub issue:** [#77](https://github.com/harundinali83/Green-ICQS/issues/77) · **Labels:** mvp, frontend

**Area:** frontend · **Depends on:** GI-17 to GI-26, GI-33 to GI-37

**Goal:** the app looks like a modern control room that belongs to the Ministry of Home Affairs.

**Why:** the owner asked (1 Jan 2027) for a futuristic look with 3D effects and animation, in the ministry website's colours, with the ministry's logo and name at the top.

**Scope**

- **Header.** The ministry crest, its name in Malay and English, and its motto, in a blue band at the top of every page. Under it, a brighter nav band with a gold line under the current page, as on moha.gov.my. This replaces the GI-35 sidebar. From 1024 px the nav band stays in view while scrolling.
- **Title.** "GreenICQS" is the main title, before "ICQS Utility Savings Copilot", in the header and the browser tab.
- **Colours.** A light page with white cards under the blue header (the owner chose light on 1 Jan 2027, after a dark first version), with ministry blues and gold, through the tokens in `globals.css`. Headings use Titillium Web. Printed pages stay dark ink on white.
- **3D.** A moving model of a made-up complex beside "Excess cost now", with a beacon for each open anomaly. Cards lean toward the mouse, and the monthly columns are solid.
- **Animation.** Blocks swing into place, figures count in, charts are traced, and a grid floor moves behind the page.
- **Pause.** A button in the header stops all animation and is remembered. The system's "reduce motion" setting does the same.

**Out of scope:** new figures, rules or data, the database, `mockup/`, a dark theme or a light/dark switch, and any new package.

**Acceptance criteria**

- [ ] The crest and the ministry's name are at the top of every page, in both languages.
- [ ] The page still says it is a demo with synthetic data, and nowhere claims to be the ministry's official website.
- [ ] Every text colour pair is at least 4.5:1, checked by a test that reads `globals.css`.
- [ ] The model shows one labelled beacon for each listed open anomaly and says it is illustrative.
- [ ] The pause button and "reduce motion" each stop every animation, and the pause is kept on the next visit.
- [ ] Animated figures end on the exact value, and do not animate inside a live region.
- [ ] Printed pages have a white background, and leave out the header and the model.
- [ ] No page scrolls sideways at 390 px, in English or Malay.
- [ ] Every figure keeps its value, and the demo still goes from RM 14,394 to RM 39,455.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
