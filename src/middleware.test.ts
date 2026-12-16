import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { createClient } from "@/lib/supabase";
import { onRequest } from "@/middleware";

vi.mock("@/lib/supabase", () => ({
  createClient: vi.fn(),
}));

type SupabaseClientStub = NonNullable<ReturnType<typeof createClient>>;
type ConsoleSpy = MockInstance<typeof console.info>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const CLIENT_ID = "123e4567-e89b-42d3-a456-426614174000";

const PROTECTED_PAGES = [
  "/clients",
  "/clients/new",
  `/clients/${CLIENT_ID}`,
  "/vehicles",
  "/vehicles/new",
  `/vehicles/${CLIENT_ID}`,
  "/services",
  "/services/new",
];

function createContext(path = "/dashboard", headers?: HeadersInit, method = "GET"): APIContext {
  const request = new Request(`http://localhost${path}`, { headers, method });

  return {
    request,
    url: new URL(request.url),
    locals: { user: null },
    cookies: {} as APIContext["cookies"],
    redirect: (location: string) => new Response(null, { status: 302, headers: { Location: location } }),
  } as unknown as APIContext;
}

function createClientStub(getUser: () => Promise<unknown>): SupabaseClientStub {
  return { auth: { getUser } } as unknown as SupabaseClientStub;
}

function parseLastEntry(spy: ConsoleSpy): Record<string, unknown> {
  const line: unknown = spy.mock.calls.at(-1)?.[0];

  if (typeof line !== "string") {
    throw new Error("Expected a string log line");
  }

  const parsed: unknown = JSON.parse(line);

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Expected a JSON object log entry");
  }

  return parsed as Record<string, unknown>;
}

describe("middleware", () => {
  let infoSpy: ConsoleSpy;
  let errorSpy: ConsoleSpy;

  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("redirects anonymous users from protected routes with observability headers", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/dashboard");
    const next = vi.fn(() => Promise.resolve(new Response("page")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/auth/signin");
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).not.toHaveBeenCalled();
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method: "GET",
      path: "/dashboard",
      status: 302,
      outcome: "redirect",
    });
  });

  it.each([
    { method: "GET", path: "/api/clients" },
    { method: "POST", path: "/api/clients" },
    { method: "GET", path: "/api/vehicles" },
    { method: "POST", path: "/api/vehicles" },
    { method: "POST", path: "/api/services" },
    { method: "GET", path: "/api/ai/ask" },
    { method: "POST", path: "/api/ai/ask" },
    { method: "POST", path: "/api/ai/transcribe" },
  ])("redirects anonymous $method requests to $path with observability headers", async ({ method, path }) => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext(path, undefined, method);
    const next = vi.fn(() => Promise.resolve(new Response("endpoint")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/auth/signin");
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).not.toHaveBeenCalled();
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method,
      path,
      status: 302,
      outcome: "redirect",
    });
  });

  it.each(PROTECTED_PAGES)("redirects anonymous GET %s with observability headers", async (path) => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext(path);
    const next = vi.fn(() => Promise.resolve(new Response("page")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/auth/signin");
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).not.toHaveBeenCalled();
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method: "GET",
      path,
      status: 302,
      outcome: "redirect",
    });
  });

  it.each(PROTECTED_PAGES)("passes authenticated GET %s through", async (path) => {
    vi.mocked(createClient).mockReturnValue(
      createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
    );

    const context = createContext(path);
    const next = vi.fn(() => Promise.resolve(new Response("page", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).toHaveBeenCalledTimes(1);
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method: "GET",
      path,
      status: 200,
      outcome: "ok",
    });
  });

  it.each(["/api/clients", "/api/vehicles", "/api/services", "/api/ai/ask", "/api/ai/transcribe"])(
    "passes authenticated requests to %s through",
    async (path) => {
      vi.mocked(createClient).mockReturnValue(
        createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
      );

      const context = createContext(path, undefined, "POST");
      const next = vi.fn(() => Promise.resolve(new Response("ok", { status: 200 })));
      const response = (await onRequest(context, next)) as Response;

      expect(response.status).toBe(200);
      expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
      expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
      expect(next).toHaveBeenCalledTimes(1);
      expect(parseLastEntry(infoSpy)).toMatchObject({
        event: "http.request",
        method: "POST",
        path,
        status: 200,
        outcome: "ok",
      });
    },
  );

  it("passes authenticated GET /api/ai/ask through", async () => {
    vi.mocked(createClient).mockReturnValue(
      createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
    );

    const context = createContext("/api/ai/ask");
    const next = vi.fn(() => Promise.resolve(new Response("ok", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).toHaveBeenCalledTimes(1);
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method: "GET",
      path: "/api/ai/ask",
      status: 200,
      outcome: "ok",
    });
  });

  it("redirects authenticated users from auth routes to the home page", async () => {
    vi.mocked(createClient).mockReturnValue(
      createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
    );

    const context = createContext("/auth/signin");
    const next = vi.fn(() => Promise.resolve(new Response("page")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/");
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).not.toHaveBeenCalled();
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method: "GET",
      path: "/auth/signin",
      status: 302,
      outcome: "redirect",
    });
  });

  it("redirects authenticated users from the signup screen to the home page", async () => {
    vi.mocked(createClient).mockReturnValue(
      createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
    );

    const context = createContext("/auth/signup");
    const next = vi.fn(() => Promise.resolve(new Response("page")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/");
    expect(next).not.toHaveBeenCalled();
  });

  it("passes anonymous GET / through as a public route", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/");
    const next = vi.fn(() => Promise.resolve(new Response("landing page", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(response.headers.get("Location")).toBeNull();
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not redirect anonymous GET /ask because /ask is no longer protected", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/ask");
    const next = vi.fn(() => Promise.resolve(new Response("Nie znaleziono strony", { status: 404 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(404);
    expect(response.headers.get("Location")).toBeNull();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("renders auth screens for anonymous users", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/auth/signin");
    const next = vi.fn(() => Promise.resolve(new Response("signin page", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not redirect a failed auth request while rendering the error page", async () => {
    vi.mocked(createClient).mockReturnValue(
      createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
    );

    const context = createContext("/auth/signin");
    context.locals.requestFailed = true;
    const next = vi.fn(() => Promise.resolve(new Response("error page", { status: 500 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(500);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("preserves multiple Set-Cookie headers and logs the authenticated user", async () => {
    vi.mocked(createClient).mockReturnValue(
      createClientStub(() => Promise.resolve({ data: { user: { id: "user-1" } } })),
    );

    const nextResponse = new Response("ok", { status: 200 });
    nextResponse.headers.append("Set-Cookie", "a=1; Path=/");
    nextResponse.headers.append("Set-Cookie", "b=2; Path=/");
    const context = createContext("/dashboard");
    const response = (await onRequest(
      context,
      vi.fn(() => Promise.resolve(nextResponse)),
    )) as Response;

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(response.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"]);
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      path: "/dashboard",
      status: 200,
      userId: "user-1",
      outcome: "ok",
    });
  });

  it("rejects a cross-site POST with a mismatched Origin", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/api/clients", { origin: "https://evil.example" }, "POST");
    const next = vi.fn(() => Promise.resolve(new Response("endpoint")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(403);
    expect(response.headers.get("X-Request-Id")).toMatch(UUID_PATTERN);
    expect(response.headers.get("Server-Timing")).toMatch(/^app;dur=[\d.]+$/);
    expect(next).not.toHaveBeenCalled();
    expect(parseLastEntry(infoSpy)).toMatchObject({
      event: "http.request",
      method: "POST",
      path: "/api/clients",
      status: 403,
      outcome: "client_error",
    });
  });

  it("rejects a cross-site POST reported by Sec-Fetch-Site", async () => {
    const context = createContext("/auth/signin", { "sec-fetch-site": "cross-site" }, "POST");
    const next = vi.fn(() => Promise.resolve(new Response("page")));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("allows a same-origin POST", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/auth/signin", { origin: "http://localhost" }, "POST");
    const next = vi.fn(() => Promise.resolve(new Response("page", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("allows a POST without Origin or Sec-Fetch-Site", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/auth/signin", undefined, "POST");
    const next = vi.fn(() => Promise.resolve(new Response("page", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("does not block cross-site GET requests", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/auth/signin", { origin: "https://evil.example" }, "GET");
    const next = vi.fn(() => Promise.resolve(new Response("page", { status: 200 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(200);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("logs failures with cfRay and rethrows", async () => {
    vi.mocked(createClient).mockReturnValue(createClientStub(() => Promise.reject(new Error("auth unavailable"))));

    const context = createContext("/dashboard", { "cf-ray": "ray-1" });
    const next = vi.fn(() => Promise.resolve(new Response("unreachable")));

    await expect(onRequest(context, next)).rejects.toThrow("auth unavailable");

    expect(context.locals.requestFailed).toBe(true);
    expect(next).not.toHaveBeenCalled();
    expect(parseLastEntry(errorSpy)).toMatchObject({
      event: "http.request.failed",
      path: "/dashboard",
      status: 500,
      cfRay: "ray-1",
      errorName: "Error",
      errorMessage: "auth unavailable",
    });
  });

  it("does not redirect a failed protected request while rendering the error page", async () => {
    vi.mocked(createClient).mockReturnValue(null);

    const context = createContext("/dashboard");
    context.locals.requestFailed = true;
    const next = vi.fn(() => Promise.resolve(new Response("error page", { status: 500 })));
    const response = (await onRequest(context, next)) as Response;

    expect(response.status).toBe(500);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
