# ARCHITECTURE.md: ICQS Green Maintenance & Utility Savings Copilot (MVP)

> This document describes how the MVP defined in [`BRIEF.md`](BRIEF.md) is built.
> Scope, users and success criteria come from the brief. Anything marked **(proposed)** is a design decision this document makes and the team can change.
>
> **Build status (1 Jan 2027):** the MVP design below is built, GI-01 to GI-29, plus the energy page (GI-33):
> - the scaffold and CI (GI-01) and the Neon connection, `src/db/client.ts` and `/api/health` (GI-02);
> - the schema and migrations, applied by Vercel's build (GI-03);
> - the domain: types, savings, baseline, rules, the work-order state machine and the seed generator (GI-04 to GI-10);
> - the seed loader and Reset demo (GI-11) and the repositories in `src/data` (GI-12);
> - the services and server actions in `src/server` (GI-13 to GI-16);
> - the screens and charts in `src/app` and `src/components` (GI-17 to GI-26);
> - the Playwright demo test, accessibility scan and phone-width check in `e2e/` with `e2e.yml` (GI-27);
> - this document's Neon database decision (GI-28);
> - the published tariffs in `src/domain/factors.ts`, with the demo decisions confirmed (GI-29);
> - monthly electricity and carbon on `/energy`, and the 0.739 kgCO₂e/kWh emission factor (GI-33);
> - projected solar savings of the pilot site on `/solar` (GI-36);
> - English and Bahasa Malaysia on every screen (GI-37).
>
> The decisions confirmed on GI-29 are listed in section 13.

---

## 1. Goals and constraints

The architecture has one job: deliver a reliable, explainable **Monitor → Detect → Act → Track & Report** demo loop on Vercel.

| Driver | Architectural consequence |
|---|---|
| A live web demo for capstone reviewers | Next.js App Router on Vercel, with no infrastructure to manage |
| Seeded or synthetic data only, except monthly kWh (section 6.4) and average sunshine (section 6.5) | Seed data is versioned JSON in the repo, loaded into Neon Postgres; no live meter, BMS or SCADA connections |
| Reviewers share one demo state | Data lives in **Neon Postgres** (`aws-ap-southeast-1`, Singapore), so every viewer and deployment sees the same work orders |
| Rules must be explainable at the defence | Anomaly rules and savings formulas are **pure, deterministic TypeScript functions** |
| `strict` TypeScript, runtime validation | Shared domain types; `zod` schemas validate seed data and all API and form inputs |
| Zero-error quality gates | `tsc --noEmit`, lint, unit tests and `next build` must pass in CI before merging |
| No sensitive data | Only synthetic or publicly presented figures are committed, except the monthly kWh of section 6.4, which the owner confirmed may be public (1 Jan 2027); no secrets in the repo |

**Out of scope for v1, as the brief defines it:**
- live hardware integration
- VR/AR
- JKR procurement workflows
- reinvestment budgeting
- SSO / enterprise identity
- ML pipelines
- streaming infrastructure

The design leaves **seams** for some of these (section 9) but does not build them.

---

## 2. System context

```mermaid
flowchart LR
    FM["Facility / Energy Manager"]
    ML["Maintenance / Engineering Lead"]
    PR["MOHA Policy Reviewer<br/>(read-only)"]

    subgraph Vercel
        APP["Copilot web app<br/>Next.js App Router"]
    end

    subgraph Neon["Neon Postgres (aws-ap-southeast-1)"]
        MAIN[("main branch<br/>production")]
        PREV[("preview/* branches<br/>one per PR")]
        DEV[("dev branch<br/>local work")]
    end

    SEED[("Seed data<br/>/data/*.json<br/>(synthetic, except monthly kWh and sunshine)")]
    GH["GitHub repo<br/>PRs + Actions CI"]

    FM --> APP
    ML --> APP
    PR --> APP
    APP -->|"DATABASE_URL (production)"| MAIN
    APP -->|"DATABASE_URL (preview)"| PREV
    SEED -->|"loaded by db:seed (GI-11)"| Neon
    GH -->|preview & production deploys| Vercel
    GH -->|"migrations, temporary test branches"| Neon
```

The app has one runtime dependency: **Neon Postgres**. Each environment connects to its own Neon branch through `DATABASE_URL`:

| Environment | Neon branch | How it gets `DATABASE_URL` |
|---|---|---|
| Local (`npm run dev`) | `dev` | `.env.local` (git-ignored) |
| Vercel preview | `preview/<git-branch>`, one per PR, branched from `main` | Neon–Vercel integration, at deploy time |
| Vercel production | `main` | Neon–Vercel integration |

Preview branches are deleted automatically when their Git branch is deleted. The seed JSON stays in the repo as the versioned source of the demo data.

---

## 3. Logical architecture

The app has four layers, plus the database client underneath the data-access layer. Dependencies point **inwards**: the UI depends on the application services, and the services depend on the domain. The domain depends on nothing.

```mermaid
flowchart TB
    subgraph UI["Presentation: src/app, src/components"]
        P1[Pages: Server Components]
        P2[Interactive widgets: Client Components]
    end

    subgraph SVC["Application services: src/server"]
        S1[Monitoring service]
        S2[Anomaly service]
        S3[Work-order service]
        S4[Reporting service]
    end

    subgraph DOM["Domain: src/domain (pure TS, no I/O)"]
        D1[types.ts + zod schemas]
        D2[baseline.ts]
        D3[rules/*.ts: anomaly rules]
        D4[savings.ts: RM & CO₂]
        D5[workOrder.ts: state machine]
        D6[factors.ts: tariffs & emission factors]
    end

    subgraph DATA["Data access: src/data"]
        R1[ComplexRepository, ReadingRepository]
        R2[WorkOrderStore]
        R3["Postgres and in-memory implementations<br/>index.ts picks one"]
    end

    subgraph DB["Database: src/db"]
        B1["client.ts: getDb(), Drizzle on Neon"]
        B2[schema.ts: tables]
        B3[reset.ts: Reset demo]
    end

    MIG[("drizzle/<br/>SQL migrations")]

    UI --> SVC --> DOM
    SVC --> DATA
    DATA --> DOM
    DATA --> DB
    B2 -.->|db:generate| MIG
```

**Rules:**
- `src/domain` must never import from Next.js, React, `fs`, `fetch` or `src/db`. This is what makes it easy to unit-test and to explain at the defence. ESLint enforces it.
- Pages call services. Services combine repositories with domain functions.
- Only `src/data` (and the seed and reset scripts) touch `src/db`. Services never import Drizzle.
- All data entering the system goes through a `zod` schema: seed files at load time, rows read from Postgres in the repositories, and form and API payloads at request time.

---

## 4. Core loop: Monitor → Detect → Act → Track & Report

```mermaid
sequenceDiagram
    actor FM as Facility Manager
    actor ML as Maintenance Lead
    participant UI as Web app
    participant SVC as Services
    participant DOM as Domain (pure)
    participant ST as WorkOrderStore

    FM->>UI: Open complex (e.g. BSI)
    UI->>SVC: getComplexOverview(id)
    SVC->>DOM: computeBaseline(readings)
    SVC->>DOM: runRules(readings, baseline)
    DOM-->>SVC: Anomaly[] (severity, likely cause, excess kWh/m³)
    SVC-->>UI: Baseline vs recent + anomalies
    Note over FM,DOM: MONITOR + DETECT

    FM->>UI: Create work order on anomaly
    UI->>SVC: createWorkOrder(anomalyId)
    SVC->>DOM: buildWorkOrder(anomaly, playbook)
    SVC->>ST: save(Open)
    Note over FM,ST: ACT

    ML->>UI: Filter actions, update status
    UI->>SVC: transition(id, InProgress → Resolved)
    SVC->>DOM: assertTransition()
    SVC->>ST: save(Resolved, resolvedAt)

    FM->>UI: View savings report
    UI->>SVC: getSavingsSummary()
    SVC->>DOM: estimateSavings(resolved orders, factors)
    DOM-->>UI: RM, kWh, m³, kgCO₂e + policy alignment notes
    Note over FM,ST: TRACK & REPORT
```

---

## 5. Domain model

### 5.1 Types (`src/domain/types.ts`)

Each type has a matching `zod` schema. The TypeScript types are inferred from the schemas with `z.infer`, so the two can never drift apart. The shapes below match the tables in section 8.3 (GI-03). Enums live in `src/domain/enums.ts`, form input schemas in `src/domain/inputs.ts`, display labels in `src/domain/displayIds.ts` and demo-clock helpers in `src/domain/time.ts`.

Times are ISO 8601 strings with an offset (`"2026-12-02T23:59:59+08:00"`); calendar dates are `"YYYY-MM-DD"` in local time. The repositories (GI-12) convert to and from database types. Fields that can be empty are `null`, as in the database.

```ts
type ComplexId = string;          // slug, e.g. "bsi-johor"
type UtilityType = "electricity" | "water";
type Severity = "low" | "medium" | "high" | "critical";
type WorkOrderStatus = "Open" | "InProgress" | "Resolved";
type Role = "FacilityManager" | "MaintenanceLead" | "Reviewer";
type RootCause = "clogged-filters" | "faulty-vsd" | "stuck-damper" | "wrong-set-point"
               | "leak" | "schedule-override" | "other";
type RuleId = "ahu-overconsumption" | "off-hours-load" | "continuous-baseload-creep" | "water-surge";

interface Portfolio { complexCount: number; annualSpendRM: number }  // one row: 19, RM 26.87M

interface Complex {
  id: ComplexId;
  name: string;                   // "Bangunan Sultan Iskandar"
  shortName: string;              // "BSI Johor"
  state: string;                  // "Johor"
  floorAreaM2: number;
  annualUtilitySpendRM: number;   // public capstone figure
}
interface ComplexWithMeters extends Complex { meters: Meter[] }

interface Meter {
  id: string;
  complexId: ComplexId;
  name: string;                   // generic label, e.g. "AHU-3"
  location: string;               // generic zone, e.g. "Zone A"; never a real layout
  utility: UtilityType;
  system: "whole-building" | "AHU" | "chiller" | "lighting" | "cold-chain" | "water-main";
  unit: "kWh" | "m3";             // kWh for electricity, m3 for water
}

interface Reading {
  meterId: string;
  timestamp: string;              // ISO 8601 with offset
  value: number;                  // consumption over the interval, ≥ 0
}

interface Team { id: string; name: string }

interface Baseline {
  meterId: string;
  method: "hour-of-week-median";
  windowWeeks: number;            // the window asked for (default 4)
  weeksOfData: number;            // how much of it the readings cover; < windowWeeks = partial
  expected: (number | null)[];    // 168 values; index = hour of week (0 = Monday 00:00); null = no data
}

interface Anomaly {
  id: string;                     // deterministic: rule id + meter id + start time
  label: string;                  // display label, e.g. "A-101"
  meterId: string;
  complexId: ComplexId;
  ruleId: RuleId;
  severity: Severity;
  start: string;
  end: string | null;             // null while ongoing
  observed: number;
  expected: number;
  excess: number;                 // observed − expected, in meter units
  likelyCause: string;            // from the rule's explanation
}
// DetectedAnomaly is the same without `label`, as the rules return it.

interface WorkOrder {             // one work_orders row
  id: string;                     // uuid
  number: number;                 // 31 → "WO-031"
  anomalyId: string;
  anomalyLabel: string;           // "A-101"
  complexId: ComplexId;
  meterId: string;
  title: string;
  severity: Severity;
  status: WorkOrderStatus;
  assigneeTeamId: string | null;
  dueDate: string | null;         // "YYYY-MM-DD"
  raisedByRole: Role;
  createdAt: string;
  startedAt: string | null;
  resolvedAt: string | null;      // set exactly when status is Resolved
  updatedAt: string;
}

interface WorkOrderStep {         // the checklist, copied from the rule's playbook
  id: string; workOrderId: string; position: number; text: string;
  doneAt: string | null; doneByRole: Role | null; note: string | null;
}
interface WorkOrderNote  { id: string; workOrderId: string; author: string; text: string; createdAt: string }
interface WorkOrderEvent {        // status changes; fromStatus is null on creation
  id: string; workOrderId: string; fromStatus: WorkOrderStatus | null;
  toStatus: WorkOrderStatus; actorRole: Role; at: string;
}

interface SavingsEstimate {
  workOrderId: string;
  avoidedKWh: number;
  avoidedM3: number;
  savedRM: number;
  avoidedKgCO2e: number;
  assumptions: string[];          // shown in the UI for transparency
}
interface WorkOrderResolution extends SavingsEstimate {  // stored at resolve time
  summary: string;
  resolvedOn: string;             // "YYYY-MM-DD", not in the future
  rootCause: RootCause;
  verified: boolean;
}
```

**Display labels.** An anomaly keeps its label once given; the seed fixes A-101 to A-105. `assignAnomalyLabels(anomalies, existing)` gives each new anomaly the next unused number, in start-time order with the id as tiebreak, so re-running the rules does not relabel anything.

**Form inputs** (`inputs.ts`): create work order, change status (start or reopen), tick a step, add a note, mark resolved. Schemas whose rules depend on today's date (due date not in the past, resolved date not in the future) are factories that take `now` from the demo clock.

### 5.2 Work-order state machine (`src/domain/workOrder.ts`)

```mermaid
stateDiagram-v2
    [*] --> Open: created from anomaly
    Open --> InProgress: assigned / started
    InProgress --> Resolved: intervention logged
    InProgress --> Open: reopened
    Resolved --> [*]
```

`assertTransition(from, to)` rejects any transition not shown above. Savings are calculated **only** for `Resolved` orders.

- `buildWorkOrder(anomaly, input, { id, now, raisedByRole })` makes the Open order, its checklist and the creation event. Severity, complex, meter and anomaly label come from the anomaly; the title and steps come from the create form, which the dialog prefills from the anomaly and its playbook. The order's number, and the step and event ids, are given by the database.
- `transitionWorkOrder(order, to, { now, actorRole })` checks the move, sets `startedAt` on the first start and `resolvedAt` on resolve, and returns the event for the activity feed.
- `canResolve(order, fields)` needs an InProgress order, a summary, a root cause and a resolved date, and lists every missing piece.
- `verifyRecovery(readings, baseline, now)` looks at the 6 complete local hours before `now`: `recovered` when every hour is at or below baseline × 1.10 (below baseline is fine), `not-recovered` when any hour is above, `insufficient-data` when an hour has no reading or no baseline. It only informs the resolve dialog's "verified" tick; it never blocks resolving.

---

## 6. Domain logic

### 6.1 Baseline (`baseline.ts`)

**Method: hour-of-week median.** For each meter, the expected value for each of the 168 hours of the week is the median of that hour over a trailing window of weeks (default 4).

This method suits ICQS complexes because:
- it captures their 24/7 operating pattern and their weekday/weekend differences;
- it is simple to explain;
- unlike a mean, it is not distorted by the spikes the rules are trying to find.

`computeBaseline(readings, { now, windowWeeks = 4 })` uses one meter's readings in [now − windowWeeks, now), in Asia/Kuala_Lumpur time. `now` comes from `DEMO_NOW`; a caller that wants to keep a recent period out of the baseline passes an earlier `now`. With less data than the window, the baseline uses what exists and `weeksOfData` says how much. An hour of the week with no reading is `null`, so the chart shows a gap and the rules skip that hour. `expectedFor(baseline, timestamp)` returns the value for one instant.

### 6.2 Anomaly rules (`rules/*.ts`)

Every rule is a pure function with the same signature, so new rules can be added without touching the engine:

```ts
interface RuleContext {           // one meter at a time
  meter: Meter; readings: Reading[]; baseline: Baseline;
  config: RulesConfig;            // rules/config.ts
  factors: SavingsFactors;        // factors.ts, for the RM/day that sets severity
}
interface Rule {
  id: RuleId;
  appliesTo: (meter: Meter) => boolean;
  detect: (context: RuleContext) => DetectedAnomaly[];
  condition: (meter: Meter, config: RulesConfig) => string;  // "Why it was flagged" → Condition
  explanation: string;            // likely cause, shown to users
  playbook: (meter: Meter) => string[];                      // recommended steps → work order
}
```

`runRules({ meters, readings, baselines, config?, factors?, rules? })` runs every rule that applies to each meter and returns `{ anomaly, condition, playbook }[]`, sorted by start time then id. A rule needs the meter (its complex, unit and system) and the config as well as the readings and baseline, so `detect` takes one context object rather than the two arguments first proposed.

The threshold rules share one run detector: a run is consecutive eligible hours with observed > expected × multiplier. A missing hour or an hour of the week with no baseline breaks the run. A run still above threshold at the last reading is ongoing (`end: null`); otherwise `end` is the end of its last hour above threshold. `observed` and `expected` are averages over the run, per hour.

| Rule | Applies to | Triggers when | Example likely cause |
|---|---|---|---|
| `ahu-overconsumption` (GI-07) | AHU / chiller meters | Consumption > baseline × 1.25 for ≥ 6 consecutive hours | Clogged filters, a faulty VSD, a stuck damper or a wrong set-point |
| `off-hours-load` (GI-07) | Whole-building / lighting meters | Load in the complex’s off-hours window (22:00–06:00 at every complex) > baseline × 1.20 for ≥ 3 consecutive off-hours; a run carries across nights | Lighting or equipment left on, a BMS schedule override |
| `continuous-baseload-creep` (GI-08) | Whole-building / chiller / cold-chain meters | Daily minimum load > the baseline's minimum for that day × 1.05 for ≥ 5 consecutive complete days, and rising over them (positive least-squares slope) | Equipment not cycling, cold-chain door seals failing |
| `water-surge` (GI-08) | Water meters | Night flow (the off-hours window) > baseline × 2.0 for ≥ 3 consecutive night hours, or a day's total > the baseline's daily total × 1.5 | A leak, a running cistern, a cooling-tower overflow |

The day-based checks (baseload creep, the water daily jump) use complete local days only: a day with a missing hour, or with no baseline for one of its hours, breaks the run of days. A run that includes the last complete day is ongoing; otherwise `end` is midnight after its last day. For creep, `observed` and `expected` are the run's average daily minimum and baseline minimum, per hour. A day that a night-flow anomaly on the same meter overlaps never counts as a water daily jump, so one leak gives one anomaly and one work order; jump days before and after it still count. Baseload creep was first scoped to whole-building meters only; GI-08 widened it to chiller and cold-chain meters, since the demo's creep anomalies are on the chiller plant and the cold-chain store.

**Severity** depends on the estimated RM impact per day of the excess, not only on the percentage deviation. A 30% spike at BSI matters more than a 30% spike at a small complex. Bands: critical above RM 500/day, high above RM 200, medium above RM 50, low otherwise. The RM/day counts the excess over the hours a day the rule applies (24 for AHUs, baseload creep and water daily jumps; the off-hours window for off-hours load and water night flow).

All thresholds sit in one `rules/config.ts` so they can be tuned and shown to reviewers.

### 6.3 Savings (`savings.ts`, `factors.ts`)

For a resolved work order:

```
avoidedUnits  = excess rate during the anomaly × assumed duration avoided
savedRM       = avoidedKWh × electricityTariffRMperKWh + avoidedM3 × waterTariffRMperM3
avoidedKgCO2e = avoidedKWh × gridEmissionFactorKgPerKWh
```

- The **"assumed duration avoided"** is the period the waste would have continued without intervention. It is a named, configurable assumption (30 days, confirmed on GI-29), not a hidden constant.
- **Tariffs and the grid emission factor** live in `factors.ts`. The tariffs were confirmed on GI-29 and the emission factor was set on GI-33: RM 0.454/kWh (Energy Commission RP4 base tariff, Peninsular Malaysia), RM 5.30/m³ (Ranhill SAJ non-domestic, above 35 m³) and 0.739 kgCO₂e/kWh (JKR solar benchmark, 791 tCO₂e per 1,070 MWh; GI-33 replaced the Energy Commission's provisional 0.740). Each value comes with a source note, and every `SavingsEstimate` carries its `assumptions[]` so the UI can show them. This meets the brief's requirement for "savings formula transparency".
- **Stored savings use the daily excess rounded to the nearest 10 units** (kWh or m³; `roundDailyExcess`, GI-14). The excess is a measured average, so 1,839.51 kWh/day for A-101 is stored as 1,840 kWh/day, which gives RM 25,061, 55,200 kWh and 40.8 tCO₂e over 30 days. The rounding is listed in the resolution's assumptions. The anomaly screens still show the unrounded RM/day.
- Portfolio totals are shown against the **15%–20% / RM4.0M–RM5.3M per year** target. They are labelled as MVP estimates on synthetic data.

### 6.4 Monthly electricity and carbon (`energy.ts`, GI-33)

`data/monthly-electricity.json` holds 12 months of kWh for 2026: the pilot site, Bangunan Sultan Iskandar, and all 19 complexes together. It is a demo baseline built from the ICQS electricity report; `data/README.md` says how each month was set. It has no database table: nobody edits it in the app, and Reset demo leaves it alone. `src/server/energy.ts` parses it with zod, and `energy.ts` computes `kgCO2e = kWh × gridEmissionFactorKgPerKWh`.

The figures appear on `/energy` and in two cards on the overview. Headline figures and sections carry a **Demo baseline**, **Reported**, **Synthetic** or **Projected** (GI-36) label (`DataSourceBadges`), a quiet note with a dot so it is not read as a severity (GI-35).

### 6.5 Projected solar (`solar.ts`, GI-36)

No solar system is installed at Bangunan Sultan Iskandar yet, so `/solar` shows projections, labelled **Projected**. `projectSolar` takes the 2026 electricity use (section 6.4) and a yearly solar share of 25%, 30% or 35% (the target is 25–35%), and spreads the year over the months by average sunshine (`data/solar-irradiance.json`). Each month is marked below, on or above the target.

```
gridBillAvoidedRM = solarKWh × electricityTariffRMPerKWh
netSavingRM       = gridBillAvoidedRM × sareDiscount
avoidedKgCO2e     = solarKWh × gridEmissionFactorKgPerKWh
```

The net saving is far smaller than the bill avoided because under SARE (no upfront cost) MOHA still buys the solar kWh. The discount, 15.5%, comes from JKR's 2019 example (RM 0.43 against RM 0.509) and is a demo value until a provider makes an offer; at today's tariff it implies a solar price of RM 0.384/kWh. Both RM figures use the average tariff, which includes capacity and network charges that solar may not reduce, so the real net saving could be much smaller or a loss. The page says this next to the headline figures. The projection counts all output as used on site and does not check roof area or the SARE limit of 75% of maximum demand; the page says so. When a system is installed, metered months replace the projected ones in `src/server/solar.ts`.

---

## 7. Presentation layer

### 7.1 Routes (`src/app`) (proposed)

| Route | Primary user | Purpose | Loop stage |
|---|---|---|---|
| `/` | All | Overview of the pilot site: what the ongoing anomalies cost per day and the one to act on first (the costliest with no work order, GI-35), open anomalies, savings to date, its share of the ICQS utility spend | Monitor |
| `/complexes/[id]` | Facility Manager | Baseline vs recent charts per meter; anomaly list for the complex | Monitor, Detect |
| `/anomalies/[id]` | Facility Manager | Anomaly detail: observed vs expected, likely cause, "Create work order" button | Detect, Act |
| `/work-orders` | Maintenance Lead | Filterable list (status, complex, severity) | Act |
| `/work-orders/[id]` | Maintenance Lead | Recommended steps, status transitions, notes | Act |
| `/energy` | All | Monthly kWh and tCO₂e of Bangunan Sultan Iskandar, carbon calculator (section 6.4) | Monitor, Track & Report |
| `/solar` | All | Projected solar kWh, RM and tCO₂e of Bangunan Sultan Iskandar against the 25–35% target (section 6.5) | Monitor, Track & Report |
| `/report` | Policy Reviewer | Aggregate RM / kWh / m³ / CO₂ savings, assumptions, EECA 2024 / RMK-13 / WST 2040 alignment notes | Track & Report |

- Pages are **Server Components** that call services directly.
- Interactive parts (charts, filters, status buttons) are **Client Components**.
- Mutations go through **Server Actions** (`src/server/actions`), which call `authorize()`, validate input with `zod`, call a service and revalidate the pages. Each returns `{ ok: true, data }` or `{ ok: false, error, message, fieldErrors? }` (`src/server/actions/results.ts`), so the forms can show messages per field.

### 7.2 Roles (proposed)

SSO is out of scope. A simple **role switcher** (Facility Manager, Maintenance Lead, Reviewer) in the header (under the ministry crest and name, GI-38) sets a cookie. It changes:
- which actions are shown (for example, the Reviewer sees no edit buttons);
- the default landing page.

The role switcher is for demonstration only. It is **not** a security boundary, and the UI says so.

### 7.3 Languages (`src/i18n`, GI-37)

The **EN / BM** switch in the header shows every screen in English or Bahasa Malaysia. The choice is kept for a year in the `icqs-locale` cookie; English is the default. It changes only words, dates and "million"/"juta": URLs, stored data and figures stay the same, so two people can use the same work order in different languages.

- **English is the source text and the key.** Components call `t("Work orders")`; the Malay is in `src/i18n/ms/ui.ts`. A string with no Malay is a type error.
- **Text that arrives as data** (anomaly titles, rule steps, assumptions, error messages, seeded work orders) stays in English in `src/domain` and the database. Components pass it through `tx()`, which looks it up in `src/i18n/ms/content.ts`, with `{placeholders}` for names and numbers. `tests/i18n` fails when a rule, title, factor source or seeded work order has no Malay.
- **Text a person types** is shown as written: titles go through `txTitle()` and notes through `txTyped()`, which translate only the seeded work orders' own text (`MS_SEEDED`) and titles the app generated. A prefilled title or step that the user leaves alone is saved in English, so it can be shown in either language.
- `useI18n()` from `#i18n` works in Server and Client Components (`imports` in package.json picks the file); async components use `await getI18n()`.
- The language is read from a cookie, so the header, navigation and footer render at request time instead of in a static shell.

---

## 8. Data and persistence

### 8.1 Seed data (`/data`)

```
data/
  README.md             # says which data is synthetic and where its figures come from
  portfolio.json        # portfolio totals: complex count and annual spend
  complexes.json        # the pilot site, BSI Johor (public figures only; GI-34)
  meters.json
  teams.json
  work-orders.json      # seeded work orders, incl. the resolved ones
  anomaly-labels.json   # fixed labels for the seeded anomalies
  readings/
    bsi-johor.json      # hourly readings, ~8 weeks per meter
scripts/
  generate-seed.ts      # deterministic generator (fixed random seed)
  load-seed.ts          # validates data/*.json and loads it into a Neon branch (GI-11)
  wait-for-vercel-preview.sh
```

- `generate-seed.ts` produces realistic 24/7 load profiles: a cooling-driven daily curve, a weekday/weekend difference and noise. It then **injects known anomaly scenarios** (for example, an AHU spike and a night-time water surge), all at the pilot site, BSI.
- The demo is therefore repeatable, and tests can check that each injected scenario is detected.
- Seed files are validated against the `zod` schemas in a unit test, so a bad seed fails CI.
- Meters carry **generic zone labels** (for example "AHU-3, Zone A"), never real layouts or equipment locations.
- The rules find the five seeded anomalies (A-101 to A-105) against a baseline whose 4-week window ends 14 days before `DEMO_NOW` (18 Nov 2026, 23:59:59; `rulesBaselineNow` in `src/domain/monitoring.ts`, shared with the seed generator). A window ending at `DEMO_NOW` would absorb the 9- and 12-day baseload creeps, so the services (GI-13) must pass this earlier `now`. Their fixed labels are in `data/anomaly-labels.json`, which has no database table: the services pass them to `assignAnomalyLabels` as `existing`. The anomalies behind the resolved orders (A-088, A-093, A-097) are not in the readings, so a work order's `anomalyId` may not match a live anomaly.

### 8.2 Seed loader and Reset demo (GI-11)

The JSON in `data/` is the versioned source; Postgres is where the app reads it.

- `npm run db:seed` (`scripts/load-seed.ts`) validates every seed file with its `zod` schema, then loads the portfolio, complexes, meters, readings, teams and the seeded work orders in **one transaction**. A file that fails validation stops the load and writes nothing. Running it twice leaves the same rows.
- The zod schemas of the seed files live in `src/data/seed-schemas.ts`, shared by the generator and the loader. The load itself is `loadSeed()` in `src/db/seed.ts`; it upserts the reference data on each table's key, replaces the seeded work orders, prunes what is no longer in the seed, and moves the work-order number sequence past the seeded numbers (next order WO-031).
- **Pruning (GI-34).** A load deletes complexes and meters that are not in the seed, with their readings and every work order at them, app-created ones included. An empty `complexes.json` or `meters.json` is refused. Other work orders created in the app are kept. If one of them is active on the same anomaly as a seeded active order, it stays and the seeded one is skipped until the next Reset demo.
- Each load also stores a SHA-256 fingerprint of the seed files in `seed_state` (GI-31). The fingerprint hashes the parsed JSON of every file in `SEED_FILES`, so formatting and line endings do not change it.
- Every deploy runs `db:seed -- --if-changed` after its migrations (`npm run vercel-build`). A new, empty branch is seeded automatically. A branch that already holds data (production `main`, or a preview copied from it) is reloaded only when the deploy's `data/` files differ from its stored fingerprint, or it has none (a branch seeded before GI-31), and is otherwise left alone. A reload replaces the seeded work orders, so one changed during a demo returns to its seeded state on that deploy; work orders created in the app are kept, except as described under Pruning. On production, `db:seed` refuses to run without `--if-empty`, `--if-changed` or `--force`.
- `resetDemo()` in `src/db/reset.ts` deletes all work-order data (steps, notes, events and resolutions cascade) and reloads the seeded work orders in one transaction. The reference data cannot be changed in the app, so it stays as loaded. The **Reset demo** button calls it before each presentation. On production it runs only when `ALLOW_DEMO_RESET=true`.

### 8.3 Tables (GI-03)

The Drizzle schema in `src/db/schema.ts` defines ten tables for the copilot, plus `seed_state` for the seed loader. `npm run db:generate` writes SQL migrations to `drizzle/`, and `npm run db:migrate` applies them. Each Vercel deploy runs `npm run vercel-build` (`db:migrate`, then `db:seed -- --if-changed`, then `next build`), so previews migrate their own Neon branch and production migrates `main`; a failed migration fails the build and nothing is deployed.

| Group | Tables |
|---|---|
| Reference data | `portfolio`, `complexes`, `meters`, `readings`, `teams` |
| Work orders | `work_orders`, `work_order_resolutions`, `work_order_steps`, `work_order_notes`, `work_order_events` |
| Seed bookkeeping | `seed_state`: one row with the fingerprint of the seed last loaded (GI-31) |

- Foreign keys are enforced (`on delete restrict` for reference data; a work order's steps, notes, events and resolution are deleted with it), and only one active (Open or InProgress) work order is allowed per `anomaly_id`, through a partial unique index.
- `work_orders.number` is an identity column. The seed loader (GI-11) inserts the seeded numbers and moves the sequence past them.
- Anomaly ids are deterministic (rule id + meter id + start time), so a work order still points at the same anomaly after the rules run again.
- Savings are stored in `work_order_resolutions` when an order is resolved, so the report does not change if a factor is later corrected.

### 8.4 Work-order persistence (answers open question 2)

**Decision: Neon Postgres, shared by every viewer.** Reviewers must see one demo state: a work order created on one laptop has to appear on the reviewer's screen. That rules out the browser-local store this document first proposed, which kept a separate state in each browser. In-memory module state is still ruled out, because it is lost on every cold start.

Services depend on an interface, not on a specific storage technology:

```ts
interface WorkOrderStore {
  list(filter?: WorkOrderFilter): Promise<WorkOrder[]>;
  get(id: string): Promise<WorkOrder | null>;
  save(order: WorkOrder): Promise<void>;
  reset(): Promise<void>;         // "Reset demo" button
}
```

| Implementation | Where | Used by |
|---|---|---|
| **`PostgresWorkOrderStore`** | `src/data`, on the Drizzle client from `src/db` | The app, in every environment |
| `InMemoryWorkOrderStore` | `src/data` | Service unit tests only, so they run without a database |

The real interface (`src/data/repositories.ts`, GI-12) replaces `save` with `create` (the database gives the display number), `transition` and `resolve`, and also covers steps, notes, events, resolutions, teams and a `peekNextNumber` for display. `src/data/index.ts` chooses the Postgres implementation for the app. A status change and its event (and, on resolve, the resolution) are written in one transaction, and only if the order is still in the status it was read in. Integration tests run the Postgres implementation against a temporary Neon branch in CI.

---

## 9. Extension seams (v2+, not built)

| Future capability | Seam that makes it possible |
|---|---|
| Live smart meters / BMS / SCADA | An ingestion job writes real readings into the `readings` table; `ReadingRepository`, the domain and the rules are unchanged |
| More complexes (all 19) | Data-driven: add rows to `complexes` and `meters` (through the seed or an admin import) |
| ML anomaly detection | Add a `Rule` implementation backed by a model; it keeps the same `Anomaly` output |
| SSO / real roles | Replace the role-cookie helper with an auth provider; route guards already centralised in `src/server/auth.ts` |
| JKR outcome-contract reporting | A new reporting service that consumes the existing `SavingsEstimate` records |

---

## 10. Repository layout

```
.
├─ BRIEF.md
├─ ARCHITECTURE.md
├─ README.md
├─ .env.example                 # variable names only (DATABASE_URL, DEMO_NOW, ALLOW_DEMO_RESET); no values
├─ .github/workflows/
│  ├─ ci.yml                    # ci job: install → typecheck → lint → test → build; db job: migrations + integration tests
│  ├─ e2e.yml                   # Playwright demo test against the PR preview (GI-27)
│  └─ cleanup-preview-branches.yml # deletes a closed PR's Neon preview branch
├─ data/                        # synthetic seed data (section 8.1), incl. anomaly-labels.json; monthly kWh (section 6.4); average sunshine (section 6.5)
├─ drizzle/                     # SQL migrations generated from src/db/schema.ts
├─ e2e/                         # Playwright: demo test, axe scan, phone width (GI-27), both languages (GI-37)
├─ mockup/                      # static HTML screen mockups: original design, not deployed (GI-32); GI-35 replaced the layout
├─ scripts/
│  ├─ generate-seed.ts
│  ├─ load-seed.ts
│  └─ wait-for-vercel-preview.sh # e2e.yml: waits for the PR preview, prints its URL (GI-27)
├─ src/
│  ├─ app/                      # routes (section 7.1), layouts, server actions, /api/health
│  ├─ components/               # UI + charts (client components where needed)
│  ├─ i18n/                     # English / Bahasa Malaysia: translator and Malay wording (section 7.3)
│  ├─ server/                   # application services, clock, auth/role and language helpers
│  ├─ data/                     # repositories and WorkOrderStore: Postgres + in-memory
│  ├─ db/                       # Drizzle client (getDb), schema, reset
│  └─ domain/                   # pure TS: types, schemas, baseline, rules, savings, workOrder
└─ tests/
   ├─ components/               # screen and chart tests (Testing Library)
   ├─ data/                     # seed-schema validation, repositories, injected scenarios
   ├─ db/                       # schema type checks
   ├─ domain/                   # unit tests: rules, baseline, savings, transitions
   ├─ i18n/                     # Malay is complete and keeps its placeholders (GI-37)
   ├─ integration/              # Postgres tests on a temporary Neon branch (ci.yml db job)
   └─ server/                   # service tests on the in-memory fakes
```

**Tooling:** Next.js (App Router) · TypeScript `strict` · Tailwind CSS · `zod` · Drizzle ORM with the `@neondatabase/serverless` driver · Recharts (charts) · Vitest (unit tests) · Playwright (end-to-end) · ESLint.

---

## 11. Quality, CI/CD and deployment

```mermaid
flowchart LR
    B["feature/* branch"] -->|push| PR["Pull Request"]
    PR --> CI["ci.yml<br/>install → tsc --noEmit → lint → test → next build<br/>+ migrations and integration tests on a temporary Neon branch"]
    PR --> PV["Vercel Preview URL<br/>+ its own Neon preview branch, migrated by the build"]
    PV --> E2E["e2e.yml<br/>Playwright demo test on the preview"]
    CI -->|all green + review| M["merge to protected main"]
    E2E -->|green| M
    M --> PROD["Vercel Production build<br/>db:migrate on Neon main → next build"]
```

- **Branch protection on `main`:** requires a PR, a passing `ci.yml` and no direct pushes.
- **Quality gates:** `tsc --noEmit`, ESLint, Vitest and `npm run build` must all pass with zero errors.
- **Test focus:** the domain layer. Every rule has tests for both firing and not firing. The savings formulas have worked examples that match what will be presented at the defence. Every invalid state transition is rejected. Repositories have integration tests against a real temporary Neon branch.
- **Workflows:**

  | Workflow | When | What it does |
  |---|---|---|
  | `ci.yml` | Every PR and push to `main` | `ci` job: the quality gates. `db` job: checks the migrations match the schema, applies them to a temporary Neon branch, runs the integration tests there, then deletes the branch |
  | `e2e.yml` | Every PR from this repository, once its Vercel preview deploys | Waits for the "Vercel" commit status (fails at once if the deploy fails), then runs the Playwright demo test, the axe scan of every page and the phone-width check against the preview URL |
  | `cleanup-preview-branches.yml` | A PR closes (merged or not), or run by hand | Deletes the `preview/…` Neon branch the Neon–Vercel integration made for that PR; run by hand, it sweeps every `preview/…` branch whose PR is no longer open. Never touches `main`, `dev` or CI's `ci/run-…` branches |

- **Secrets:** connection strings live only in Vercel Environment Variables (set by the Neon–Vercel integration) and in local `.env.local`. `.env*` is git-ignored, and `.env.example` lists the variable names. GitHub Actions uses:

  | Secret | Used by | Purpose |
  |---|---|---|
  | `NEON_API_KEY` | `ci.yml`, `cleanup-preview-branches.yml` | Create and delete Neon branches |
  | `NEON_PROJECT_ID` | `ci.yml`, `cleanup-preview-branches.yml` | Which Neon project to act on |
  | `VERCEL_AUTOMATION_BYPASS_SECRET` | `e2e.yml` | Lets the test through Vercel's preview protection |

  All three are set in the repository. Without the Neon secrets (for example on a fork's PR), the `db` job and the cleanup workflow skip their Neon steps with a warning instead of failing.

- **Health check:** `GET /api/health` runs `select 1` and returns `ok` (200) or `unavailable` (503), with no error detail.

---

## 12. Non-functional notes

- **Performance:** one complex × 7 meters × 8 weeks of hourly data comes to about 9,400 rows. Reading them from Postgres and calculating baselines and rules on the server per request is fast enough. Cache results per complex if needed, with `use cache` (Cache Components is enabled).
- **Demo clock:** the seed ends on a fixed date, so "now" comes from `DEMO_NOW` (default `2026-12-02T23:59:59+08:00`) through `src/server/clock.ts`, never from `Date.now()` in the domain. The screens show the same numbers on the day of the defence as on the day the seed was made.
- **Neon cold starts:** Neon suspends an idle compute, and the first query afterwards takes a few seconds. Before a presentation, open `/api/health` (or any page) a minute early to wake the database, then press **Reset demo**.
- **Explainability:** every anomaly shows observed vs expected and the rule that fired. Every savings figure shows its assumptions.
- **Accessibility:** charts have a data-table fallback; severity is not shown by colour alone.
- **Data protection:** synthetic or public figures only, as the brief requires, in a public repository. The one exception is the monthly kWh of section 6.4, which the owner confirmed may be public (1 Jan 2027). Meters use **generic zone labels** (Zone A, Zone B) instead of real locations. Nothing operational or security-sensitive about border complexes is modelled, such as layouts or equipment locations.

---

## 13. Decisions and open questions

| # | Brief's open question | Answer |
|---|---|---|
| 1 | Framework / package setup | Next.js App Router + TypeScript strict + Tailwind + zod + Drizzle ORM + Recharts + Vitest (scaffold in GI-01; Drizzle and Neon in GI-02, the schema from GI-03) |
| 2 | Work-order persistence | **Neon Postgres**, one shared demo state for every viewer, behind the `WorkOrderStore` interface (section 8.4). Each environment uses its own Neon branch. In-memory fakes are for tests only |
| 3 | Demo complexes and scenarios | **BSI Johor only** (GI-34; largest burden, RM15.20M/yr): AHU overconsumption, and a night-time water surge to show the water/WST 2040 angle. The other 18 complexes count only in the portfolio totals |

**Confirmed on GI-29** (each decision is recorded on the issue):
- the tariffs, with their citations in `factors.ts` (section 6.3); GI-33 later replaced the emission factor confirmed here;
- 30 days as the "assumed duration avoided" in savings estimates;
- severity bands: critical above RM 500/day, high above RM 200, medium above RM 50; off-hours 22:00–06:00 at every complex;
- `DEMO_NOW` for the defence: 2026-12-02T23:59:59+08:00.
