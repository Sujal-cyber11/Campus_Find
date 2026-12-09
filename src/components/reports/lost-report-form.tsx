"use client";

import { ReportFormShell } from "@/components/reports/report-form-shared";

interface LostReportFormProps {
  todayIso: string;
  minDateIso: string;
}

export function LostReportForm({ todayIso, minDateIso }: LostReportFormProps) {
  return (
    <ReportFormShell type="lost" todayIso={todayIso} minDateIso={minDateIso} />
  );
}
