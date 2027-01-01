# GI-37 — English and Bahasa Malaysia

**GitHub issue:** [#75](https://github.com/harundinali83/Green-ICQS/issues/75) · **Labels:** mvp, frontend

**Area:** frontend · **Depends on:** GI-17 to GI-26, GI-33, GI-36

**Goal:** the user can read the whole app in English or Bahasa Malaysia.

**Why:** facility teams and MOHA officers read Malay more easily; international users need English.

**Scope**

- An EN / BM switch in the header on every page, kept in a cookie. English is the default.
- Malay for the navigation, screens, charts, dialogs, messages, loading, error and not-found pages.
- Malay for text from the rule engine, the services and the seeded work orders, translated when shown. The database and `src/domain` stay in English.
- Dates and "million" in Malay ("5 Ogos 2026", "RM 22.20 juta").
- Work-order search also matches the Malay text when the page is in Malay.

**Out of scope:** translating notes and titles that people type, other languages, language in the URL, and the mockups and documents.

**Acceptance criteria**

- [ ] The switch changes every screen without losing the page, and the choice is kept on the next visit.
- [ ] No English sentence is left on a Malay screen, except names, acronyms and text a person typed.
- [ ] No figure, URL or stored record changes with the language.
- [ ] A prefilled work-order title or step saved from the Malay screen reads in English on the English screen.
- [ ] A new screen string without Malay fails the type check; a rule, title, factor source or seeded work order without Malay fails a test.
- [ ] `<html lang>` matches the language, and the switch works by keyboard and says which language is on.
- [ ] In Malay, no page has a serious axe issue or scrolls sideways at 390 px.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
