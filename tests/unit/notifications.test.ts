import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

import { buildClaimNotification } from "@/lib/notifications/builders";
import {
  createNotification,
  insertServerNotifications,
} from "@/lib/notifications/service";

const REPORT_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";

describe("notification builders and service", () => {
  it("normalizes whitespace and clamps long public report titles safely", () => {
    const payload = buildClaimNotification({
      userId: USER_ID,
      event: "claim_accepted",
      reportId: REPORT_ID,
      publicReportTitle: `  Long   title   ${"X".repeat(250)}`,
    });

    expect(payload.user_id).toBe(USER_ID);
    expect(payload.kind).toBe("claim_accepted");
    expect(payload.title.length).toBeLessThanOrEqual(120);
    expect(payload.body.length).toBeLessThanOrEqual(300);
    expect(payload.link_path).toBe(`/reports/${REPORT_ID}`);
  });

  it("skips database inserts when notification batch is empty", async () => {
    const insertMock = vi.fn();
    const fakeAdmin = {
      from: vi.fn(() => ({ insert: insertMock })),
    } as unknown as Parameters<typeof insertServerNotifications>[1];

    await insertServerNotifications([], fakeAdmin);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("clamps notification fields before inserting via admin client", async () => {
    const insertMock = vi.fn().mockResolvedValue({ error: null });
    const fromMock = vi.fn(() => ({ insert: insertMock }));
    const fakeAdmin = {
      from: fromMock,
    } as unknown as Parameters<typeof createNotification>[1];

    await createNotification(
      {
        userId: USER_ID,
        kind: "match_found",
        title: "T".repeat(150),
        body: "B".repeat(350),
        linkPath: `/reports/${"a".repeat(250)}`,
      },
      fakeAdmin,
    );

    expect(fromMock).toHaveBeenCalledWith("notifications");
    expect(insertMock).toHaveBeenCalledTimes(1);
    const insertedRows = insertMock.mock.calls[0]?.[0] as Array<{
      title: string;
      body: string;
      link_path: string;
    }>;
    expect(insertedRows[0]?.title.length).toBe(120);
    expect(insertedRows[0]?.body.length).toBe(300);
    expect(insertedRows[0]?.link_path.length).toBe(200);
  });
});
