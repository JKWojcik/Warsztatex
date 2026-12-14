import type { APIRoute } from "astro";
import { getRequestLogger, serializeError, withOperation } from "@/lib/observability";
import { createClient } from "@/lib/supabase";

const NOT_CONFIGURED_MESSAGE = "Supabase is not configured";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "auth.signout" }, async () => {
    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.error("auth.signout_failed", {
        operation: "auth.signout",
        errorMessage: NOT_CONFIGURED_MESSAGE,
      });
      return context.redirect(`/auth/signin?error=${encodeURIComponent(NOT_CONFIGURED_MESSAGE)}`);
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      logger.error("auth.signout_failed", { operation: "auth.signout", ...serializeError(error) });
      return context.redirect(`/auth/signin?error=${encodeURIComponent(error.message)}`);
    }

    return context.redirect("/");
  });
};
