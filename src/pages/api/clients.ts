import type { APIRoute } from "astro";
import { getRequestLogger, withOperation } from "@/lib/observability";
import {
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  mapRecordError,
  parseClientForm,
  readRecordErrorCode,
} from "@/lib/records";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "records.client.create" }, async () => {
    if (!context.locals.user) {
      return context.redirect("/auth/signin");
    }

    let form: FormData;
    try {
      form = await context.request.formData();
    } catch {
      logger.warn("records.invalid_form", { operation: "records.client.create" });
      return context.redirect(`/clients/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
    }

    const parsed = parseClientForm(form);
    if (!parsed.ok) {
      logger.warn("records.invalid_form", { operation: "records.client.create" });
      return context.redirect(`/clients/new?error=${encodeURIComponent(parsed.error)}`);
    }

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("records.unavailable", { operation: "records.client.create" });
      return context.redirect(`/clients/new?error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`);
    }

    const { data, error } = await supabase
      .from("clients")
      .insert({ full_name: parsed.value.fullName, phone: parsed.value.phone })
      .select("id")
      .single();

    if (error) {
      logger.error("records.client_failed", {
        operation: "records.client.create",
        errorCode: readRecordErrorCode(error) ?? undefined,
      });
      return context.redirect(`/clients/new?error=${encodeURIComponent(mapRecordError(error, "client"))}`);
    }

    if (form.get("return") === "vehicle") {
      return context.redirect(`/vehicles/new?client=${data.id}&info=client-created`);
    }

    return context.redirect(`/clients/${data.id}?info=created`);
  });
};
