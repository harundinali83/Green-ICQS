"use client";

import type { ReactNode } from "react";
import type { Locale } from "@/domain/locale";
import { I18nContext } from "./context";
import { I18N } from "./translator";

/** Gives every Client Component under it the viewer's language (GI-37). */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <I18nContext value={I18N[locale]}>{children}</I18nContext>;
}
