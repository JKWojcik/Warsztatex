import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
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
const REQUEST_ID = "req-record-routes";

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
    request: request ?? new Request("http://localhost/api/records", { method: "POST", body }),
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
  expect(output).not.toContain("WX1234A");
  expect(output).not.toContain('"full_name"');
  expect(output).not.toContain('"phone"');
  expect(output).not.toContain('"make"');
  expect(output).not.toContain('"model"');
  expect(output).not.toContain('"registration_number"');
  expect(output).not.toContain('"user_id"');
  expect(output).not.toContain('"message"');
  expect(output).not.toContain('"details"');
  expect(output).not.toContain('"hint"');
}

describe("record API routes", () => {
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

  describe("POST /api/clients", () => {
    it("redirects anonymous users to signin", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/auth/signin");
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(createContext({ logger, request, user: authenticatedUser() }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/clients/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.client.create" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.client.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish validation error for an invalid form", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: "   ", phone: PHONE }, logger, user: authenticatedUser() }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/clients/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.client.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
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

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/clients/new?return=vehicle&error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.client.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish not-configured message when Supabase is missing", async () => {
      vi.mocked(createClient).mockReturnValue(null);

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger, user: authenticatedUser() }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/clients/new?error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.unavailable")).toMatchObject({ operation: "records.client.create" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.client.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("inserts the client without user_id and redirects to its page", async () => {
      const capture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(stubInsertClient({ data: { id: CLIENT_ID }, error: null }, capture));

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger, user: authenticatedUser() }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/clients/${CLIENT_ID}?info=created`);
      expect(capture.table).toBe("clients");
      expect(capture.values).toEqual({ full_name: FULL_NAME, phone: PHONE });
      expect(capture.values).not.toHaveProperty("user_id");
      expect(capture.columns).toBe("id");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.client.create" });
      expect(logLines(warnSpy)).toHaveLength(0);
      expect(logLines(errorSpy)).toHaveLength(0);
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects to the vehicle form with the new client when return=vehicle", async () => {
      const capture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(stubInsertClient({ data: { id: CLIENT_ID }, error: null }, capture));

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
      expect(capture.table).toBe("clients");
      expect(capture.values).toEqual({ full_name: FULL_NAME, phone: PHONE });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.client.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("logs only the error code and redirects with the Polish save error", async () => {
      const capture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: { code: "XX000", message: "database unavailable" } }, capture),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createClientRecord(
        createContext({ form: { full_name: FULL_NAME, phone: PHONE }, logger, user: authenticatedUser() }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/clients/new?error=${encodeURIComponent(RECORD_SAVE_FAILED_MESSAGE)}`,
      );
      const failure = findEntry(errorSpy, "records.client_failed");
      expect(failure).toMatchObject({ operation: "records.client.create", errorCode: "XX000" });
      expect(failure).not.toHaveProperty("errorMessage");
      expect(failure).not.toHaveProperty("errorDetails");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.client.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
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
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await createVehicleRecord(createContext({ logger, request, user: authenticatedUser() }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/vehicles/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.vehicle.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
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

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(expectedLocation);
      expect(findEntry(warnSpy, "records.invalid_form")).toMatchObject({ operation: "records.vehicle.create" });
      expect(vi.mocked(createClient)).not.toHaveBeenCalled();
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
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

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "records.unavailable")).toMatchObject({ operation: "records.vehicle.create" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.vehicle.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("inserts the vehicle without user_id and redirects to the vehicle page", async () => {
      const capture = createInsertCapture();
      vi.mocked(createClient).mockReturnValue(stubInsertClient({ data: { id: VEHICLE_ID }, error: null }, capture));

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
      expect(capture.table).toBe("vehicles");
      expect(capture.values).toEqual({
        client_id: CLIENT_ID,
        make: MAKE,
        model: MODEL,
        registration_number: REGISTRATION,
      });
      expect(capture.values).not.toHaveProperty("user_id");
      expect(capture.columns).toBe("id");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.vehicle.create" });
      expect(logLines(warnSpy)).toHaveLength(0);
      expect(logLines(errorSpy)).toHaveLength(0);
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it("maps a duplicate registration number to the Polish duplicate message without leaking PII", async () => {
      const duplicateError = {
        code: "23505",
        message: 'duplicate key value violates unique constraint "vehicles_user_registration_key"',
        details: `Key (user_id, registration_number)=(${USER_ID}, WX1234A) already exists.`,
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

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(DUPLICATE_REGISTRATION_MESSAGE)}`,
      );
      const failure = findEntry(warnSpy, "records.vehicle_failed");
      expect(failure).toMatchObject({ operation: "records.vehicle.create", errorCode: "23505" });
      expect(failure).not.toHaveProperty("errorMessage");
      expect(failure).not.toHaveProperty("errorDetails");
      expect(logLines(errorSpy).filter((line) => line.includes("records.vehicle_failed"))).toHaveLength(0);
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.vehicle.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });

    it.each(["23503", "42501"])("maps the %s client error to the Polish missing-client message", async (code) => {
      vi.mocked(createClient).mockReturnValue(
        stubInsertClient({ data: null, error: { code, message: `client error ${code}` } }, createInsertCapture()),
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
      expect(response.headers.get("Location")).toBe(
        `/vehicles/new?client=${CLIENT_ID}&error=${encodeURIComponent(CLIENT_NOT_FOUND_MESSAGE)}`,
      );
      expect(findEntry(errorSpy, "records.vehicle_failed")).toMatchObject({
        operation: "records.vehicle.create",
        errorCode: code,
      });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "records.vehicle.create" });
      expectNoRecordPii([infoSpy, warnSpy, errorSpy]);
    });
  });
});
