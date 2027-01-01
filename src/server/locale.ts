import { cookies } from "next/headers";
import { cache } from "react";
import { parseLocale } from "@/domain/locale";
import { I18N, type I18n } from "@/i18n/translator";

// The viewer's language (GI-37), kept in a cookie like the role. It changes
// only the words on screen: URLs, stored data and figures stay the same.

export const LOCALE_COOKIE = "icqs-locale";

/** The translator for this request. Cached, so a render always gets the same promise. */
export const getI18n = cache(async (): Promise<I18n> => {
  const store = await cookies();
  return I18N[parseLocale(store.get(LOCALE_COOKIE)?.value)];
});
