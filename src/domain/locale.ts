import { z } from "zod";

// The languages the app can be read in (GI-37): English and Bahasa Malaysia.
// The domain writes English; `src/i18n` turns it into the viewer's language.

export const LocaleSchema = z.enum(["en", "ms"]);
export type Locale = z.infer<typeof LocaleSchema>;

export const DEFAULT_LOCALE: Locale = "en";

/** A cookie value → a language; anything unknown gives `DEFAULT_LOCALE`. */
export function parseLocale(value: string | undefined | null): Locale {
  const parsed = LocaleSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_LOCALE;
}
