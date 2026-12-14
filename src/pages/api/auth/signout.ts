import type { APIRoute } from "astro";
import { AUTH_NOT_CONFIGURED_MESSAGE, AUTH_SIGNOUT_FAILED_MESSAGE, mapAuthError } from "@/lib/auth-errors";
import { getRequestLogger, serializeError, withOperation } from "@/lib/observability";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "auth.signout" }, async () => {
    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.error("auth.signout_failed", {
        operation: "auth.signout",
        errorMessage: AUTH_NOT_CONFIGURED_MESSAGE,
      });
      return context.redirect(`/auth/signin?error=${encodeURIComponent(AUTH_NOT_CONFIGURED_MESSAGE)}`);
    }

    const { error } = await supabase.auth.signOut();

    if (error) {
      logger.error("auth.signout_failed", { operation: "auth.signout", ...serializeError(error) });
      const message = context.locals.user ? AUTH_SIGNOUT_FAILED_MESSAGE : mapAuthError(error);
      const target = context.locals.user ? "/dashboard" : "/auth/signin";
      return context.redirect(`${target}?error=${encodeURIComponent(message)}`);
    }

    return context.redirect("/");
  });
};
