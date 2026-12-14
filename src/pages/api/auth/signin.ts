import type { APIRoute } from "astro";
import { AUTH_NOT_CONFIGURED_MESSAGE, mapAuthError } from "@/lib/auth-errors";
import { getRequestLogger, serializeError, withOperation } from "@/lib/observability";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "auth.signin" }, async () => {
    const form = await context.request.formData();
    const email = form.get("email") as string;
    const password = form.get("password") as string;

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("auth.unavailable", { operation: "auth.signin" });
      return context.redirect(`/auth/signin?error=${encodeURIComponent(AUTH_NOT_CONFIGURED_MESSAGE)}`);
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      logger.warn("auth.failed", { operation: "auth.signin", ...serializeError(error) });
      return context.redirect(`/auth/signin?error=${encodeURIComponent(mapAuthError(error))}`);
    }

    return context.redirect("/dashboard");
  });
};
