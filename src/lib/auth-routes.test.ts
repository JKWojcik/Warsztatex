import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { AUTH_INVALID_FORM_MESSAGE, AUTH_SIGNOUT_FAILED_MESSAGE } from "@/lib/auth-errors";
import { createLogger, type Logger } from "@/lib/observability";
import { createClient } from "@/lib/supabase";
import { POST as signIn } from "@/pages/api/auth/signin";
import { POST as signOut } from "@/pages/api/auth/signout";
import { POST as signUp } from "@/pages/api/auth/signup";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

const EMAIL = "user@example.com";
const PASSWORD = "super-secret-password";
const REQUEST_ID = "req-auth-routes";
const NOT_CONFIGURED_MESSAGE = "Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone.";
const INVALID_CREDENTIALS_MESSAGE = "Nieprawidłowy adres e-mail lub hasło.";
const EMAIL_EXISTS_MESSAGE = "Konto z tym adresem e-mail już istnieje.";
const GENERIC_ERROR_MESSAGE = "Nie udało się wykonać operacji. Spróbuj ponownie.";

type ConsoleSpy = MockInstance<typeof console.info>;

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;

interface Credentials {
  email: string;
  password: string;
}

interface TestUser {
  id: string;
  email: string;
}

interface AuthStub {
  signInWithPassword?: (credentials: Credentials) => Promise<{ error: Error | null }>;
  signUp?: (
    credentials: Credentials,
  ) => Promise<{ data: { session: { access_token: string } | null }; error: Error | null }>;
  signOut?: () => Promise<{ error: Error | null }>;
}

function stubClient(auth: AuthStub): SupabaseClientStub {
  return { auth } as unknown as SupabaseClientStub;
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
    request: request ?? new Request("http://localhost/api/auth", { method: "POST", body }),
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

function expectNoSensitiveData(spies: ConsoleSpy[]): void {
  const output = spies.flatMap((spy) => logLines(spy)).join("\n");

  expect(output).not.toContain(EMAIL);
  expect(output).not.toContain(PASSWORD);
  expect(output).not.toContain('"email"');
  expect(output).not.toContain('"password"');
}

describe("auth API routes", () => {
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

  describe("POST /api/auth/signin", () => {
    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signIn(createContext({ logger, request }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/auth/signin?error=${encodeURIComponent(AUTH_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "auth.invalid_form")).toMatchObject({ operation: "auth.signin" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signin" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects with the Polish validation error for missing credentials", async () => {
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signIn(createContext({ logger, form: {} }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/auth/signin?error=${encodeURIComponent(AUTH_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "auth.invalid_form")).toMatchObject({ operation: "auth.signin" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects to the dashboard and logs operation.completed on success", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubClient({ signInWithPassword: () => Promise.resolve({ error: null }) }),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signIn(createContext({ form: { email: EMAIL, password: PASSWORD }, logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/dashboard");
      const completed = findEntry(infoSpy, "operation.completed");
      expect(completed).toMatchObject({ operation: "auth.signin" });
      expect(typeof completed.durationMs).toBe("number");
      expect(logLines(warnSpy)).toHaveLength(0);
      expect(logLines(errorSpy)).toHaveLength(0);
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("logs auth.failed and redirects with the mapped Polish error", async () => {
      const authError = Object.assign(new Error("Invalid login credentials"), {
        code: "invalid_credentials",
        status: 400,
      });
      vi.mocked(createClient).mockReturnValue(
        stubClient({ signInWithPassword: () => Promise.resolve({ error: authError }) }),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signIn(createContext({ form: { email: EMAIL, password: PASSWORD }, logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/auth/signin?error=${encodeURIComponent(INVALID_CREDENTIALS_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "auth.failed")).toMatchObject({
        operation: "auth.signin",
        errorName: "Error",
        errorMessage: "Invalid login credentials",
        errorCode: "invalid_credentials",
        errorStatus: 400,
      });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signin" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("logs auth.unavailable when Supabase is not configured", async () => {
      vi.mocked(createClient).mockReturnValue(null);

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signIn(createContext({ form: { email: EMAIL, password: PASSWORD }, logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/auth/signin?error=${encodeURIComponent(NOT_CONFIGURED_MESSAGE)}`);
      expect(findEntry(warnSpy, "auth.unavailable")).toMatchObject({ operation: "auth.signin" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signin" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });
  });

  describe("POST /api/auth/signup", () => {
    it("redirects with the Polish validation error for a non-form body", async () => {
      const request = new Request("http://localhost/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signUp(createContext({ logger, request }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/auth/signup?error=${encodeURIComponent(AUTH_INVALID_FORM_MESSAGE)}`,
      );
      expect(findEntry(warnSpy, "auth.invalid_form")).toMatchObject({ operation: "auth.signup" });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signup" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects to the dashboard when a session exists", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubClient({
          signUp: () => Promise.resolve({ data: { session: { access_token: "session-token" } }, error: null }),
        }),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signUp(createContext({ form: { email: EMAIL, password: PASSWORD }, logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/dashboard");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signup" });
      expect(logLines(infoSpy).join("\n")).not.toContain("session-token");
      expect(logLines(warnSpy)).toHaveLength(0);
      expect(logLines(errorSpy)).toHaveLength(0);
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects to signin with an info message when no session exists", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubClient({
          signUp: () => Promise.resolve({ data: { session: null }, error: null }),
        }),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signUp(createContext({ form: { email: EMAIL, password: PASSWORD }, logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/auth/signin?info=confirm-email");
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signup" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("logs auth.failed and redirects with the mapped Polish error", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubClient({
          signUp: () => Promise.resolve({ data: { session: null }, error: new Error("User already registered") }),
        }),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signUp(createContext({ form: { email: EMAIL, password: PASSWORD }, logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/auth/signup?error=${encodeURIComponent(EMAIL_EXISTS_MESSAGE)}`);
      expect(findEntry(warnSpy, "auth.failed")).toMatchObject({
        operation: "auth.signup",
        errorName: "Error",
        errorMessage: "User already registered",
      });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signup" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });
  });

  describe("POST /api/auth/signout", () => {
    it("redirects home and logs operation.completed on success", async () => {
      vi.mocked(createClient).mockReturnValue(stubClient({ signOut: () => Promise.resolve({ error: null }) }));

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signOut(createContext({ logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe("/");
      const completed = findEntry(infoSpy, "operation.completed");
      expect(completed).toMatchObject({ operation: "auth.signout" });
      expect(typeof completed.durationMs).toBe("number");
      expect(logLines(warnSpy)).toHaveLength(0);
      expect(logLines(errorSpy)).toHaveLength(0);
    });

    it("redirects anonymous users to signin with the Polish fallback on signOut error", async () => {
      vi.mocked(createClient).mockReturnValue(
        stubClient({ signOut: () => Promise.resolve({ error: new Error("Network failure") }) }),
      );

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signOut(createContext({ logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/auth/signin?error=${encodeURIComponent(GENERIC_ERROR_MESSAGE)}`);
      expect(findEntry(errorSpy, "auth.signout_failed")).toMatchObject({
        operation: "auth.signout",
        errorName: "Error",
        errorMessage: "Network failure",
      });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signout" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("redirects signed-in users to the dashboard with the mapped Polish error on signOut error", async () => {
      const authError = Object.assign(new Error("Session not found"), { code: "session_not_found" });
      vi.mocked(createClient).mockReturnValue(stubClient({ signOut: () => Promise.resolve({ error: authError }) }));

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signOut(createContext({ logger, user: { id: "user-1", email: EMAIL } }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(
        `/dashboard?error=${encodeURIComponent(AUTH_SIGNOUT_FAILED_MESSAGE)}`,
      );
      expect(findEntry(errorSpy, "auth.signout_failed")).toMatchObject({
        operation: "auth.signout",
        errorName: "Error",
        errorMessage: "Session not found",
        errorCode: "session_not_found",
      });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signout" });
      expectNoSensitiveData([infoSpy, warnSpy, errorSpy]);
    });

    it("logs auth.signout_failed and redirects to signin when Supabase is not configured", async () => {
      vi.mocked(createClient).mockReturnValue(null);

      const logger = createLogger({ requestId: REQUEST_ID });
      const response = await signOut(createContext({ logger }));

      expect(response.status).toBe(302);
      expect(response.headers.get("Location")).toBe(`/auth/signin?error=${encodeURIComponent(NOT_CONFIGURED_MESSAGE)}`);
      expect(findEntry(errorSpy, "auth.signout_failed")).toMatchObject({
        operation: "auth.signout",
        errorMessage: NOT_CONFIGURED_MESSAGE,
      });
      expect(findEntry(infoSpy, "operation.completed")).toMatchObject({ operation: "auth.signout" });
    });
  });
});
