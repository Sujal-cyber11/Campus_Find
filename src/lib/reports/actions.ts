"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireActiveUser } from "@/lib/auth/session";
import {
  MATCHING_TOTAL_BUDGET_MS,
  runMatchingForReport,
} from "@/lib/matching/engine";
import { consumeRateLimit, extractClientIp } from "@/lib/rate-limit/limiter";
import { isSensitiveCategory } from "@/lib/reports/constants";
import { createReportSchema } from "@/lib/reports/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildReportPhotoPath,
  deleteUploaded,
  getBucketForCategory,
  uploadReportPhoto,
  type ReportPhotoBucket,
} from "@/lib/uploads/storage";
import {
  UploadValidationError,
  validateImageUpload,
  type ValidatedUpload,
} from "@/lib/uploads/validate";

export type ReportFormField =
  | "type"
  | "category"
  | "title"
  | "description"
  | "location_code"
  | "location_detail"
  | "incident_date"
  | "private_notes"
  | "handover_note"
  | "handover_method"
  | "photo";

export interface CreateReportFormState {
  error?: string;
  fieldErrors?: Partial<Record<ReportFormField, string[]>>;
}

const REPORT_CREATE_LIMIT = 5;
const REPORT_CREATE_WINDOW_SECONDS = 3600;

function readStringField(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function readOptionalField(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Validate, upload an optional/required photo, and persist a lost or found report
 * along with any owner-only private details.
 */
export async function createReportAction(
  _prevState: CreateReportFormState,
  formData: FormData,
): Promise<CreateReportFormState> {
  const currentUser = await requireActiveUser();

  const headerStore = await headers();
  const clientIp = extractClientIp(headerStore);

  try {
    const [userLimit, ipLimit] = await Promise.all([
      consumeRateLimit(
        `report:create:user:${currentUser.id}`,
        REPORT_CREATE_LIMIT,
        REPORT_CREATE_WINDOW_SECONDS,
      ),
      consumeRateLimit(
        `report:create:ip:${clientIp}`,
        REPORT_CREATE_LIMIT,
        REPORT_CREATE_WINDOW_SECONDS,
      ),
    ]);

    if (!userLimit.allowed || !ipLimit.allowed) {
      return {
        error:
          "You have reached the hourly report submission limit. Please wait and try again later.",
      };
    }
  } catch {
    return {
      error: "Report submission is temporarily unavailable. Please try again shortly.",
    };
  }

  const rawPhoto = formData.get("photo");
  const photoSelected =
    rawPhoto instanceof File && (rawPhoto.size > 0 || rawPhoto.name.trim().length > 0);

  const parsed = createReportSchema.safeParse({
    type: readStringField(formData, "type"),
    category: readStringField(formData, "category"),
    title: readStringField(formData, "title"),
    description: readStringField(formData, "description"),
    location_code: readStringField(formData, "location_code"),
    location_detail: readOptionalField(formData, "location_detail"),
    incident_date: readStringField(formData, "incident_date"),
    private_notes: readOptionalField(formData, "private_notes"),
    handover_note: readOptionalField(formData, "handover_note"),
    handover_method: readOptionalField(formData, "handover_method"),
    has_photo: photoSelected,
  });

  const fieldErrors: Partial<Record<ReportFormField, string[]>> = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (typeof key === "string") {
        const fieldKey = key as ReportFormField;
        const existing = fieldErrors[fieldKey] ?? [];
        existing.push(issue.message);
        fieldErrors[fieldKey] = existing;
      }
    }
  }

  let validatedUpload: ValidatedUpload | null = null;
  if (photoSelected && rawPhoto instanceof File) {
    try {
      validatedUpload = await validateImageUpload(rawPhoto);
    } catch (err) {
      const message =
        err instanceof UploadValidationError
          ? err.message
          : "Please upload a valid JPEG, PNG, or WebP image (max 4 MB).";
      fieldErrors.photo = [...(fieldErrors.photo ?? []), message];
    }
  }

  if (!parsed.success || Object.keys(fieldErrors).length > 0) {
    return {
      error: "Please fix the highlighted fields before submitting.",
      fieldErrors,
    };
  }

  const data = parsed.data;
  const isSensitive = isSensitiveCategory(data.category);
  const reportId = crypto.randomUUID();

  let uploadedPath: string | null = null;
  let targetBucket: ReportPhotoBucket | null = null;

  if (validatedUpload) {
    targetBucket = getBucketForCategory(data.category);
    const objectPath = buildReportPhotoPath(
      currentUser.id,
      reportId,
      validatedUpload.ext,
    );

    const uploadResult = await uploadReportPhoto({
      bucket: targetBucket,
      path: objectPath,
      buffer: validatedUpload.buffer,
      contentType: validatedUpload.mime,
    });

    if (!uploadResult.ok) {
      return {
        error: uploadResult.error,
        fieldErrors: { photo: [uploadResult.error] },
      };
    }

    uploadedPath = uploadResult.path;
  }

  let supabase;
  try {
    supabase = await createSupabaseServerClient();
  } catch {
    if (uploadedPath && targetBucket) {
      await deleteUploaded(uploadedPath, targetBucket);
    }
    return {
      error: "Report submission is temporarily unavailable. Please try again shortly.",
    };
  }

  const { error: insertReportError } = await supabase.from("reports").insert({
    id: reportId,
    user_id: currentUser.id,
    type: data.type,
    category: data.category,
    title: data.title,
    description: data.description,
    location_code: data.location_code,
    location_detail:
      data.location_code === "other" ? (data.location_detail ?? null) : null,
    incident_date: data.incident_date,
    handover_method: data.type === "found" ? (data.handover_method ?? null) : null,
    public_photo_path: !isSensitive && uploadedPath ? uploadedPath : null,
    has_private_photo: Boolean(isSensitive && uploadedPath),
  });

  if (insertReportError) {
    if (uploadedPath && targetBucket) {
      await deleteUploaded(uploadedPath, targetBucket);
    }
    console.error(
      "[report:create:insert_report]",
      JSON.stringify({ code: insertReportError.code ?? null }),
    );
    return {
      error: "Could not submit your report right now. Please try again.",
    };
  }

  const privatePhotoPath = isSensitive && uploadedPath ? uploadedPath : null;
  const privateNotes = data.private_notes ?? null;
  const handoverNote =
    data.type === "found" ? (data.handover_note ?? null) : null;

  if (privatePhotoPath || privateNotes || handoverNote) {
    const { error: insertPrivateError } = await supabase
      .from("report_private_details")
      .insert({
        report_id: reportId,
        private_photo_path: privatePhotoPath,
        private_notes: privateNotes,
        handover_note: handoverNote,
      });

    if (insertPrivateError) {
      if (uploadedPath && targetBucket) {
        await deleteUploaded(uploadedPath, targetBucket);
      }
      await supabase
        .from("reports")
        .delete()
        .eq("id", reportId)
        .eq("user_id", currentUser.id);
      console.error(
        "[report:create:insert_private]",
        JSON.stringify({ code: insertPrivateError.code ?? null }),
      );
      return {
        error: "Could not save private report details. Please try again.",
      };
    }
  }

  // Run matching within overall budget; never fail or block report creation beyond budget.
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      runMatchingForReport(reportId),
      new Promise<void>((resolve) => {
        timeoutId = setTimeout(resolve, MATCHING_TOTAL_BUDGET_MS);
      }),
    ]);
  } catch {
    // Non-blocking: report creation succeeds even if matching errors.
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }

  redirect(`/reports/${reportId}?created=1`);
}
