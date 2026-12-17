import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import {
  createLogger,
  elapsedMs,
  finalizeResponse,
  getRequestLogger,
  newRequestId,
  sanitizeFields,
  serializeError,
  withOperation,
  type Logger,
  type LogValue,
} from "@/lib/observability";

const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const REGISTRATION = "WX 1234A";
const DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const EMAIL = "owner@example.com";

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

function lastEntry(spy: MockInstance<typeof console.info>): Record<string, unknown> {
  const line: unknown = spy.mock.calls.at(-1)?.[0];

  if (line === undefined) {
    throw new Error("Expected at least one log entry");
  }

  return parseLogLine(line);
}

function createClock(start: number, end: number): () => number {
  let calls = 0;

  return () => {
    calls += 1;
    return calls === 1 ? start : end;
  };
}

describe("createLogger", () => {
  let infoSpy: MockInstance<typeof console.info>;
  let warnSpy: MockInstance<typeof console.warn>;
  let errorSpy: MockInstance<typeof console.error>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes one JSON line with timestamp, level, event and context", () => {
    const logger = createLogger({ requestId: "req-1", cfRay: "ray-1", userId: "user-1" });

    logger.info("http.request", { method: "GET", path: "/", status: 200, durationMs: 12.3, outcome: "ok" });

    expect(infoSpy).toHaveBeenCalledTimes(1);
    const entry = lastEntry(infoSpy);
    expect(entry).toMatchObject({
      level: "info",
      event: "http.request",
      requestId: "req-1",
      cfRay: "ray-1",
      userId: "user-1",
      method: "GET",
      path: "/",
      status: 200,
      durationMs: 12.3,
      outcome: "ok",
    });
    expect(typeof entry.ts).toBe("string");
    expect(new Date(String(entry.ts)).toISOString()).toBe(entry.ts);
  });

  it("routes each level to its console method", () => {
    const logger = createLogger({ requestId: "req-levels" });

    logger.info("test.info");
    logger.warn("test.warn");
    logger.error("test.error");

    expect(infoSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(lastEntry(infoSpy).level).toBe("info");
    expect(lastEntry(warnSpy).level).toBe("warn");
    expect(lastEntry(errorSpy).level).toBe("error");
  });

  it("removes sensitive fields from log entries", () => {
    const logger = createLogger({ requestId: "req-pii" });

    logger.warn("auth.failed", { email: "user@example.com", password: "secret", errorMessage: "invalid credentials" });

    const entry = lastEntry(warnSpy);
    expect(entry).not.toHaveProperty("email");
    expect(entry).not.toHaveProperty("password");
    expect(entry.errorMessage).toBe("invalid credentials");
  });

  it("keeps the log envelope authoritative over caller fields", () => {
    const logger = createLogger({ requestId: "req-envelope", userId: "user-envelope" });

    logger.info("safe.event", {
      level: "error",
      event: "spoofed.event",
      requestId: "spoofed-request",
      userId: "spoofed-user",
      ts: "spoofed-ts",
    });

    const entry = lastEntry(infoSpy);
    expect(entry).toMatchObject({
      level: "info",
      event: "safe.event",
      requestId: "req-envelope",
      userId: "user-envelope",
    });
    expect(entry.ts).not.toBe("spoofed-ts");
  });

  it("logs PII in safe field names untouched apart from email redaction", () => {
    const logger = createLogger({ requestId: "req-pii-safe-names" });
    const pii = `${FULL_NAME} ${PHONE} ${REGISTRATION} ${DESCRIPTION}`;

    logger.error("records.failed", {
      errorMessage: pii,
      message: pii,
      details: pii,
      errorDetails: pii,
      hint: pii,
    });

    const entry = lastEntry(errorSpy);
    expect(entry.errorMessage).toBe(pii);
    expect(entry.message).toBe(pii);
    expect(entry.details).toBe(pii);
    expect(entry.errorDetails).toBe(pii);
    expect(entry.hint).toBe(pii);

    logger.error("records.failed", { errorMessage: `${pii} ${EMAIL}` });

    expect(lastEntry(errorSpy).errorMessage).toBe(`${pii} [redacted-email]`);
  });

  it("does not sanitize nested objects recursively", () => {
    const logger = createLogger({ requestId: "req-nested" });
    const nested = {
      email: EMAIL,
      password: "secret",
      full_name: FULL_NAME,
      phone: PHONE,
      details: { registration: REGISTRATION },
    };

    logger.warn("records.failed", { context: nested as unknown as LogValue });

    expect(lastEntry(warnSpy).context).toEqual(nested);
  });

  it("does not redact the event name", () => {
    const logger = createLogger({ requestId: "req-event" });
    const event = `records.event.${EMAIL}.${FULL_NAME}`;

    logger.info(event);

    expect(lastEntry(infoSpy).event).toBe(event);
  });

  it("emits only envelope and provided fields", () => {
    const fullLogger = createLogger({ requestId: "req-keys", cfRay: "ray-1", userId: "user-1" });

    fullLogger.info("safe.event", { operation: "records.home.data", skipped: undefined });

    expect(Object.keys(lastEntry(infoSpy)).sort()).toEqual([
      "cfRay",
      "event",
      "level",
      "operation",
      "requestId",
      "ts",
      "userId",
    ]);

    const minimalLogger = createLogger({ requestId: "req-min" });

    minimalLogger.info("safe.event", { operation: "records.client.create", errorCode: "23505" });

    expect(Object.keys(lastEntry(infoSpy)).sort()).toEqual([
      "errorCode",
      "event",
      "level",
      "operation",
      "requestId",
      "ts",
    ]);
  });
});

describe("sanitizeFields", () => {
  it("drops denylisted and undefined fields while keeping primitives", () => {
    expect(
      sanitizeFields({
        email: "user@example.com",
        password: "secret",
        token: "token",
        accessToken: "access-token",
        refresh_token: "refresh-token",
        "x-api-key": "api-key",
        session: "session",
        userEmail: "user@example.com",
        cookie: "session",
        authorization: "Bearer token",
        body: "payload",
        query: "?x=1",
        secret: "value",
        apikey: "key",
        key: "value",
        method: "GET",
        status: 200,
        cached: false,
        reason: null,
        missing: undefined,
      }),
    ).toEqual({ method: "GET", status: 200, cached: false, reason: null });
  });

  it("matches denylisted keys case-insensitively", () => {
    expect(sanitizeFields({ Email: "user@example.com", APIKEY: "secret" })).toEqual({});
  });

  it("redacts emails, JWTs and Bearer tokens inside string values", () => {
    const sanitized = sanitizeFields({
      errorMessage:
        "duplicate key (user@example.com) with Bearer abc.def and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature",
    });

    expect(sanitized.errorMessage).toContain("[redacted-email]");
    expect(sanitized.errorMessage).toContain("Bearer [redacted-token]");
    expect(sanitized.errorMessage).toContain("[redacted-token]");
    expect(sanitized.errorMessage).not.toContain("user@example.com");
    expect(sanitized.errorMessage).not.toContain("abc.def");
    expect(sanitized.errorMessage).not.toContain("eyJhbGciOiJIUzI1NiJ9");
  });

  it("truncates strings to 512 characters", () => {
    const sanitized = sanitizeFields({ message: "x".repeat(600), exact: "x".repeat(512) });

    expect(String(sanitized.message)).toHaveLength(512);
    expect(String(sanitized.exact)).toHaveLength(512);
  });

  it("leaves PII in safe field names untouched and redacts only emails", () => {
    const pii = `${FULL_NAME} ${PHONE} ${REGISTRATION} ${DESCRIPTION}`;
    const fields = {
      errorMessage: pii,
      message: pii,
      details: pii,
      errorDetails: pii,
      hint: pii,
    };

    expect(sanitizeFields(fields)).toEqual(fields);
    expect(sanitizeFields({ errorMessage: `${pii} ${EMAIL}` })).toEqual({
      errorMessage: `${pii} [redacted-email]`,
    });
  });

  it("does not sanitize nested objects or arrays", () => {
    const nested = {
      email: EMAIL,
      password: "secret",
      full_name: FULL_NAME,
      tags: [EMAIL, PHONE],
    };
    const sanitized = sanitizeFields({ context: nested as unknown as LogValue });

    expect(sanitized.context).toBe(nested);
    expect(sanitized).toEqual({ context: nested });
  });
});

describe("serializeError", () => {
  it("serializes an Error name and message without the stack", () => {
    const serialized = serializeError(new Error("boom"));

    expect(serialized).toEqual({ errorName: "Error", errorMessage: "boom" });
    expect(serialized).not.toHaveProperty("stack");
  });

  it("serializes an Error with code and status", () => {
    const error = Object.assign(new Error("rate limited"), { code: "rate_limit", status: 429 });

    expect(serializeError(error)).toEqual({
      errorName: "Error",
      errorMessage: "rate limited",
      errorCode: "rate_limit",
      errorStatus: 429,
    });
  });

  it("serializes plain objects with code and status", () => {
    expect(serializeError({ code: "auth_error", status: 400 })).toEqual({
      errorName: "Error",
      errorMessage: "Unknown error",
      errorCode: "auth_error",
      errorStatus: 400,
    });
  });

  it("serializes values that are not errors", () => {
    expect(serializeError("boom")).toEqual({ errorName: "string", errorMessage: "boom" });
  });

  it("keeps raw PII in errorMessage and drops stack, details and hint", () => {
    const message = `${FULL_NAME} ${PHONE} ${REGISTRATION} ${DESCRIPTION}`;
    const error = Object.assign(new Error(message), {
      stack: `Error: ${message}\n    at secret`,
      details: `details ${REGISTRATION}`,
      hint: `hint ${PHONE}`,
      code: "P0001",
      status: 400,
    });

    expect(serializeError(error)).toEqual({
      errorName: "Error",
      errorMessage: message,
      errorCode: "P0001",
      errorStatus: 400,
    });
    expect(serializeError({ message, details: DESCRIPTION, hint: REGISTRATION })).toEqual({
      errorName: "Error",
      errorMessage: message,
    });
  });
});

describe("elapsedMs", () => {
  it("returns milliseconds rounded to one decimal place", () => {
    expect(elapsedMs(1_000, 1_123.44)).toBe(123.4);
    expect(elapsedMs(1_000, 1_123.46)).toBe(123.5);
    expect(elapsedMs(5, 5)).toBe(0);
  });
});

describe("newRequestId", () => {
  it("creates a UUID", () => {
    expect(newRequestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("finalizeResponse", () => {
  it("adds request headers while keeping status, statusText and body", async () => {
    const response = new Response("hello", { status: 201, statusText: "Created" });

    const finalized = finalizeResponse(response, { requestId: "req-final", durationMs: 12.3 });

    expect(finalized.status).toBe(201);
    expect(finalized.statusText).toBe("Created");
    expect(finalized.headers.get("X-Request-Id")).toBe("req-final");
    expect(finalized.headers.get("Server-Timing")).toBe("app;dur=12.3");
    await expect(finalized.text()).resolves.toBe("hello");
  });

  it("appends to an existing Server-Timing header", () => {
    const response = new Response(null, { headers: { "Server-Timing": "db;dur=5" } });

    const finalized = finalizeResponse(response, { requestId: "req-timing", durationMs: 7 });

    expect(finalized.headers.get("Server-Timing")).toBe("db;dur=5, app;dur=7");
  });

  it("replaces an existing app metric in Server-Timing without duplicating it", () => {
    const response = new Response(null, { headers: { "Server-Timing": "db;dur=5, app;dur=10" } });

    const finalized = finalizeResponse(response, { requestId: "req-timing", durationMs: 7 });

    expect(finalized.headers.get("Server-Timing")).toBe("db;dur=5, app;dur=7");
  });

  it("returns a null body for 204 and 304 responses", () => {
    const noContent = new Response(null, { status: 204 });
    const notModified = new Response(null, { status: 304 });

    expect(finalizeResponse(noContent, { requestId: "req-204", durationMs: 1 }).body).toBeNull();
    expect(finalizeResponse(notModified, { requestId: "req-304", durationMs: 1 }).body).toBeNull();
  });

  it("preserves multiple Set-Cookie headers", () => {
    const response = new Response(null, { status: 302 });
    response.headers.append("Set-Cookie", "a=1; Path=/");
    response.headers.append("Set-Cookie", "b=2; Path=/");

    const finalized = finalizeResponse(response, { requestId: "req-cookie", durationMs: 1 });

    expect(finalized.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"]);
  });
});

describe("getRequestLogger", () => {
  let infoSpy: MockInstance<typeof console.info>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the logger stored in locals", () => {
    const logger: Logger = createLogger({ requestId: "req-provided" });

    expect(getRequestLogger({ logger })).toBe(logger);
  });

  it("falls back to the request id stored in locals", () => {
    getRequestLogger({ requestId: "req-fallback" }).info("test.event");

    expect(lastEntry(infoSpy).requestId).toBe("req-fallback");
  });

  it("generates a request id when locals has none", () => {
    getRequestLogger({}).info("test.event");

    expect(lastEntry(infoSpy).requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe("withOperation", () => {
  let infoSpy: MockInstance<typeof console.info>;
  let warnSpy: MockInstance<typeof console.warn>;
  let errorSpy: MockInstance<typeof console.error>;

  beforeEach(() => {
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs operation.completed on success and returns the result", async () => {
    const logger = createLogger({ requestId: "req-op" });

    const result = await withOperation(logger, { name: "auth.signin", now: createClock(1_000, 1_025) }, () =>
      Promise.resolve("session"),
    );

    expect(result).toBe("session");
    expect(lastEntry(infoSpy)).toMatchObject({
      event: "operation.completed",
      operation: "auth.signin",
      durationMs: 25,
    });
    expect(lastEntry(infoSpy)).not.toHaveProperty("result");
  });

  it("logs operation.slow when the budget is exceeded", async () => {
    const logger = createLogger({ requestId: "req-op-slow" });

    await withOperation(logger, { name: "ai.search", budgetMs: 50, now: createClock(1_000, 1_100) }, () =>
      Promise.resolve(undefined),
    );

    expect(infoSpy).not.toHaveBeenCalled();
    expect(lastEntry(warnSpy)).toMatchObject({
      event: "operation.slow",
      operation: "ai.search",
      durationMs: 100,
      budgetMs: 50,
    });
  });

  it("does not treat a duration equal to the budget as slow", async () => {
    const logger = createLogger({ requestId: "req-op-budget" });

    await withOperation(logger, { name: "auth.signin", budgetMs: 25, now: createClock(1_000, 1_025) }, () =>
      Promise.resolve(undefined),
    );

    expect(lastEntry(infoSpy).event).toBe("operation.completed");
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("logs operation.failed and rethrows the error", async () => {
    const logger = createLogger({ requestId: "req-op-fail" });
    const failure = new Error("boom");

    await expect(
      withOperation(logger, { name: "auth.signin", now: createClock(1_000, 1_005) }, () => Promise.reject(failure)),
    ).rejects.toBe(failure);

    expect(infoSpy).not.toHaveBeenCalled();
    expect(lastEntry(errorSpy)).toMatchObject({
      event: "operation.failed",
      operation: "auth.signin",
      durationMs: 5,
      errorName: "Error",
      errorMessage: "boom",
    });
    expect(lastEntry(errorSpy)).not.toHaveProperty("stack");
  });

  it("logs operation.failed with the raw PII errorMessage from the exception", async () => {
    const logger = createLogger({ requestId: "req-op-pii" });
    const message = `${FULL_NAME} ${PHONE}`;
    const failure = Object.assign(new Error(message), {
      stack: `Error: ${message}\n    at secret`,
      details: REGISTRATION,
      hint: DESCRIPTION,
    });

    await expect(
      withOperation(logger, { name: "records.client.create", now: createClock(1_000, 1_005) }, () =>
        Promise.reject(failure),
      ),
    ).rejects.toBe(failure);

    const entry = lastEntry(errorSpy);
    expect(entry).toMatchObject({
      level: "error",
      event: "operation.failed",
      requestId: "req-op-pii",
      operation: "records.client.create",
      durationMs: 5,
      errorName: "Error",
      errorMessage: message,
    });
    expect(Object.keys(entry).sort()).toEqual([
      "durationMs",
      "errorMessage",
      "errorName",
      "event",
      "level",
      "operation",
      "requestId",
      "ts",
    ]);
  });
});
