import type { APIRoute } from "astro";
import { AUTH_NOT_CONFIGURED_MESSAGE, mapAuthError } from "@/lib/auth-errors";
import { getRequestLogger, serializeError, withOperation } from "@/lib/observability";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "auth.signup" }, async () => {
    const form = await context.request.formData();
    const email = form.get("email") as string;
    const password = form.get("password") as string;

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("auth.unavailable", { operation: "auth.signup" });
      return context.redirect(`/auth/signup?error=${encodeURIComponent(AUTH_NOT_CONFIGURED_MESSAGE)}`);
    }

    const { data, error } = await supabase.auth.signUp({ email, password });

    if (error) {
      logger.warn("auth.failed", { operation: "auth.signup", ...serializeError(error) });
      return context.redirect(`/auth/signup?error=${encodeURIComponent(mapAuthError(error))}`);
    }

    return context.redirect(data.session ? "/dashboard" : "/auth/signin?info=confirm-email");
  });
};
