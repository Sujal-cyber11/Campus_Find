"use client";

import { ReportFormShell } from "@/components/reports/report-form-shared";

interface FoundReportFormProps {
  todayIso: string;
  minDateIso: string;
}

export function FoundReportForm({ todayIso, minDateIso }: FoundReportFormProps) {
  return (
    <ReportFormShell type="found" todayIso={todayIso} minDateIso={minDateIso} />
  );
}
