# Seed data

**All data in this folder is synthetic, except `monthly-electricity.json`.** The rest was made by `scripts/generate-seed.ts` for the capstone demo. None of that was read from a real meter, BMS or work-order system. This repository is public.

- **Figures.** The complex names and states, the annual utility spend of each pilot complex (BSI Johor RM 15.20M, KSAB RM 5.02M, BKH RM 1.98M) and the portfolio total (19 complexes, RM 26.87M a year) are public capstone figures. Floor areas are illustrative.
- **Monthly electricity.** `monthly-electricity.json` holds 12 months of kWh for 2026: Bangunan Sultan Iskandar, the pilot site, and the total of all 19 complexes (GI-33). January to August come from the ICQS electricity consumption report; September to December are each the June–August average (rounded so the year matches), the method that report uses for its yearly total. The generator does not write the file and the database does not load it.
- **Zones and equipment are made up.** Meters carry generic labels such as "AHU-3" and generic zones such as "Zone A". They do not describe the real layout, rooms, floors or equipment locations of any complex.
- **Readings** are hourly consumption from 8 Oct to 2 Dec 2026 (8 weeks), shaped like a 24/7 border complex: a cooling-driven daily curve, a weekday/weekend difference and noise. Each complex's electricity meters are separate loads that add up to the complex total; "Other building loads" is everything not sub-metered.
- **Work orders and teams** are invented demo records.

## Files

| File | Contents |
|---|---|
| `portfolio.json` | The single portfolio row: 19 complexes, RM 26.87M a year |
| `complexes.json` | The 3 pilot complexes |
| `meters.json` | Their 12 meters |
| `readings/<complex>.json` | Hourly readings, one per line, by meter then time |
| `teams.json` | The 4 teams work orders are assigned to |
| `work-orders.json` | WO-022, WO-025 and WO-027 (resolved, with savings), WO-029 (In progress) and WO-030 (Open), each with its steps, notes, events and resolution |
| `monthly-electricity.json` | Monthly kWh for 2026, January first |
| `anomaly-labels.json` | The fixed display labels A-101 to A-105 of the injected anomalies |

## Injected anomalies

| Label | Complex · meter | Rule | From | Severity |
|---|---|---|---|---|
| A-101 | BSI Johor · AHU-3 | ahu-overconsumption, +38% | 27 Nov, 14:00 | Critical |
| A-102 | BSI Johor · Lighting LP-2 | off-hours-load, +22% | 30 Nov, 22:00 | Medium |
| A-103 | KSAB · Water main | water-surge, night flow 3.8× | 29 Nov, 01:00 | High |
| A-104 | KSAB · Chiller-1 | continuous-baseload-creep, +14% | 24 Nov | Medium |
| A-105 | BKH · Cold-chain store | continuous-baseload-creep, +8% | 21 Nov | Low |

The rules find exactly these five when they compare the readings with the hour-of-week median baseline of the 4 weeks that end 14 days before `DEMO_NOW` (18 Nov 2026, 23:59:59). If the window ended at `DEMO_NOW`, the 9- and 12-day creeps would make up half the samples for some hours of the week, and the median would absorb them.

The anomalies behind the resolved work orders (A-088, A-093, A-097) are not in the readings: they were fixed before the period the screens show, and their savings are stored with each order.

## Regenerating

```sh
npm run seed:generate
```

The generator uses a fixed random seed, so running it again writes identical files. `tests/data/seed.test.ts` checks that the files match the generator, pass the zod schemas, give the anomalies and savings above, and name no real location.
