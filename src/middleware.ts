import { defineMiddleware } from "astro:middleware";
import {
  createLogger,
  elapsedMs,
  finalizeResponse,
  newRequestId,
  serializeError,
  type Logger,
} from "@/lib/observability";
import { createClient } from "@/lib/supabase";

const PROTECTED_ROUTES = [
  "/dashboard",
  "/ask",
  "/api/clients",
  "/api/vehicles",
  "/api/services",
  "/api/ai",
  "/clients",
  "/vehicles",
  "/services",
];
const AUTH_ROUTE_PREFIX = "/auth/";
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

type RequestOutcome = "ok" | "redirect" | "client_error" | "error";

interface RequestCompletion {
  logger: Logger;
  requestId: string;
  method: string;
  path: string;
  startedAt: number;
}

function classifyOutcome(status: number): RequestOutcome {
  if (status >= 500) {
    return "error";
  }
  if (status >= 400) {
    return "client_error";
  }
  if (status >= 300) {
    return "redirect";
  }
  return "ok";
}

function completeRequest(response: Response, completion: RequestCompletion): Response {
  const durationMs = elapsedMs(completion.startedAt);

  completion.logger.info("http.request", {
    method: completion.method,
    path: completion.path,
    status: response.status,
    durationMs,
    outcome: classifyOutcome(response.status),
  });

  return finalizeResponse(response, { requestId: completion.requestId, durationMs });
}

function isSameOriginRequest(request: Request, url: URL): boolean {
  const origin = request.headers.get("origin");

  if (origin) {
    try {
      return new URL(origin).origin === url.origin;
    } catch {
      return false;
    }
  }

  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite) {
    return fetchSite === "same-origin" || fetchSite === "none";
  }

  return true;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const requestId = (context.locals.requestId ??= newRequestId());
  const startedAt = (context.locals.requestStartedAt ??= performance.now());
  const method = context.request.method;
  const path = context.url.pathname;
  const cfRay = context.request.headers.get("cf-ray");
  const initialLogger = createLogger({ requestId, cfRay, userId: undefined });
  context.locals.logger = initialLogger;

  if (UNSAFE_METHODS.has(method.toUpperCase()) && !isSameOriginRequest(context.request, context.url)) {
    return completeRequest(new Response("Nieprawidłowe żądanie.", { status: 403 }), {
      logger: initialLogger,
      requestId,
      method,
      path,
      startedAt,
    });
  }

  try {
    const supabase = createClient(context.request.headers, context.cookies);

    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      context.locals.user = user ?? null;
    } else {
      context.locals.user = null;
    }

    const logger = createLogger({
      requestId,
      cfRay,
      userId: context.locals.user?.id,
    });
    context.locals.logger = logger;

    if (path.startsWith(AUTH_ROUTE_PREFIX) && context.locals.user && !context.locals.requestFailed) {
      return completeRequest(context.redirect("/dashboard"), { logger, requestId, method, path, startedAt });
    }

    if (
      PROTECTED_ROUTES.some((route) => path.startsWith(route)) &&
      !context.locals.user &&
      !context.locals.requestFailed
    ) {
      return completeRequest(context.redirect("/auth/signin"), { logger, requestId, method, path, startedAt });
    }

    return completeRequest(await next(), { logger, requestId, method, path, startedAt });
  } catch (error) {
    context.locals.requestFailed = true;
    const logger =
      context.locals.logger ??
      createLogger({
        requestId,
        cfRay: context.request.headers.get("cf-ray"),
        userId: context.locals.user?.id,
      });

    logger.error("http.request.failed", {
      method,
      path,
      status: 500,
      durationMs: elapsedMs(startedAt),
      ...serializeError(error),
    });

    throw error;
  }
});
