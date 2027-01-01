import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ReportScreen } from "@/components/report/ReportScreen";
import { parseReportQuery, periodRange } from "@/components/report/reportQuery";
import { localDate } from "@/domain/time";
import { getRole } from "@/server/auth";
import { now } from "@/server/clock";
import { getI18n } from "@/server/locale";
import { DEFAULT_REPORT_FROM, getSavingsReport } from "@/server/reporting";
import Loading from "../loading";

// The savings & policy report (GI-26), route `/report`, with the period in the
// query: `?period=30d` (reportQuery.ts). Every role sees the same figures; the
// Reviewer also gets the read-only banner.
//
// Cache Components: `searchParams`, the role cookie and the demo clock are
// request data, so the report renders at request time behind <Suspense>, as
// the other screens do.

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("Savings & policy report") };
}

async function ReportView({ searchParams }: PageProps<"/report">) {
  await connection();
  const [query, role] = await Promise.all([searchParams, getRole()]);
  const period = parseReportQuery(query);
  const today = localDate(now());
  const report = await getSavingsReport(periodRange(period, today, DEFAULT_REPORT_FROM));
  return <ReportScreen report={report} period={period} role={role} today={today} />;
}

export default function ReportPage(props: PageProps<"/report">) {
  return (
    <Suspense fallback={<Loading />}>
      <ReportView {...props} />
    </Suspense>
  );
}
