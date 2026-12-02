# GI-12 — Repositories on Postgres

**GitHub issue:** [#12](https://github.com/harundinali83/Green-ICQS/issues/12) · **Labels:** data-access, mvp

**Area:** data-access · **Depends on:** #3 (GI-03), #9 (GI-09)

**Goal:** typed reads and writes over the Neon tables, behind interfaces the services use.

**Scope**

- `ComplexRepository` and `ReadingRepository`: complexes, meters, and readings for a meter between two times.
- `WorkOrderStore` from `ARCHITECTURE.md` 8.2, extended with steps, notes, events, teams and the next display number (WO-032 after WO-031).
- Every row read is parsed by its GI-04 schema before it leaves the repository.
- An in-memory fake of each interface for service tests.
- Folders, following `ARCHITECTURE.md` sections 3 and 10: the Drizzle client, schema and migrations live in `src/db`; the repository interfaces and their Postgres and in-memory implementations live in `src/data`, with `src/data/index.ts` choosing which one the app uses.

**Acceptance criteria**

- [ ] Integration tests run against a temporary Neon branch in CI, created and deleted with `NEON_API_KEY`.
- [ ] Two orders created at the same time get different display numbers.
- [ ] A status change and its event are written in one transaction.
- [ ] Services never import Drizzle directly.

---
Definition of done: `tsc --noEmit`, ESLint, Vitest and `next build` pass in CI and the PR is reviewed.
Source: [Green ICQS ticket doc](https://claude.ai/artifact/WCLLLJfKP5AaV8nhjJfGKj)
