import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createLogger, type Logger } from "@/lib/observability";
import {
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  SERVICE_DATE_INVALID_MESSAGE,
  VEHICLE_NOT_FOUND_MESSAGE,
} from "@/lib/records";
import { createClient } from "@/lib/supabase";
import { POST as createServiceRecord } from "@/pages/api/services";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

const EMAIL = "owner@example.com";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const MAKE = "Toyota";
const MODEL = "Corolla";
const REGISTRATION = "WX 1234A";
const SERVICE_DATE = "2024-05-10";
const DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const REQUEST_ID = "req-service-routes";

type ConsoleSpy = MockInstance<typeof console.info>;

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;

interface TestUser {
  id: string;
  email: string;
}

interface InsertOutcome {
  data: Record<string, string> | null;
  error: { code: string; message: string; details?: string } | null;
}

interface InsertCapture {
  table: string | null;
  values: Record<string, unknown> | null;
  columns: string | null;
}

interface InsertBuilderStub {
  insert(values: Record<string, unknown>): InsertBuilderStub;
  select(columns: string): InsertBuilderStub;
  single(): Promise<InsertOutcome>;
}

function createInsertCapture(): InsertCapture {
  return { table: null, values: null, columns: null };
}

function stubInsertClient(outcome: InsertOutcome, capture: InsertCapture): SupabaseClientStub {
  const builder: InsertBuilderStub = {
    insert(values) {
      capture.values = values;
      return builder;
    },
    select(columns) {
      capture.columns = columns;
      return builder;
    },
    single() {
      return Promise.resolve(outcome);
    },
  };

  return {
    from(table: string) {
      capture.table = table;
      return builder;
    },
  } as unknown as SupabaseClientStub;
}

function authenticatedUser(): TestUser {
  return { id: USER_ID, email: EMAIL };
}

function createContext({
  form,
  logger,
  user = null,
  request,
}: {
  form?: Record<string, string>;
  logger: Logger;
  user?: TestUser | null;
  request?: Request;
}): APIContext {
  const body = new FormData();

  for (const [key, value] of Object.entries(form ?? {})) {
    body.set(key, value);
  }

  return {
    request: request ?? new Request("http://localhost/api/services", { method: "POST", body }),
    locals: { user, requestId: REQUEST_ID, logger },
    redirect: (path: string) => new Response(null, { status: 302, headers: { Location: path } }),
    cookies: {},
  } as unknown as APIContext;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseLogLine(line: unknown): Record<string, unknown> {
  if (typeof line !== "string") {
    throw new Error("Expected a string log line");
  }

  const parsed: unknown = JSON.parse(line);

  if (!isRecord(parsed)) {
    throw new Error("Expected a JSON object log entry");
  }

  return parsed;
}

function logLines(spy: ConsoleSpy): string[] {
  return spy.mock.calls.map((call) => {
    const line: unknown = call[0];
    return String(line);
  });
}

function findEntry(spy: ConsoleSpy, event: string): Record<string, unknown> {
  const entry = logLines(spy)
    .map((line) => parseLogLine(line))
    .find((candidate) => candidate.event === event);

  if (!entry) {
    throw new Error(`Expected log event ${event}`);
  }

  return entry;
}

function expectNoRecordPii(spies: ConsoleSpy[]): void {
  const output = spies.flatMap((spy) => logLines(spy)).join("\n");

  expect(output).not.toContain(EMAIL);
  expect(output).not.toContain(FULL_NAME);
  expect(output).not.toContain(PHONE);
  expect(output).not.toContain(MAKE);
  expect(output).not.toContain(MODEL);
  expect(output).not.toContain(REGISTRATION);
  expect(output).not.toContain(DESCRIPTION);
  expect(output).not.toContain('"description"');
  expect(output).not.toContain('"service_date"');
  expect(output).not.toContain('"vehicle_id"');
  expect(output).not.toContain('"user_id"');
  expect(output).not.toContain('"message"');
  expect(output).not.toContain('"details"');
  expect(output).not.toContain('"hint"');
}

describe("service API route", () => {
  let infoSpy: ConsoleSpy;
  let warnSpy: ConsoleSpy;
  let errorSpy: ConsoleSpy;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("POST /api/services", () => {
    it("redirects anonymous users to signin", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/auth/signin");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(createContext({ logger, request, user: authenticatedUser() }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/services/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.service.create" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.service.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it.each([
      {
        form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: "   " },
        expectedLocation: `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(
          RECORD_INVALID_FORM_MESSAGE,
        )}`,
      },
      {
        form: { vehicle_id: "not-a-uuid", service_date: SERVICE_DATE, description: DESCRIPTION },
        expectedLocation: `/services/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      },
      {
        form: { vehicle_id: VEHICLE_ID, service_date: "2999-12-31", description: DESCRIPTION },
        expectedLocation: `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(
          SERVICE_DATE_INVALID_MESSAGE,
        )}`,
      },
    ])("redirects with the Polish validation error for an invalid form", async ({ form, expectedLocation }) => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(createContext({ form, logger, user: authenticatedUser() }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(expectedLocation);
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.service.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish not-configured message when Supabase is missing", async () => {
      vi.mocked(createClient).mockReturnValue(null);

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
          user: authenticatedUser(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.unavailable")).toMatchObject({ operation: "records.service.create" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.service.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("inserts the service without user_id and redirects to the vehicle page", async () => {
      const capture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: { vehicle_id: VEHICLE_ID }, error: null }, capture),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
          user: authenticatedUser(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/vehicles/${VEHICLE_ID}?info=service-created`);
      expect(capture.table).toBe("services");
      expect(capture.values).toEqual({
        vehicle_id: VEHICLE_ID,
        service_date: SERVICE_DATE,
        description: DESCRIPTION,
      });
      expect(capture.values).not.toHaveProperty("user_id");
      expect(capture.columns).toBe("vehicle_id");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.service.create" });
      expect(logLines(warnSpy)).toHaveLength(0);
      expect(logLines(errorSpy)).toHaveLength(0);
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it.each(["23503", "42501"])("maps the %s vehicle error to the Polish missing-vehicle message", async (code) => {
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: { code, message: `vehicle error ${code}` } }, createInsertCapture()),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
          user: authenticatedUser(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(VEHICLE_NOT_FOUND_MESSAGE)}`,
      );
      const failure = findEntry(warnSpy, "records.service_failed");
      expect(failure).toMatchObject({ operation: "records.service.create", errorCode: code });
      expect(failure).not.toHaveProperty("errorMessage");
      expect(failure).not.toHaveProperty("errorDetails");
      expect(logLines(errorSpy).filter((line) => line.includes("records.service_failed"))).toHaveLength(0);
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.service.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("logs only the error code and redirects with the Polish save error", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient(
          {
            data: null,
            error: { code: "XX000", message: "database unavailable", details: `description=${DESCRIPTION}` },
          },
          createInsertCapture(),
        ),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
          user: authenticatedUser(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(RECORD_SAVE_FAILED_MESSAGE)}`,
      );
      const failure = findEntry(errorSpy, "records.service_failed");
      expect(failure).toMatchObject({ operation: "records.service.create", errorCode: "XX000" });
      expect(failure).not.toHaveProperty("errorMessage");
      expect(failure).not.toHaveProperty("errorDetails");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.service.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });
  });
});
