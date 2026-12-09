import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/lib/auth/session";
import { acquireGeminiBudget } from "@/lib/gemini/guard";
import { improveDescription } from "@/lib/gemini/improve";
import { CATEGORY_CODES } from "@/lib/reports/constants";
import { assertSameOrigin } from "@/lib/security/origin";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const improveRequestSchema = z
  .object({
    category: z.enum(CATEGORY_CODES, {
      message: "Please select a valid category.",
    }),
    title: z
      .string()
      .trim()
      .min(3, "Enter a title of at least 3 characters first.")
      .max(100, "Title must be 100 characters or fewer."),
    description: z
      .string()
      .trim()
      .min(10, "Enter a description of at least 10 characters first.")
      .max(1000, "Description must be 1000 characters or fewer."),
  })
  .strip();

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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { ok: false, message: "Invalid JSON request body." },
      400,
    );
  }

  const parsed = improveRequestSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return jsonResponse(
      {
        ok: false,
        message:
          firstIssue ?? "Please fill in category, title, and description first.",
      },
      400,
    );
  }

  const budget = await acquireGeminiBudget(user.id);
  if (!budget.ok) {
    const status = budget.reason === "error" ? 503 : 429;
    return jsonResponse({ ok: false, message: budget.message }, status);
  }

  const result = await improveDescription(parsed.data);
  if (!result.ok) {
    return jsonResponse({ ok: false, message: result.message }, 503);
  }

  return jsonResponse({ ok: true, data: result.data }, 200);
}
