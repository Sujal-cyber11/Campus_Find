import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  requireActiveUserMock,
  consumeRateLimitMock,
  createSupabaseServerClientMock,
  createNotificationMock,
  insertServerNotificationsMock,
} = vi.hoisted(() => ({
  requireActiveUserMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  createNotificationMock: vi.fn(),
  insertServerNotificationsMock: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requireActiveUser: requireActiveUserMock,
}));

vi.mock("@/lib/rate-limit/limiter", () => ({
  consumeRateLimit: consumeRateLimitMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
}));

vi.mock("@/lib/notifications/service", () => ({
  createNotification: createNotificationMock,
  insertServerNotifications: insertServerNotificationsMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import {
  flagReportAction,
  resolveReportAction,
  reviewClaimAction,
  submitClaimAction,
  withdrawClaimAction,
} from "@/lib/claims/actions";
import {
  claimSchema,
  flagSchema,
  reviewSchema,
} from "@/lib/claims/validation";
import {
  canUserFlagReport,
  determineClaimPanelState,
} from "@/lib/claims/visibility";
import { buildClaimNotification } from "@/lib/notifications/builders";

const VALID_UUID_A = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_B = "22222222-2222-4222-8222-222222222222";

describe("claims, review, and flag Zod schemas", () => {
  it("enforces evidence_text length boundaries (14/15/1000/1001)", () => {
    expect(
      claimSchema.safeParse({
        report_id: VALID_UUID_A,
        evidence_text: "a".repeat(14),
      }).success,
    ).toBe(false);

    expect(
      claimSchema.safeParse({
        report_id: VALID_UUID_A,
        evidence_text: "a".repeat(15),
      }).success,
    ).toBe(true);

    expect(
      claimSchema.safeParse({
        report_id: VALID_UUID_A,
        evidence_text: "b".repeat(1000),
      }).success,
    ).toBe(true);

    expect(
      claimSchema.safeParse({
        report_id: VALID_UUID_A,
        evidence_text: "b".repeat(1001),
      }).success,
    ).toBe(false);
  });

  it("validates reviewSchema decisions and reviewer_note length (300/301)", () => {
    expect(
      reviewSchema.safeParse({
        claim_id: VALID_UUID_A,
        decision: "accepted",
        reviewer_note: "n".repeat(300),
      }).success,
    ).toBe(true);

    expect(
      reviewSchema.safeParse({
        claim_id: VALID_UUID_A,
        decision: "rejected",
        reviewer_note: "n".repeat(301),
      }).success,
    ).toBe(false);

    expect(
      reviewSchema.safeParse({
        claim_id: VALID_UUID_A,
        decision: "pending",
      }).success,
    ).toBe(false);
  });

  it("validates flagSchema reasons and details length (500/501)", () => {
    for (const reason of [
      "spam",
      "inappropriate",
      "personal_info",
      "fake",
      "other",
    ] as const) {
      expect(
        flagSchema.safeParse({
          report_id: VALID_UUID_A,
          reason,
          details: "d".repeat(500),
        }).success,
      ).toBe(true);
    }

    expect(
      flagSchema.safeParse({
        report_id: VALID_UUID_A,
        reason: "unknown_reason",
      }).success,
    ).toBe(false);

    expect(
      flagSchema.safeParse({
        report_id: VALID_UUID_A,
        reason: "spam",
        details: "d".repeat(501),
      }).success,
    ).toBe(false);
  });
});

describe("buildClaimNotification privacy", () => {
  it("never includes evidence text, reviewer notes, handover notes, emails, or names", () => {
    const privateClaimFixture = {
      userId: VALID_UUID_B,
      reportId: VALID_UUID_A,
      publicReportTitle: "Black Casio Calculator",
      evidence_text: "DISTINCTIVE_EVIDENCE_SCRATCH_XY99",
      reviewer_note: "PRIVATE_REVIEWER_NOTE_77",
      handover_note_snapshot: "SECRET_HANDOVER_LOCKER_42",
      claimant_email: "secret.student@example.com",
      claimant_name: "Private Claimant Name",
    };

    for (const event of [
      "claim_received",
      "claim_accepted",
      "claim_rejected",
      "handover_confirmed",
    ] as const) {
      const payload = buildClaimNotification({
        ...privateClaimFixture,
        event,
      });

      const serialized = JSON.stringify(payload);
      expect(serialized).toContain("Black Casio Calculator");
      expect(serialized).not.toContain(privateClaimFixture.evidence_text);
      expect(serialized).not.toContain(privateClaimFixture.reviewer_note);
      expect(serialized).not.toContain(privateClaimFixture.handover_note_snapshot);
      expect(serialized).not.toContain(privateClaimFixture.claimant_email);
      expect(serialized).not.toContain(privateClaimFixture.claimant_name);
    }
  });
});

describe("claim-form and flag visibility logic", () => {
  it("hides claim form for owners, existing claimants, lost items, and resolved reports", () => {
    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "active",
        isSignedIn: true,
        isOwner: true,
        hasExistingClaim: false,
      }),
    ).toBe("none");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "active",
        isSignedIn: false,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("login_prompt");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "claim_pending",
        isSignedIn: true,
        isOwner: false,
        hasExistingClaim: true,
      }),
    ).toBe("none");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "resolved",
        isSignedIn: true,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("none");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "resolved",
        isSignedIn: false,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("none");

    expect(
      determineClaimPanelState({
        reportType: "lost",
        reportStatus: "active",
        isSignedIn: true,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("none");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "matched",
        isSignedIn: true,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("claim_form");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "expired",
        isSignedIn: true,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("none");

    expect(
      determineClaimPanelState({
        reportType: "found",
        reportStatus: "rejected",
        isSignedIn: true,
        isOwner: false,
        hasExistingClaim: false,
      }),
    ).toBe("none");
  });

  it("shows flag form only to signed-in non-owners", () => {
    expect(canUserFlagReport({ isSignedIn: false, isOwner: false })).toBe(false);
    expect(canUserFlagReport({ isSignedIn: true, isOwner: true })).toBe(false);
    expect(canUserFlagReport({ isSignedIn: true, isOwner: false })).toBe(true);
  });
});

describe("claim and flag actions fail closed when rate limiter errors", () => {
  beforeEach(() => {
    requireActiveUserMock.mockReset();
    consumeRateLimitMock.mockReset();
    createSupabaseServerClientMock.mockReset();

    requireActiveUserMock.mockResolvedValue({
      id: VALID_UUID_A,
      email: "user@example.com",
      displayName: "User",
      role: "user",
      accountStatus: "active",
    });
    consumeRateLimitMock.mockRejectedValue(new Error("DB rate limiter down"));
  });

  it("fails closed across submit, review, withdraw, resolve, and flag without calling DB", async () => {
    const submitFd = new FormData();
    submitFd.set("report_id", VALID_UUID_B);
    submitFd.set("evidence_text", "Distinctive sticker on the back cover");
    const submitRes = await submitClaimAction({}, submitFd);
    expect(submitRes.ok).toBe(false);
    expect(submitRes.error).toBeTruthy();

    const reviewFd = new FormData();
    reviewFd.set("claim_id", VALID_UUID_B);
    reviewFd.set("decision", "accepted");
    const reviewRes = await reviewClaimAction({}, reviewFd);
    expect(reviewRes.ok).toBe(false);
    expect(reviewRes.error).toBeTruthy();

    const withdrawFd = new FormData();
    withdrawFd.set("claim_id", VALID_UUID_B);
    const withdrawRes = await withdrawClaimAction({}, withdrawFd);
    expect(withdrawRes.ok).toBe(false);
    expect(withdrawRes.error).toBeTruthy();

    const resolveFd = new FormData();
    resolveFd.set("report_id", VALID_UUID_B);
    const resolveRes = await resolveReportAction({}, resolveFd);
    expect(resolveRes.ok).toBe(false);
    expect(resolveRes.error).toBeTruthy();

    const flagFd = new FormData();
    flagFd.set("report_id", VALID_UUID_B);
    flagFd.set("reason", "spam");
    const flagRes = await flagReportAction({}, flagFd);
    expect(flagRes.ok).toBe(false);
    expect(flagRes.error).toBeTruthy();

    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("claim and flag actions reject unauthenticated, rate-limited, invalid, and RPC error paths", () => {
  beforeEach(() => {
    requireActiveUserMock.mockReset();
    consumeRateLimitMock.mockReset();
    createSupabaseServerClientMock.mockReset();
  });

  it("rejects unauthenticated users across all five claim and flag actions", async () => {
    requireActiveUserMock.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));

    const emptyFd = new FormData();
    await expect(submitClaimAction({}, emptyFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(reviewClaimAction({}, emptyFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(withdrawClaimAction({}, emptyFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(resolveReportAction({}, emptyFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(flagReportAction({}, emptyFd)).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(consumeRateLimitMock).not.toHaveBeenCalled();
  });

  it("rejects invalid Zod inputs without calling rate limiter or Supabase", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: VALID_UUID_A,
      email: "user@example.com",
      displayName: "User",
      role: "user",
      accountStatus: "active",
    });

    const badSubmit = new FormData();
    badSubmit.set("report_id", "not-a-uuid");
    badSubmit.set("evidence_text", "short");
    const res1 = await submitClaimAction({}, badSubmit);
    expect(res1.ok).toBe(false);
    expect(res1.fieldErrors?.evidence_text).toBeTruthy();

    const badReview = new FormData();
    badReview.set("claim_id", VALID_UUID_B);
    badReview.set("decision", "maybe");
    expect((await reviewClaimAction({}, badReview)).ok).toBe(false);

    const badWithdraw = new FormData();
    badWithdraw.set("claim_id", "bad-uuid");
    expect((await withdrawClaimAction({}, badWithdraw)).ok).toBe(false);

    const badResolve = new FormData();
    badResolve.set("report_id", "bad-uuid");
    expect((await resolveReportAction({}, badResolve)).ok).toBe(false);

    const badFlag = new FormData();
    badFlag.set("report_id", VALID_UUID_B);
    badFlag.set("reason", "not_valid");
    expect((await flagReportAction({}, badFlag)).ok).toBe(false);

    expect(consumeRateLimitMock).not.toHaveBeenCalled();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("returns friendly limit messages when consumeRateLimit returns allowed=false", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: VALID_UUID_A,
      email: "user@example.com",
      displayName: "User",
      role: "user",
      accountStatus: "active",
    });
    consumeRateLimitMock.mockResolvedValue({ allowed: false, remaining: 0, resetAt: "" });

    const submitFd = new FormData();
    submitFd.set("report_id", VALID_UUID_B);
    submitFd.set("evidence_text", "Specific serial sticker under battery cover");
    expect((await submitClaimAction({}, submitFd)).error).toContain("hourly limit");

    const reviewFd = new FormData();
    reviewFd.set("claim_id", VALID_UUID_B);
    reviewFd.set("decision", "rejected");
    expect((await reviewClaimAction({}, reviewFd)).error).toContain("hourly review limit");

    const withdrawFd = new FormData();
    withdrawFd.set("claim_id", VALID_UUID_B);
    expect((await withdrawClaimAction({}, withdrawFd)).error).toContain("Too many claim updates");

    const resolveFd = new FormData();
    resolveFd.set("report_id", VALID_UUID_B);
    expect((await resolveReportAction({}, resolveFd)).error).toContain("Too many review actions");

    const flagFd = new FormData();
    flagFd.set("report_id", VALID_UUID_B);
    flagFd.set("reason", "spam");
    expect((await flagReportAction({}, flagFd)).error).toContain("hourly limit");

    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("handles duplicate inserts, self-actions, missing accepted claims, and RPC errors cleanly", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: VALID_UUID_A,
      email: "user@example.com",
      displayName: "User",
      role: "user",
      accountStatus: "active",
    });
    consumeRateLimitMock.mockResolvedValue({ allowed: true, remaining: 5, resetAt: "" });

    // 1. submitClaimAction duplicate 23505
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "reports") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: VALID_UUID_B,
                    user_id: "99999999-9999-4999-8999-999999999999",
                    type: "found",
                    status: "active",
                    title: "Found keys",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          insert: async () => ({ error: { code: "23505", message: "duplicate key" } }),
        };
      },
    });
    const dupFd = new FormData();
    dupFd.set("report_id", VALID_UUID_B);
    dupFd.set("evidence_text", "Distinctive sticker on the key ring tag");
    const dupRes = await submitClaimAction({}, dupFd);
    expect(dupRes.ok).toBe(false);
    expect(dupRes.error).toContain("already submitted");

    // 2. reviewClaimAction RPC failure
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "claims") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: VALID_UUID_B,
                    report_id: VALID_UUID_B,
                    claimant_id: "99999999-9999-4999-8999-999999999999",
                    status: "pending",
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: VALID_UUID_B, user_id: VALID_UUID_A, title: "Found keys" },
                error: null,
              }),
            }),
          }),
        };
      },
      rpc: async () => ({ data: null, error: { code: "P0001", message: "not pending" } }),
    });
    const revFd = new FormData();
    revFd.set("claim_id", VALID_UUID_B);
    revFd.set("decision", "accepted");
    expect((await reviewClaimAction({}, revFd)).ok).toBe(false);

    // 3. withdrawClaimAction RPC failure
    createSupabaseServerClientMock.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: VALID_UUID_B, report_id: VALID_UUID_B } }),
            }),
          }),
        }),
      }),
      rpc: async () => ({ error: { code: "P0001", message: "cannot withdraw" } }),
    });
    const wdFd = new FormData();
    wdFd.set("claim_id", VALID_UUID_B);
    expect((await withdrawClaimAction({}, wdFd)).ok).toBe(false);

    // 4. resolveReportAction rejects when no accepted claim exists
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "reports") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: VALID_UUID_B, user_id: VALID_UUID_A, title: "Keys", status: "active" },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: null }),
              }),
            }),
          }),
        };
      },
      rpc: vi.fn(),
    });
    const resFd = new FormData();
    resFd.set("report_id", VALID_UUID_B);
    const resolveNoAccept = await resolveReportAction({}, resFd);
    expect(resolveNoAccept.ok).toBe(false);
    expect(resolveNoAccept.error).toContain("Accept a verified ownership claim");

    // 5. flagReportAction blocks flagging own report
    createSupabaseServerClientMock.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: VALID_UUID_B, user_id: VALID_UUID_A },
              error: null,
            }),
          }),
        }),
      }),
    });
    const flagFd = new FormData();
    flagFd.set("report_id", VALID_UUID_B);
    flagFd.set("reason", "spam");
    const selfFlag = await flagReportAction({}, flagFd);
    expect(selfFlag.ok).toBe(false);
    expect(selfFlag.error).toContain("own report");
  });
});

describe("claims and flag actions success paths", () => {
  const FINDER_ID = VALID_UUID_A;
  const CLAIMANT_ID = "99999999-9999-4999-8999-999999999999";
  const OTHER_CLAIMANT_ID = "88888888-8888-4888-8888-888888888888";
  const REPORT_ID = VALID_UUID_B;
  const CLAIM_ID = "77777777-7777-4777-8777-777777777777";
  const AUTO_REJECTED_CLAIM_ID = "66666666-6666-4666-8666-666666666666";

  beforeEach(() => {
    requireActiveUserMock.mockReset();
    consumeRateLimitMock.mockReset();
    createSupabaseServerClientMock.mockReset();
    createNotificationMock.mockReset();
    insertServerNotificationsMock.mockReset();
    consumeRateLimitMock.mockResolvedValue({
      allowed: true,
      remaining: 10,
      resetAt: "",
    });
  });

  it("submits a valid claim and notifies the finder without exposing evidence", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: CLAIMANT_ID,
      email: "claimant@example.com",
      displayName: "Claimant",
      role: "user",
      accountStatus: "active",
    });

    const insertClaimMock = vi.fn().mockResolvedValue({ error: null });
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) =>
        table === "reports"
          ? {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: REPORT_ID,
                      user_id: FINDER_ID,
                      type: "found",
                      status: "active",
                      title: "Silver laptop charger",
                    },
                    error: null,
                  }),
                }),
              }),
            }
          : { insert: insertClaimMock },
    });

    const fd = new FormData();
    fd.set("report_id", REPORT_ID);
    fd.set("evidence_text", "Serial sticker ends with 492 and frayed tip.");
    const res = await submitClaimAction({}, fd);

    expect(res.ok).toBe(true);
    expect(insertClaimMock).toHaveBeenCalledWith({
      report_id: REPORT_ID,
      claimant_id: CLAIMANT_ID,
      evidence_text: "Serial sticker ends with 492 and frayed tip.",
    });
    expect(createNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: FINDER_ID,
        kind: "claim_received",
        linkPath: `/reports/${REPORT_ID}`,
      }),
    );
  });

  it("handles reviewClaimAction accept (with auto-rejected notifications) and reject cleanly", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: FINDER_ID,
      email: "finder@example.com",
      displayName: "Finder",
      role: "user",
      accountStatus: "active",
    });

    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ rejected_claim_ids: [AUTO_REJECTED_CLAIM_ID] }],
      error: null,
    });

    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        if (table === "claims") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: CLAIM_ID,
                    report_id: REPORT_ID,
                    claimant_id: CLAIMANT_ID,
                    status: "pending",
                  },
                  error: null,
                }),
              }),
              in: async () => ({
                data: [
                  {
                    id: AUTO_REJECTED_CLAIM_ID,
                    claimant_id: OTHER_CLAIMANT_ID,
                  },
                ],
                error: null,
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: REPORT_ID,
                  user_id: FINDER_ID,
                  title: "Silver laptop charger",
                },
                error: null,
              }),
            }),
          }),
        };
      },
      rpc: rpcMock,
    });

    const acceptFd = new FormData();
    acceptFd.set("claim_id", CLAIM_ID);
    acceptFd.set("decision", "accepted");
    acceptFd.set("reviewer_note", "See you near Block 2.");

    const acceptRes = await reviewClaimAction({}, acceptFd);
    expect(acceptRes.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("review_claim_by_owner", {
      p_claim_id: CLAIM_ID,
      p_decision: "accepted",
      p_reviewer_note: "See you near Block 2.",
    });
    expect(insertServerNotificationsMock).toHaveBeenCalledTimes(1);
    const sentAcceptBatch = insertServerNotificationsMock.mock.calls[0]?.[0] as Array<{
      user_id: string;
      kind: string;
    }>;
    expect(sentAcceptBatch).toHaveLength(2);
    expect(sentAcceptBatch[0]).toMatchObject({
      user_id: CLAIMANT_ID,
      kind: "claim_accepted",
    });
    expect(sentAcceptBatch[1]).toMatchObject({
      user_id: OTHER_CLAIMANT_ID,
      kind: "claim_rejected",
    });

    insertServerNotificationsMock.mockClear();
    rpcMock.mockResolvedValueOnce({ data: [{ rejected_claim_ids: [] }], error: null });

    const rejectFd = new FormData();
    rejectFd.set("claim_id", CLAIM_ID);
    rejectFd.set("decision", "rejected");

    const rejectRes = await reviewClaimAction({}, rejectFd);
    expect(rejectRes.ok).toBe(true);
    expect(rpcMock).toHaveBeenLastCalledWith("review_claim_by_owner", {
      p_claim_id: CLAIM_ID,
      p_decision: "rejected",
      p_reviewer_note: null,
    });
    const sentRejectBatch = insertServerNotificationsMock.mock.calls[0]?.[0] as Array<{
      user_id: string;
      kind: string;
    }>;
    expect(sentRejectBatch).toHaveLength(1);
    expect(sentRejectBatch[0]).toMatchObject({
      user_id: CLAIMANT_ID,
      kind: "claim_rejected",
    });
  });

  it("withdraws pending claim via RPC and resolves accepted report with handover confirmation", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: CLAIMANT_ID,
      email: "claimant@example.com",
      displayName: "Claimant",
      role: "user",
      accountStatus: "active",
    });

    const withdrawRpc = vi.fn().mockResolvedValue({ error: null });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { id: CLAIM_ID, report_id: REPORT_ID, claimant_id: CLAIMANT_ID },
                error: null,
              }),
            }),
          }),
        }),
      }),
      rpc: withdrawRpc,
    });

    const withdrawFd = new FormData();
    withdrawFd.set("claim_id", CLAIM_ID);
    const withdrawRes = await withdrawClaimAction({}, withdrawFd);
    expect(withdrawRes.ok).toBe(true);
    expect(withdrawRpc).toHaveBeenCalledWith("withdraw_claim_by_claimant", {
      p_claim_id: CLAIM_ID,
    });

    requireActiveUserMock.mockResolvedValue({
      id: FINDER_ID,
      email: "finder@example.com",
      displayName: "Finder",
      role: "user",
      accountStatus: "active",
    });
    const resolveRpc = vi.fn().mockResolvedValue({ error: null });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      from: (table: string) =>
        table === "reports"
          ? {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: REPORT_ID,
                      user_id: FINDER_ID,
                      title: "Silver laptop charger",
                      status: "claim_pending",
                    },
                    error: null,
                  }),
                }),
              }),
            }
          : {
              select: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: { id: CLAIM_ID, claimant_id: CLAIMANT_ID },
                      error: null,
                    }),
                  }),
                }),
              }),
            },
      rpc: resolveRpc,
    });

    const resolveFd = new FormData();
    resolveFd.set("report_id", REPORT_ID);
    const resolveRes = await resolveReportAction({}, resolveFd);
    expect(resolveRes.ok).toBe(true);
    expect(resolveRpc).toHaveBeenCalledWith("resolve_report_by_owner", {
      p_report_id: REPORT_ID,
    });
    expect(createNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: CLAIMANT_ID,
        title: "Handover confirmed",
      }),
    );
  });

  it("submits valid flagReportAction cleanly for a signed-in non-owner", async () => {
    requireActiveUserMock.mockResolvedValue({
      id: CLAIMANT_ID,
      email: "claimant@example.com",
      displayName: "Claimant",
      role: "user",
      accountStatus: "active",
    });

    const insertFlagMock = vi.fn().mockResolvedValue({ error: null });
    createSupabaseServerClientMock.mockResolvedValueOnce({
      from: (table: string) =>
        table === "reports"
          ? {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: REPORT_ID, user_id: FINDER_ID },
                    error: null,
                  }),
                }),
              }),
            }
          : { insert: insertFlagMock },
    });

    const flagFd = new FormData();
    flagFd.set("report_id", REPORT_ID);
    flagFd.set("reason", "personal_info");
    flagFd.set("details", "Phone number visible in public description.");

    const res = await flagReportAction({}, flagFd);
    expect(res.ok).toBe(true);
    expect(insertFlagMock).toHaveBeenCalledWith({
      report_id: REPORT_ID,
      reporter_id: CLAIMANT_ID,
      reason: "personal_info",
      details: "Phone number visible in public description.",
    });
  });
});
