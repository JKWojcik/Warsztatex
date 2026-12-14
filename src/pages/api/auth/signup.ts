import type { APIRoute } from "astro";
import { AUTH_INVALID_FORM_MESSAGE, AUTH_NOT_CONFIGURED_MESSAGE, mapAuthError } from "@/lib/auth-errors";
import { getRequestLogger, serializeError, withOperation } from "@/lib/observability";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "auth.signup" }, async () => {
    let form: FormData;
    try {
      form = await context.request.formData();
    } catch {
      logger.warn("auth.invalid_form", { operation: "auth.signup" });
      return context.redirect(`/auth/signup?error=${encodeURIComponent(AUTH_INVALID_FORM_MESSAGE)}`);
    }

    const email = form.get("email");
    const password = form.get("password");

    if (typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) {
      logger.warn("auth.invalid_form", { operation: "auth.signup" });
      return context.redirect(`/auth/signup?error=${encodeURIComponent(AUTH_INVALID_FORM_MESSAGE)}`);
    }

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("auth.unavailable", { operation: "auth.signup" });
      return context.redirect(`/auth/signup?error=${encodeURIComponent(AUTH_NOT_CONFIGURED_MESSAGE)}`);
    }

    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });

    if (error) {
      logger.warn("auth.failed", { operation: "auth.signup", ...serializeError(error) });
      return context.redirect(`/auth/signup?error=${encodeURIComponent(mapAuthError(error))}`);
    }

    return context.redirect(data.session ? "/dashboard" : "/auth/signin?info=confirm-email");
  });
};
