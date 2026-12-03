import { TimestampSchema } from "@/domain/types";

// The demo clock (ARCHITECTURE.md section 12, GI-13). The seed ends on
// 2 Dec 2026, so every service asks this for "now" and passes it to the domain
// functions; nothing in src/domain reads the system clock. With DEMO_NOW set,
// the screens show the same numbers on the day of the defence as on the day
// the seed was made.
//
//   DEMO_NOW unset or empty      → the default demo date below
//   DEMO_NOW=2026-12-02T23:59:59+08:00 (any ISO date-time with an offset) → that instant
//   DEMO_NOW=real                → the real time (live data only; the seed's
//                                  anomalies are not found against today's date)

/** The seed's last moment: DEMO_NOW's default. */
export const DEFAULT_DEMO_NOW = "2026-12-02T23:59:59+08:00";

/** The DEMO_NOW value that switches the demo clock off. */
export const REAL_TIME = "real";

/**
 * "Now" for the services: DEMO_NOW when set (default 2026-12-02T23:59:59+08:00),
 * else the real time when DEMO_NOW is "real". Throws on any other value, so a
 * typo fails loudly instead of silently showing different numbers.
 */
export function now(
  env: Record<string, string | undefined> = process.env,
  realNow: () => Date = () => new Date(),
): Date {
  const value = env.DEMO_NOW?.trim() ?? "";
  if (value === "") return new Date(DEFAULT_DEMO_NOW);
  if (value.toLowerCase() === REAL_TIME) return realNow();
  if (!TimestampSchema.safeParse(value).success) {
    throw new RangeError(
      `DEMO_NOW must be an ISO 8601 date-time with an offset (e.g. ${DEFAULT_DEMO_NOW}) or "${REAL_TIME}".`,
    );
  }
  return new Date(value);
}
