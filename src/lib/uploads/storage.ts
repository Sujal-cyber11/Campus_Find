import "server-only";
import { getCurrentUser } from "@/lib/auth/session";
import { isSensitiveCategory, type ReportCategory } from "@/lib/reports/constants";
import { parseReportId } from "@/lib/reports/validation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AllowedImageMime, SafeImageExtension } from "@/lib/uploads/validate";

export const PUBLIC_PHOTO_BUCKET = "report-photos-public";
export const PRIVATE_PHOTO_BUCKET = "report-photos-private";
const PRIVATE_PHOTO_SIGNED_URL_TTL_SECONDS = 60;

export type ReportPhotoBucket =
  | typeof PUBLIC_PHOTO_BUCKET
  | typeof PRIVATE_PHOTO_BUCKET;

/**
 * Select the public or private storage bucket based on whether the category is sensitive.
 */
export function getBucketForCategory(category: ReportCategory): ReportPhotoBucket {
  return isSensitiveCategory(category)
    ? PRIVATE_PHOTO_BUCKET
    : PUBLIC_PHOTO_BUCKET;
}

/**
 * Build an owner-prefixed storage path with a random server-generated UUID filename.
 * Client filenames are never included.
 */
export function buildReportPhotoPath(
  userId: string,
  reportId: string,
  ext: SafeImageExtension,
): string {
  return `${userId}/${reportId}/${crypto.randomUUID()}.${ext}`;
}

/**
 * Upload a validated photo buffer using the caller's cookie-based server client
 * so Supabase Storage RLS policies enforce owner-prefixed paths.
 */
export async function uploadReportPhoto(params: {
  bucket: ReportPhotoBucket;
  path: string;
  buffer: Uint8Array;
  contentType: AllowedImageMime;
}): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.storage
      .from(params.bucket)
      .upload(params.path, params.buffer, {
        contentType: params.contentType,
        upsert: false,
      });

    if (error || !data) {
      return { ok: false, error: "Could not upload photo. Please try again." };
    }

    return { ok: true, path: data.path };
  } catch {
    return { ok: false, error: "Could not upload photo. Please try again." };
  }
}

/**
 * Delete an uploaded photo object (e.g. for cleanup if report insertion fails).
 */
export async function deleteUploaded(
  path: string,
  bucket: ReportPhotoBucket,
): Promise<boolean> {
  if (!path) {
    return false;
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.storage.from(bucket).remove([path]);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Issue a short-lived signed URL (60 seconds) for a private report photo after verifying
 * in the database that the caller is the report owner or an admin.
 */
export async function createPrivatePhotoSignedUrl(
  reportId: string,
): Promise<string | null> {
  const validId = parseReportId(reportId);
  if (!validId) {
    return null;
  }

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return null;
  }

  try {
    const supabase = await createSupabaseServerClient();

    const { data: reportRow, error: reportError } = await supabase
      .from("reports")
      .select("id, user_id, has_private_photo")
      .eq("id", validId)
      .maybeSingle();

    if (reportError || !reportRow || !reportRow.has_private_photo) {
      return null;
    }

    const isOwnerOrAdmin =
      reportRow.user_id === currentUser.id || currentUser.role === "admin";
    if (!isOwnerOrAdmin) {
      return null;
    }

    const { data: privateRow, error: privateError } = await supabase
      .from("report_private_details")
      .select("private_photo_path")
      .eq("report_id", validId)
      .maybeSingle();

    if (privateError || !privateRow || !privateRow.private_photo_path) {
      return null;
    }

    const { data: signedData, error: signedError } = await supabase.storage
      .from(PRIVATE_PHOTO_BUCKET)
      .createSignedUrl(privateRow.private_photo_path, PRIVATE_PHOTO_SIGNED_URL_TTL_SECONDS);

    if (signedError || !signedData?.signedUrl) {
      return null;
    }

    return signedData.signedUrl;
  } catch {
    return null;
  }
}
