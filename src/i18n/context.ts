import { createContext } from "react";
import { EN, type I18n } from "./translator";

/** The viewer's language in Client Components; `LocaleProvider` sets it. */
export const I18nContext = createContext<I18n>(EN);
