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

  const redirectWithError = (message: string, includeReturn: boolean) => {
    const returnQuery = includeReturn ? "return=vehicle&" : "";

    return context.redirect(`/clients/new?${returnQuery}error=${encodeURIComponent(message)}`);
  };

  return withOperation(logger, { name: "records.client.create" }, async () => {
    if (!context.locals.user) {
      return context.redirect("/auth/signin");
    }

    let form: FormData;
    try {
      form = await context.request.formData();
    } catch {
      logger.warn("records.invalid_form", { operation: "records.client.create" });
      return redirectWithError(RECORD_INVALID_FORM_MESSAGE, false);
    }

    const returnToVehicle = form.get("return") === "vehicle";
    const parsed = parseClientForm(form);
    if (!parsed.ok) {
      logger.warn("records.invalid_form", { operation: "records.client.create" });
      return redirectWithError(parsed.error, returnToVehicle);
    }

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("records.unavailable", { operation: "records.client.create" });
      return redirectWithError(RECORDS_NOT_CONFIGURED_MESSAGE, returnToVehicle);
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
      return redirectWithError(mapRecordError(error, "client"), returnToVehicle);
    }

    if (returnToVehicle) {
      return context.redirect(`/vehicles/new?client=${data.id}&info=client-created`);
    }

    return context.redirect(`/clients/${data.id}?info=created`);
  });
};
