import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { connectionMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  connectionMock: vi.fn(async () => undefined),
  createSupabaseServerClientMock: vi.fn(),
}));

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    connection: connectionMock,
  };
});

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

import * as healthRoute from "@/app/api/health/route";

function mockHealthQuery(resultFn: () => Promise<{ data?: unknown; error: unknown }>) {
  const abortSignalMock = vi.fn(() => resultFn());
  const limitMock = vi.fn(() => ({ abortSignal: abortSignalMock }));
  const selectMock = vi.fn(() => ({ limit: limitMock }));
  const fromMock = vi.fn(() => ({ select: selectMock }));

  createSupabaseServerClientMock.mockResolvedValueOnce({
    from: fromMock,
  });

  return { fromMock, selectMock, limitMock, abortSignalMock };
}

describe("GET /api/health", () => {
  beforeEach(() => {
    connectionMock.mockClear();
    createSupabaseServerClientMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("returns 200 {status:'ok'} with Cache-Control: no-store when public_reports_v responds", async () => {
    const mocks = mockHealthQuery(async () => ({ data: [{ id: "1" }], error: null }));

    const res = await healthRoute.GET();
    const body = await res.json();

    expect(connectionMock).toHaveBeenCalledTimes(1);
    expect(mocks.fromMock).toHaveBeenCalledWith("public_reports_v");
    expect(mocks.selectMock).toHaveBeenCalledWith("id");
    expect(mocks.limitMock).toHaveBeenCalledWith(1);
    expect(mocks.abortSignalMock).toHaveBeenCalledWith(expect.any(AbortSignal));

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({ status: "ok" });
  });

  it("returns 503 {status:'unavailable'} without error details when Supabase returns an error", async () => {
    mockHealthQuery(async () => ({
      data: null,
      error: { message: "secret pg internal error detail" },
    }));

    const res = await healthRoute.GET();
    const raw = await res.text();

    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(JSON.parse(raw)).toEqual({ status: "unavailable" });
    expect(raw).not.toContain("secret pg internal error detail");
  });

  it("returns 503 {status:'unavailable'} without error details when client throws or times out", async () => {
    createSupabaseServerClientMock.mockRejectedValueOnce(
      new Error("SENSITIVE_CONNECTION_FAILURE"),
    );

    const errRes = await healthRoute.GET();
    const errRaw = await errRes.text();
    expect(errRes.status).toBe(503);
    expect(errRes.headers.get("Cache-Control")).toBe("no-store");
    expect(JSON.parse(errRaw)).toEqual({ status: "unavailable" });
    expect(errRaw).not.toContain("SENSITIVE_CONNECTION_FAILURE");

    const timeoutErr = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    mockHealthQuery(async () => {
      throw timeoutErr;
    });

    const timeoutRes = await healthRoute.GET();
    const timeoutRaw = await timeoutRes.text();
    expect(timeoutRes.status).toBe(503);
    expect(timeoutRes.headers.get("Cache-Control")).toBe("no-store");
    expect(JSON.parse(timeoutRaw)).toEqual({ status: "unavailable" });
    expect(timeoutRaw).not.toContain("TimeoutError");
    expect(timeoutRaw).not.toContain("aborted");
  });

  it("exports only GET so Next.js returns 405 for unsupported HTTP methods", () => {
    expect(typeof healthRoute.GET).toBe("function");
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      expect(method in healthRoute).toBe(false);
    }
  });

  it("never imports the admin/secret Supabase client", () => {
    const sourcePath = path.resolve(
      process.cwd(),
      "src/app/api/health/route.ts",
    );
    const source = readFileSync(sourcePath, "utf8");

    expect(source).not.toContain("@/lib/supabase/admin");
    expect(source).not.toContain("createSupabaseAdminClient");
    expect(source).not.toContain("SUPABASE_SECRET_KEY");
  });
});
