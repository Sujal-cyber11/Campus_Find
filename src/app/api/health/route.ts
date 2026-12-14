import { connection, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const HEALTH_TIMEOUT_MS = 5000;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

// Public read-only health check and Supabase free-tier keep-alive endpoint.
export async function GET(): Promise<NextResponse> {
  await connection();

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase
      .from("public_reports_v")
      .select("id")
      .limit(1)
      .abortSignal(AbortSignal.timeout(HEALTH_TIMEOUT_MS));

    if (error) {
      console.error("[health] database query failed");
      return NextResponse.json(
        { status: "unavailable" },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      { status: "ok" },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    console.error("[health] database check unavailable or timed out");
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
