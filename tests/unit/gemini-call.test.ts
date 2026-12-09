import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  generateContentMock,
  acquireModelQuotaMock,
  getServerEnvMock,
} = vi.hoisted(() => ({
  generateContentMock: vi.fn(),
  acquireModelQuotaMock: vi.fn(),
  getServerEnvMock: vi.fn(),
}));

vi.mock("@google/genai", () => {
  class ApiError extends Error {
    status: number;
    constructor(options: { message: string; status: number }) {
      super(options.message);
      this.status = options.status;
    }
  }
  class GoogleGenAI {
    models = {
      generateContent: generateContentMock,
    };
  }
  return { ApiError, GoogleGenAI };
});

vi.mock("@/lib/env.server", () => ({
  getServerEnv: getServerEnvMock,
}));

vi.mock("@/lib/gemini/guard", () => ({
  GEMINI_UNAVAILABLE_MESSAGE:
    "AI suggestions are unavailable right now. You can continue manually.",
  acquireModelQuota: acquireModelQuotaMock,
}));

import { callGeminiJson } from "@/lib/gemini/call";
import { getGeminiClient, getGeminiConfig } from "@/lib/gemini/client";
import { compareReportsSemantic } from "@/lib/gemini/compare";
import { describeItemPhoto } from "@/lib/gemini/describe";
import { improveDescription } from "@/lib/gemini/improve";

const JPEG_HEADER = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("gemini client and callGeminiJson", () => {
  beforeEach(() => {
    generateContentMock.mockReset();
    acquireModelQuotaMock.mockReset();
    getServerEnvMock.mockReset();
  });

  it("returns null client and unavailable result when GEMINI_API_KEY or GEMINI_MODEL is missing", async () => {
    getServerEnvMock.mockReturnValue({
      SUPABASE_SECRET_KEY: "sb_secret",
      GEMINI_API_KEY: undefined,
      GEMINI_MODEL: "gemini-3.5-flash-lite",
    });
    expect(getGeminiClient()).toBeNull();
    expect(getGeminiConfig()).toBeNull();

    const callRes = await callGeminiJson({
      contents: "test",
      systemInstruction: "sys",
      timeoutMs: 5000,
      maxOutputTokens: 100,
      responseJsonSchema: {},
      parseOutput: (t) => t,
    });
    expect(callRes.ok).toBe(false);
    expect(generateContentMock).not.toHaveBeenCalled();

    getServerEnvMock.mockReturnValue({
      SUPABASE_SECRET_KEY: "sb_secret",
      GEMINI_API_KEY: "fake-key",
      GEMINI_MODEL: undefined,
    });
    expect(getGeminiClient()).toBeNull();
  });

  it("handles request timeouts without throwing and omits raw provider error details", async () => {
    getServerEnvMock.mockReturnValue({
      SUPABASE_SECRET_KEY: "sb_secret",
      GEMINI_API_KEY: "fake-key",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
    });

    const timeoutErr = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    generateContentMock.mockRejectedValueOnce(timeoutErr);

    const res = await callGeminiJson({
      contents: "prompt",
      systemInstruction: "sys",
      timeoutMs: 1000,
      maxOutputTokens: 200,
      responseJsonSchema: {},
      parseOutput: (t) => t,
    });

    expect(res).toEqual({
      ok: false,
      message: "AI suggestions are unavailable right now. You can continue manually.",
    });
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    const passedConfig = generateContentMock.mock.calls[0]?.[0]?.config;
    expect(passedConfig.httpOptions.retryOptions.attempts).toBe(1);
    expect(passedConfig.thinkingConfig).toBeUndefined();
  });

  it("tries GEMINI_FALLBACK_MODEL once on HTTP 429 or 503 after acquiring fallback quota", async () => {
    getServerEnvMock.mockReturnValue({
      SUPABASE_SECRET_KEY: "sb_secret",
      GEMINI_API_KEY: "fake-key",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      GEMINI_FALLBACK_MODEL: "gemini-2.5-flash-lite",
    });
    acquireModelQuotaMock.mockResolvedValueOnce({ ok: true });
    generateContentMock
      .mockRejectedValueOnce({ status: 429, message: "Quota exceeded" })
      .mockResolvedValueOnce({
        text: JSON.stringify({
          improvedTitle: "Clean title",
          improvedDescription: "Structured description without invented details.",
        }),
      });

    const res = await improveDescription({
      category: "electronics",
      title: "Casio fx-991",
      description: "Black scientific calculator lost near block 2.",
    });

    expect(acquireModelQuotaMock).toHaveBeenCalledWith("gemini-2.5-flash-lite");
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(res).toEqual({
      ok: true,
      data: {
        improvedTitle: "Clean title",
        improvedDescription: "Structured description without invented details.",
      },
    });
  });

  it("discards describeItemPhoto output when AI detects id_card or wallet_cards", async () => {
    getServerEnvMock.mockReturnValue({
      SUPABASE_SECRET_KEY: "sb_secret",
      GEMINI_API_KEY: "fake-key",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
    });
    generateContentMock.mockResolvedValueOnce({
      text: JSON.stringify({
        titleSuggestion: "Student Card",
        description: "Plastic ID card on desk",
        categoryHint: "id_card",
      }),
    });

    const res = await describeItemPhoto(JPEG_HEADER, "image/jpeg");
    expect(res).toEqual({ ok: true, data: { sensitive: true } });
  });

  it("returns empty map immediately for compareReportsSemantic with zero candidates and handles malformed AI JSON", async () => {
    const emptyRes = await compareReportsSemantic(
      {
        id: "11111111-1111-4111-8111-111111111111",
        category: "keys",
        title: "Bike key",
        description: "Silver key near parking area",
        locationLabel: "Parking Area",
      },
      [],
    );
    expect(emptyRes).toEqual({ ok: true, data: new Map() });
    expect(generateContentMock).not.toHaveBeenCalled();

    getServerEnvMock.mockReturnValue({
      SUPABASE_SECRET_KEY: "sb_secret",
      GEMINI_API_KEY: "fake-key",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
    });
    generateContentMock.mockResolvedValueOnce({ text: "not valid json{" });

    const malformedRes = await compareReportsSemantic(
      {
        id: "11111111-1111-4111-8111-111111111111",
        category: "keys",
        title: "Bike key",
        description: "Silver key near parking area",
        locationLabel: "Parking Area",
      },
      [
        {
          id: "22222222-2222-4222-8222-222222222222",
          category: "keys",
          title: "Honda key",
          description: "Key near gate",
          locationLabel: "Main Gate",
        },
      ],
    );
    expect(malformedRes.ok).toBe(false);
  });
});
