import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadAccountData } from "@/lib/ai/account-data";
import { AI_LLM_TIMEOUT_MS, AI_REQUEST_DEADLINE_MS } from "@/lib/ai/config";
import { generateGroundedAnswer } from "@/lib/ai/gemini";
import { AI_NO_DATA_MESSAGE, AI_NO_MATCH_MESSAGE } from "@/lib/ai/messages";
import { runGroundedSearch } from "@/lib/ai/search";
import type {
  AccountData,
  AiCitation,
  ClientContextRow,
  ProviderErrorCode,
  ServiceContextRow,
  VehicleContextRow,
} from "@/lib/ai/types";
import type { Database } from "@/lib/database.types";

vi.mock("@/lib/ai/account-data", () => ({
  loadAccountData: vi.fn(),
}));

vi.mock("@/lib/ai/gemini", () => ({
  generateGroundedAnswer: vi.fn(),
}));

const CLIENT_ID = "c1d2e3f4-0000-4000-8000-000000000003";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const SERVICE_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const UNKNOWN_ID = "99999999-9999-4999-8999-999999999999";
const CREATED_AT = "2026-12-15T10:00:00Z";
const QUESTION = "Kiedy wymieniano olej?";
const CONFIG = { geminiApiKey: "gemini-test-key", geminiModel: "gemini-3.5-flash-lite" };

const CLIENT: ClientContextRow = {
  id: CLIENT_ID,
  full_name: "Anna Kowalska",
  phone: "+48 500 100 100",
  created_at: CREATED_AT,
};

const VEHICLE: VehicleContextRow = {
  id: VEHICLE_ID,
  client_id: CLIENT_ID,
  make: "Toyota",
  model: "Corolla",
  registration_number: "WX 1234A",
  created_at: CREATED_AT,
};

const SERVICE: ServiceContextRow = {
  id: SERVICE_ID,
  vehicle_id: VEHICLE_ID,
  service_date: "2024-05-10",
  description: "Wymiana oleju silnikowego i filtra.",
  created_at: CREATED_AT,
};

const ACCOUNT_DATA: AccountData = {
  clients: [CLIENT],
  vehicles: [VEHICLE],
  services: [SERVICE],
};

const EMPTY_DATA: AccountData = { clients: [], vehicles: [], services: [] };
const SUPABASE = {} as unknown as SupabaseClient<Database>;

function sequenceNow(values: number[]): () => number {
  const queue = [...values];

  return () => queue.shift() ?? 0;
}

describe("runGroundedSearch", () => {
  beforeEach(() => {
    vi.mocked(loadAccountData).mockReset();
    vi.mocked(generateGroundedAnswer).mockReset();
  });

  it("returns the no-data message without calling Gemini when the account is empty", async () => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: true, data: EMPTY_DATA, limited: false });

    const result = await runGroundedSearch({ supabase: SUPABASE, question: QUESTION, config: CONFIG });

    expect(result).toEqual({
      ok: true,
      result: { answer: AI_NO_DATA_MESSAGE, sources: [], limited: false },
    });
    expect(generateGroundedAnswer).not.toHaveBeenCalled();
  });

  it("returns the no-match message when an empty account slice is limited", async () => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: true, data: EMPTY_DATA, limited: true });

    const result = await runGroundedSearch({ supabase: SUPABASE, question: QUESTION, config: CONFIG });

    expect(result).toEqual({
      ok: true,
      result: { answer: AI_NO_MATCH_MESSAGE, sources: [], limited: true },
    });
    expect(generateGroundedAnswer).not.toHaveBeenCalled();
  });

  it("resolves citations into sources and combines the limited flag", async () => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: true, data: ACCOUNT_DATA, limited: true });
    vi.mocked(generateGroundedAnswer).mockResolvedValue({
      ok: true,
      value: { answer: "Wymieniono olej.", citations: [{ type: "service", id: SERVICE_ID }] },
    });

    const result = await runGroundedSearch({
      supabase: SUPABASE,
      question: QUESTION,
      config: CONFIG,
      now: sequenceNow([1000, 1250]),
    });

    expect(result).toEqual({
      ok: true,
      result: {
        answer: "Wymieniono olej.",
        limited: true,
        sources: [
          {
            type: "service",
            id: SERVICE_ID,
            serviceDate: "2024-05-10",
            description: SERVICE.description,
            vehicleId: VEHICLE_ID,
            vehicleLabel: "Toyota Corolla — WX 1234A",
            href: `/vehicles/${VEHICLE_ID}`,
          },
        ],
      },
    });
    expect(generateGroundedAnswer).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: CONFIG.geminiApiKey,
        model: CONFIG.geminiModel,
        question: QUESTION,
        limited: true,
        timeoutMs: AI_LLM_TIMEOUT_MS,
      }),
    );
    expect(vi.mocked(loadAccountData).mock.calls[0][2]).toBeInstanceOf(AbortSignal);

    const call = vi.mocked(generateGroundedAnswer).mock.calls[0];

    expect(call[0].contextText).toContain(SERVICE.description);
  });

  const citationCases: [string, AiCitation[]][] = [
    ["empty citations", []],
    ["unknown citations", [{ type: "service", id: UNKNOWN_ID }]],
  ];

  it.each(citationCases)("returns the no-match message for %s", async (_label, citations) => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: true, data: ACCOUNT_DATA, limited: false });
    vi.mocked(generateGroundedAnswer).mockResolvedValue({
      ok: true,
      value: { answer: "Model coś wymyślił.", citations },
    });

    const result = await runGroundedSearch({ supabase: SUPABASE, question: QUESTION, config: CONFIG });

    expect(result).toEqual({
      ok: true,
      result: { answer: AI_NO_MATCH_MESSAGE, sources: [], limited: false },
    });
  });

  it("propagates loader errors as data_failed", async () => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: false, errorCode: "XX000" });

    const result = await runGroundedSearch({ supabase: SUPABASE, question: QUESTION, config: CONFIG });

    expect(result).toEqual({ ok: false, error: { kind: "data_failed", errorCode: "XX000" } });
    expect(generateGroundedAnswer).not.toHaveBeenCalled();
  });

  it("returns timeout without calling Gemini when the loader reports the deadline exceeded", async () => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: false, errorCode: null, timedOut: true });

    const result = await runGroundedSearch({ supabase: SUPABASE, question: QUESTION, config: CONFIG });

    expect(result).toEqual({
      ok: false,
      error: { kind: "timeout", source: "data" },
    });
    expect(generateGroundedAnswer).not.toHaveBeenCalled();
  });

  const providerCodes: ProviderErrorCode[] = ["timeout", "rate_limited", "unavailable", "invalid_response"];

  it.each(providerCodes)("propagates the provider error code %s", async (code) => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: true, data: ACCOUNT_DATA, limited: false });
    vi.mocked(generateGroundedAnswer).mockResolvedValue({ ok: false, error: { code } });

    const result = await runGroundedSearch({ supabase: SUPABASE, question: QUESTION, config: CONFIG });

    expect(result).toEqual({
      ok: false,
      error: { kind: "provider", provider: "gemini", code },
    });
  });

  it("returns timeout without calling Gemini when the request deadline is exhausted", async () => {
    vi.mocked(loadAccountData).mockResolvedValue({ ok: true, data: ACCOUNT_DATA, limited: false });

    const result = await runGroundedSearch({
      supabase: SUPABASE,
      question: QUESTION,
      config: CONFIG,
      now: sequenceNow([1000, 1000 + AI_REQUEST_DEADLINE_MS]),
    });

    expect(result).toEqual({
      ok: false,
      error: { kind: "timeout", source: "deadline" },
    });
    expect(generateGroundedAnswer).not.toHaveBeenCalled();
  });
});
