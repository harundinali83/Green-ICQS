import { use } from "react";
import { getI18n } from "@/server/locale";
import type { I18n } from "./translator";

// `useI18n` in Server Components, which have no context: the language comes
// from the request's cookie. package.json `imports` maps "#i18n" to this file
// for Server Components and to useI18n.client.ts everywhere else, so a
// component used on both sides (Badge, DataTable, …) has one import.
// An async component uses `await getI18n()` instead.

export function useI18n(): I18n {
  return use(getI18n());
}
