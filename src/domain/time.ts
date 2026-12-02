// Demo-clock helpers. Every time-relative function takes `now` as a parameter
// and never reads the system clock, so the demo always runs at the seed's end
// date (DEMO_NOW, read once in src/server/clock.ts). ARCHITECTURE.md section 12.
//
// The complexes are all in Malaysia, which is UTC+08:00 all year (no daylight
// saving), so local days are computed with a fixed offset.

/** An instant: a Date or an ISO 8601 date-time string with an offset. */
export type Instant = Date | string;

/** A half-open time window [from, to). */
export interface TimeWindow {
  from: Date;
  to: Date;
}

export const LOCAL_UTC_OFFSET_MINUTES = 8 * 60;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const OFFSET_MS = LOCAL_UTC_OFFSET_MINUTES * MINUTE_MS;

/** Milliseconds since the epoch of an instant; throws on an invalid one. */
export function toMs(instant: Instant): number {
  const ms = typeof instant === "string" ? Date.parse(instant) : instant.getTime();
  if (Number.isNaN(ms)) {
    throw new RangeError(`Invalid instant: ${String(instant)}`);
  }
  return ms;
}

/** The local calendar date (YYYY-MM-DD, Asia/Kuala_Lumpur) of an instant. */
export function localDate(instant: Instant): string {
  return new Date(toMs(instant) + OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * An instant as a local ISO 8601 string with the "+08:00" offset, to the second,
 * e.g. "2026-11-27T14:00:00+08:00": the format the seed writes and the anomaly
 * ids use, whatever offset the input was written in.
 */
export function toLocalIso(instant: Instant): string {
  return `${new Date(toMs(instant) + OFFSET_MS).toISOString().slice(0, 19)}+08:00`;
}

/** The local hour of the day of an instant, 0–23 (Asia/Kuala_Lumpur). */
export function localHour(instant: Instant): number {
  return Math.floor((((toMs(instant) + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / (60 * MINUTE_MS));
}

/** Midnight local time at the start of the day that contains `now`. */
export function startOfLocalDay(now: Instant): Date {
  const local = toMs(now) + OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - OFFSET_MS);
}

/** Today so far: from local midnight up to `now`. */
export function today(now: Instant): TimeWindow {
  return { from: startOfLocalDay(now), to: new Date(toMs(now)) };
}

/**
 * The last `days` local calendar days, today included, up to `now`.
 * `lastNDays(now, 7)` is "last 7 days"; `lastNDays(now, 30)` is "last 30 days".
 */
export function lastNDays(now: Instant, days: number): TimeWindow {
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError(`days must be a positive integer, got ${days}`);
  }
  const from = startOfLocalDay(now).getTime() - (days - 1) * DAY_MS;
  return { from: new Date(from), to: new Date(toMs(now)) };
}

/** Whole days between `start` and `now` ("ongoing for N days"); never negative. */
export function daysOngoing(start: Instant, now: Instant): number {
  return Math.max(0, Math.floor((toMs(now) - toMs(start)) / DAY_MS));
}

const HOUR_MS = 60 * MINUTE_MS;
/** 1970-01-01 was a Thursday: day 0 of the epoch is weekday 3 counting from Monday = 0. */
const EPOCH_WEEKDAY_FROM_MONDAY = 3;

/**
 * The local hour of the week of an instant, 0–167: 0 = Monday 00:00–00:59
 * Asia/Kuala_Lumpur, 167 = Sunday 23:00–23:59.
 */
export function hourOfWeek(instant: Instant): number {
  const local = toMs(instant) + OFFSET_MS;
  const day = Math.floor(local / DAY_MS);
  const weekday = (((day + EPOCH_WEEKDAY_FROM_MONDAY) % 7) + 7) % 7;
  const hour = Math.floor((local - day * DAY_MS) / HOUR_MS);
  return weekday * 24 + hour;
}

/** True when `instant` falls inside the half-open window [from, to). */
export function isWithin(instant: Instant, window: TimeWindow): boolean {
  const ms = toMs(instant);
  return ms >= window.from.getTime() && ms < window.to.getTime();
}
