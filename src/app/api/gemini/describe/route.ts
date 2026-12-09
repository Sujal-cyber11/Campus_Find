import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/session";
import { describeItemPhoto } from "@/lib/gemini/describe";
import { acquireGeminiBudget } from "@/lib/gemini/guard";
import { CATEGORY_CODES, isSensitiveCategory } from "@/lib/reports/constants";
import { assertSameOrigin } from "@/lib/security/origin";
import { UploadValidationError, validateImageUpload } from "@/lib/uploads/validate";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const describeCategorySchema = z.enum(CATEGORY_CODES, {
  message: "Please choose a valid category before requesting AI suggestions.",
});

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

async function resolveActiveUser() {
  try {
    return await requireActiveUser();
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const originRejection = assertSameOrigin(request);
  if (originRejection) {
    return originRejection;
  }

  const user = await resolveActiveUser();
  if (!user) {
    return jsonResponse(
      { ok: false, message: "Please sign in with an active account to continue." },
      401,
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonResponse(
      { ok: false, message: "Invalid upload payload. Please try again." },
      400,
    );
  }

  const rawCategory = formData.get("category");
  const parsedCategory = describeCategorySchema.safeParse(
    typeof rawCategory === "string" ? rawCategory : "",
  );
  if (!parsedCategory.success) {
    return jsonResponse(
      {
        ok: false,
        message: "Please select a category before requesting an AI description.",
      },
      400,
    );
  }

  // Privacy guard: never send ID card or wallet photos to Gemini
  if (isSensitiveCategory(parsedCategory.data)) {
    return jsonResponse(
      {
        ok: false,
        message:
          "AI photo analysis is disabled for ID cards and wallets to protect privacy.",
      },
      400,
    );
  }

  const rawPhoto = formData.get("photo");
  if (!(rawPhoto instanceof File) || rawPhoto.size <= 0) {
    return jsonResponse(
      { ok: false, message: "Please select a JPEG, PNG, or WebP photo first." },
      400,
    );
  }

  let validatedUpload;
  try {
    validatedUpload = await validateImageUpload(rawPhoto);
  } catch (err) {
    const message =
      err instanceof UploadValidationError
        ? err.message
        : "Please choose a valid JPEG, PNG, or WebP image (max 4 MB).";
    return jsonResponse({ ok: false, message }, 400);
  }

  const budget = await acquireGeminiBudget(user.id);
  if (!budget.ok) {
    const status = budget.reason === "error" ? 503 : 429;
    return jsonResponse({ ok: false, message: budget.message }, status);
  }

  const result = await describeItemPhoto(
    validatedUpload.buffer,
    validatedUpload.mime,
  );
  if (!result.ok) {
    return jsonResponse({ ok: false, message: result.message }, 503);
  }

  if (result.data.sensitive) {
    return jsonResponse(
      {
        ok: false,
        message:
          "This photo appears to show an ID card or wallet, so AI suggestions were withheld for privacy.",
      },
      400,
    );
  }

  return jsonResponse({ ok: true, data: result.data }, 200);
}
