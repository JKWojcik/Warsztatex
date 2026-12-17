import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger, type Logger } from "@/lib/observability";
import {
  CLIENT_NOT_FOUND_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
} from "@/lib/records";
import { createClient } from "@/lib/supabase";
import { POST as createClientRecord } from "@/pages/api/clients";
import { POST as createVehicleRecord } from "@/pages/api/vehicles";
import { installLogCapture, type LogCapture } from "@/test/log-capture";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

const EMAIL = "owner@example.com";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const CLIENT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const MAKE = "Toyota";
const MODEL = "Corolla";
const REGISTRATION = "WX 1234A";
const DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const REQUEST_ID = "req-record-routes";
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
  "WX1234A",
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
  "description",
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
    request: request ?? new Request("http://localhost/api/records", { method: "POST", body }),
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

function expectRecordEvent(
  capture: LogCapture,
  event: string,
  level: "warn" | "error",
  fields: Record<string, unknown>,
): void {
  const entry = capture.single(event);
  expect(entry.level).toBe(level);
  capture.expectExactFields(entry, fields);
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

describe("record API routes", () => {
  let capture: LogCapture;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    capture = installLogCapture();
  });

  afterEach(() => {
    capture.restore();
    vi.restoreAllMocks();
  });

  describe("POST /api/clients", () => {
    it("redirects anonymous users to signin", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/auth/signin");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.client.create");
      expectCleanLogs(capture);
    });

    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(createContext({ logger, request, user: authenticatedUser() }));
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/clients/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      expectRecordEvent(capture, "records.invalid_form", "warn", { operation: "records.client.create" });
      expectCompleted(capture, "records.client.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
    });

    it("redirects with the Polish validation error for an invalid form", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: "   ", phone: PHONE }, logger, user: authenticatedUser() }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/clients/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      expectRecordEvent(capture, "records.invalid_form", "warn", { operation: "records.client.create" });
      expectCompleted(capture, "records.client.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
    });

    it("keeps return=vehicle on validation errors", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({
          form: { full_name: "   ", phone: PHONE, return: "vehicle" },
          logger,
          user: authenticatedUser(),
        }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/clients/new?return=vehicle&error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      expectRecordEvent(capture, "records.invalid_form", "warn", { operation: "records.client.create" });
      expectCompleted(capture, "records.client.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
    });

    it("redirects with the Polish not-configured message when Supabase is missing", async () => {
      vi.mocked(createClient).mockReturnValue(null);

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger, user: authenticatedUser() }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/clients/new?error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.unavailable", "operation.completed"]);
      expectRecordEvent(capture, "records.unavailable", "warn", { operation: "records.client.create" });
      expectCompleted(capture, "records.client.create");
      expectCleanLogs(capture);
    });

    it("inserts the client without user_id and redirects to its page", async () => {
      const insertCapture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: { id: CLIENT_ID }, error: null }, insertCapture),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger, user: authenticatedUser() }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/clients/${CLIENT_ID}?info=created`);
      expect(insertCapture.table).toBe("clients");
      expect(insertCapture.values).toEqual({ full_name: FULL_NAME, phone: PHONE });
      expect(insertCapture.values).not.toHaveProperty("user_id");
      expect(insertCapture.columns).toBe("id");
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.client.create");
      expectCleanLogs(capture);
    });

    it("redirects to the vehicle form with the new client when return=vehicle", async () => {
      const insertCapture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: { id: CLIENT_ID }, error: null }, insertCapture),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({
          form: { full_name: FULL_NAME, phone: PHONE, return: "vehicle" },
          logger,
          user: authenticatedUser(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/vehicles/new?client=${CLIENT_ID}&info=client-created`);
      expect(insertCapture.table).toBe("clients");
      expect(insertCapture.values).toEqual({ full_name: FULL_NAME, phone: PHONE });
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.client.create");
      expectCleanLogs(capture);
    });

    it("logs only the error code and redirects with the Polish save error", async () => {
      const insertCapture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: errorFixture("XX000") }, insertCapture),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger, user: authenticatedUser() }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/clients/new?error=${encodeURIComponent(RECORD_SAVE_FAILED_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.client_failed", "operation.completed"]);
      expectRecordEvent(capture, "records.client_failed", "error", {
        operation: "records.client.create",
        errorCode: "XX000",
      });
      expectCompleted(capture, "records.client.create");
      expect(capture.entriesFor("operation.failed")).toEqual([]);
      expectCleanLogs(capture);
    });
  });

  describe("POST /api/vehicles", () => {
    it("redirects anonymous users to signin", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(
        createContext({
          form: { client_id: CLIENT_ID, make: MAKE, model: MODEL, registration_number: REGISTRATION },
          logger,
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/auth/signin");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.vehicle.create");
      expectCleanLogs(capture);
    });

    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(createContext({ logger, request, user: authenticatedUser() }));
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/vehicles/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      expectRecordEvent(capture, "records.invalid_form", "warn", { operation: "records.vehicle.create" });
      expectCompleted(capture, "records.vehicle.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
    });

    it.each([
      {
        form: { client_id: "not-a-uuid", make: MAKE, model: MODEL, registration_number: REGISTRATION },
        expectedLocation: `/vehicles/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      },
      {
        form: { client_id: CLIENT_ID, make: "   ", model: MODEL, registration_number: REGISTRATION },
        expectedLocation: `/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      },
    ])("redirects with the Polish validation error for an invalid form", async ({ form, expectedLocation }) => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(createContext({ form, logger, user: authenticatedUser() }));
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(expectedLocation);
      expectSafeLocation(location);
      capture.expectEvents(["records.invalid_form", "operation.completed"]);
      expectRecordEvent(capture, "records.invalid_form", "warn", { operation: "records.vehicle.create" });
      expectCompleted(capture, "records.vehicle.create");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectCleanLogs(capture);
    });

    it("redirects with the Polish not-configured message when Supabase is missing", async () => {
      vi.mocked(createClient).mockReturnValue(null);

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(
        createContext({
          form: { client_id: CLIENT_ID, make: MAKE, model: MODEL, registration_number: REGISTRATION },
          logger,
          user: authenticatedUser(),
        }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(
        `/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`,
      );
      expectSafeLocation(location);
      capture.expectEvents(["records.unavailable", "operation.completed"]);
      expectRecordEvent(capture, "records.unavailable", "warn", { operation: "records.vehicle.create" });
      expectCompleted(capture, "records.vehicle.create");
      expectCleanLogs(capture);
    });

    it("inserts the vehicle without user_id and redirects to the vehicle page", async () => {
      const insertCapture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: { id: VEHICLE_ID }, error: null }, insertCapture),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(
        createContext({
          form: { client_id: CLIENT_ID, make: MAKE, model: MODEL, registration_number: REGISTRATION },
          logger,
          user: authenticatedUser(),
        }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/vehicles/${VEHICLE_ID}?info=vehicle-created`);
      expect(insertCapture.table).toBe("vehicles");
      expect(insertCapture.values).toEqual({
        client_id: CLIENT_ID,
        make: MAKE,
        model: MODEL,
        registration_number: REGISTRATION,
      });
      expect(insertCapture.values).not.toHaveProperty("user_id");
      expect(insertCapture.columns).toBe("id");
      capture.expectEvents(["operation.completed"]);
      expectCompleted(capture, "records.vehicle.create");
      expectCleanLogs(capture);
    });

    it("maps a duplicate registration number to the Polish duplicate message without leaking PII", async () => {
      const duplicateError = {
        code: "23505",
        message: `${RAW_MESSAGE_MARKER} duplicate key value violates unique constraint "vehicles_user_registration_key"`,
        details: `${RAW_DETAILS_MARKER} Key (user_id, registration_number)=(${USER_ID}, WX1234A) ${FULL_NAME} ${PHONE} already exists.`,
        hint: `${RAW_HINT_MARKER} ${DESCRIPTION}`,
      };
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: duplicateError }, createInsertCapture()),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(
        createContext({
          form: { client_id: CLIENT_ID, make: MAKE, model: MODEL, registration_number: REGISTRATION },
          logger,
          user: authenticatedUser(),
        }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(
        `/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(DUPLICATE_REGISTRATION_MESSAGE)}`,
      );
      expectSafeLocation(location);
      capture.expectEvents(["records.vehicle_failed", "operation.completed"]);
      expectRecordEvent(capture, "records.vehicle_failed", "warn", {
        operation: "records.vehicle.create",
        errorCode: "23505",
      });
      expectCompleted(capture, "records.vehicle.create");
      expectNoErrorLogs(capture);
      expect(capture.entriesFor("operation.failed")).toEqual([]);
      expectCleanLogs(capture);
    });

    it.each(["23503", "42501"])("maps the %s client error to the Polish missing-client message", async (code) => {
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: errorFixture(code) }, createInsertCapture()),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(
        createContext({
          form: { client_id: CLIENT_ID, make: MAKE, model: MODEL, registration_number: REGISTRATION },
          logger,
          user: authenticatedUser(),
        }),
      );
      const location = response.headers.get("Location");

      expect(response.status).toBe(302);
      expect(location).toBe(`/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(CLIENT_NOT_FOUND_MESSAGE)}`);
      expectSafeLocation(location);
      capture.expectEvents(["records.vehicle_failed", "operation.completed"]);
      expectRecordEvent(capture, "records.vehicle_failed", "error", {
        operation: "records.vehicle.create",
        errorCode: code,
      });
      expectCompleted(capture, "records.vehicle.create");
      expectCleanLogs(capture);
    });
  });
});
