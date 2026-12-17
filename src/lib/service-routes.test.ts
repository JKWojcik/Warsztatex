import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { installLogCapture, type LogCapture } from "@/test/log-capture";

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
const RAW_MESSAGE_MARKER = "RAW-POSTGREST-MESSAGE-MARKER";
const RAW_DETAILS_MARKER = "RAW-POSTGREST-DETAILS-MARKER";
const RAW_HINT_MARKER = "RAW-POSTGREST-HINT-MARKER";
const PII_MARKERS = [
  EMAIL,
  USER_ID,
  FULL_NAME,
  PHONE,
  MAKE,
  MODEL,
  REGISTRATION,
  DESCRIPTION,
  RAW_MESSAGE_MARKER,
  RAW_DETAILS_MARKER,
  RAW_HINT_MARKER,
];
const FORBIDDEN_LOG_KEYS = [
  "errorMessage",
  "errorDetails",
  "errorName",
  "errorStatus",
  "message",
  "details",
  "hint",
  "stack",
  "email",
  "full_name",
  "phone",
  "make",
  "model",
  "registration_number",
  "service_date",
  "description",
  "vehicle_id",
  "user_id",
];

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;

interface TestUser {
  id: string;
  email: string;
}

interface InsertOutcome {
  data: Record<string, string> | null;
  error: { code: string; message: string; details?: string; hint?: string } | null;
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

function errorFixture(code: string): { code: string; message: string; details: string; hint: string } {
  return {
    code,
    message: `${RAW_MESSAGE_MARKER} database error ${FULL_NAME} ${EMAIL}`,
    details: `${RAW_DETAILS_MARKER} ${PHONE} ${REGISTRATION} ${DESCRIPTION}`,
    hint: `${RAW_HINT_MARKER} ${MAKE} ${MODEL}`,
  };
}

function expectCleanLogs(capture: LogCapture): void {
  capture.expectNoForbiddenKeys(FORBIDDEN_LOG_KEYS);
  capture.expectNoMarkers(PII_MARKERS);
}

function expectCompleted(capture: LogCapture, operation: string): void {
  const entry = capture.single("operation.completed");
  expect(entry.level).toBe("info");
  expect(Object.keys(entry.fields).sort()).toEqual(["durationMs", "operation"]);
  expect(entry.fields.operation).toBe(operation);
  expect(typeof entry.fields.durationMs).toBe("number");
}

function expectServiceFailed(capture: LogCapture, level: "warn" | "error", errorCode: string | undefined): void {
  const entry = capture.single("records.service_failed");
  expect(entry.level).toBe(level);
  capture.expectExactFields(entry, { operation: "records.service.create", errorCode });
}

function expectNoErrorLogs(capture: LogCapture): void {
  expect(capture.entries().filter((entry) => entry.method === "error")).toEqual([]);
}

function expectSafeLocation(location: string | null): void {
  const decoded = decodeURIComponent(location ?? "");

  for (const marker of PII_MARKERS) {
    expect(decoded).not.toContain(marker);
  }
}

describe("service API route", () => {
  let capture: LogCapture;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    capture = installLogCapture();
  });

  afterEach(() => {
    capture.restore();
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
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.service.create");
      expectCleanLogs(capture);
    });

    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(createContext({ logger, request, user: authenticatedUser() }));
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/services/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      const warned = capture.single("records.invalid_form");
      expect(warned.level).toBe("warn");
      capture.expectExactFields(warned, { operation: "records.service.create" });
      expectCompleted(capture, "records.service.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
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
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(expectedLocation);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      const warned = capture.single("records.invalid_form");
      expect(warned.level).toBe("warn");
      capture.expectExactFields(warned, { operation: "records.service.create" });
      expectCompleted(capture, "records.service.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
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
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(
        `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`,
      );
      expectSafeLocation(location);
      capture.expectEvents(["records.unavailable", "operation.completed"]);
      const warned = capture.single("records.unavailable");
      expect(warned.level).toBe("warn");
      capture.expectExactFields(warned, { operation: "records.service.create" });
      expectCompleted(capture, "records.service.create");
      expectCleanLogs(capture);
    });

    it("inserts the service without user_id and redirects to the vehicle page", async () => {
      const insertCapture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: { vehicle_id: VEHICLE_ID }, error: null }, insertCapture),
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
      expect(insertCapture.table).toBe("services");
      expect(insertCapture.values).toEqual({
        vehicle_id: VEHICLE_ID,
        service_date: SERVICE_DATE,
        description: DESCRIPTION,
      });
      expect(insertCapture.values).not.toHaveProperty("user_id");
      expect(insertCapture.columns).toBe("vehicle_id");
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.service.create");
      expectCleanLogs(capture);
    });

    it.each(["23503", "42501"])("maps the %s vehicle error to the Polish missing-vehicle message", async (code) => {
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: errorFixture(code) }, createInsertCapture()),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
          user: authenticatedUser(),
        }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(
        `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(VEHICLE_NOT_FOUND_MESSAGE)}`,
      );
      expectSafeLocation(location);
      capture.expectEvents(["records.service_failed", "operation.completed"]);
      expectServiceFailed(capture, "warn", code);
      expectCompleted(capture, "records.service.create");
      expectNoErrorLogs(capture);
      expect(capture.entriesFor("operation.failed")).toEqual([]);
      expectCleanLogs(capture);
    });

    it("logs only the error code and redirects with the Polish save error", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: errorFixture("XX000") }, createInsertCapture()),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createServiceRecord(
        createContext({
          form: { vehicle_id: VEHICLE_ID, service_date: SERVICE_DATE, description: DESCRIPTION },
          logger,
          user: authenticatedUser(),
        }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(
        `/services/new?vehicle=${VEHICLE_ID}&error=${encodeURIComponent(RECORD_SAVE_FAILED_MESSAGE)}`,
      );
      expectSafeLocation(location);
      capture.expectEvents(["records.service_failed", "operation.completed"]);
      expectServiceFailed(capture, "error", "XX000");
      expectCompleted(capture, "records.service.create");
      expect(capture.entriesFor("operation.failed")).toEqual([]);
      expectCleanLogs(capture);
    });
  });
});
