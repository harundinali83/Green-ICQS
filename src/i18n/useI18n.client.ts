import { use } from "react";
import { I18nContext } from "./context";
import type { I18n } from "./translator";

/** `useI18n` in Client Components and tests: the language from `LocaleProvider`. */
export function useI18n(): I18n {
  return use(I18nContext);
}
