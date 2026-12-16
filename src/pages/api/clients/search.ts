import type { APIRoute } from "astro";
import { getRequestLogger, withOperation } from "@/lib/observability";
import { CLIENT_SEARCH_LIMIT, clientSearchFilter, parseListQuery, readRecordErrorCode } from "@/lib/records";
import { createClient } from "@/lib/supabase";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export const GET: APIRoute = async (context) => {
  if (!context.locals.user) {
    return jsonResponse({ error: "Wymagane zalogowanie." }, 401);
  }

  const supabase = createClient(context.request.headers, context.cookies);

  if (!supabase) {
    return jsonResponse({ error: "Nie udało się pobrać klientów." }, 503);
  }

  const logger = getRequestLogger(context.locals);
  const parsed = parseListQuery(context.url.searchParams);

  if (!parsed.ok) {
    return jsonResponse({ error: parsed.error }, 400);
  }

  const result = await withOperation(logger, { name: "records.clients.search" }, async () => {
    let query = supabase.from("clients").select("id, full_name, phone");

    if (parsed.value) {
      query = query.or(clientSearchFilter(parsed.value));
    }

    const { data, error } = await query.order("full_name_sort").limit(CLIENT_SEARCH_LIMIT);

    if (error) {
      logger.error("records.clients_search_failed", {
        operation: "records.clients.search",
        errorCode: readRecordErrorCode(error) ?? undefined,
      });
      return { ok: false as const };
    }

    return { ok: true as const, clients: data };
  });

  if (!result.ok) {
    return jsonResponse({ error: "Nie udało się pobrać klientów." }, 500);
  }

  return jsonResponse({ clients: result.clients });
};
