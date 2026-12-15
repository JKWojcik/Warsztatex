import type { APIRoute } from "astro";
import { getRequestLogger, withOperation } from "@/lib/observability";
import {
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  isUuid,
  mapRecordError,
  parseVehicleForm,
  readRecordErrorCode,
} from "@/lib/records";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  const redirectWithError = (message: string, clientId?: string) => {
    const clientQuery = clientId ? `client=${encodeURIComponent(clientId)}&` : "";

    return context.redirect(`/vehicles/new?${clientQuery}error=${encodeURIComponent(message)}`);
  };

  return withOperation(logger, { name: "records.vehicle.create" }, async () => {
    if (!context.locals.user) {
      return context.redirect("/auth/signin");
    }

    let form: FormData;
    try {
      form = await context.request.formData();
    } catch {
      logger.warn("records.invalid_form", { operation: "records.vehicle.create" });
      return redirectWithError(RECORD_INVALID_FORM_MESSAGE);
    }

    const parsed = parseVehicleForm(form);
    if (!parsed.ok) {
      logger.warn("records.invalid_form", { operation: "records.vehicle.create" });
      const rawClientId = form.get("client_id");
      const clientId = typeof rawClientId === "string" && isUuid(rawClientId) ? rawClientId : undefined;
      return redirectWithError(parsed.error, clientId);
    }

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("records.unavailable", { operation: "records.vehicle.create" });
      return redirectWithError(RECORDS_NOT_CONFIGURED_MESSAGE, parsed.value.clientId);
    }

    const { data, error } = await supabase
      .from("vehicles")
      .insert({
        client_id: parsed.value.clientId,
        make: parsed.value.make,
        model: parsed.value.model,
        registration_number: parsed.value.registrationNumber,
      })
      .select("client_id")
      .single();

    if (error) {
      const errorCode = readRecordErrorCode(error) ?? undefined;
      const logEntry = { operation: "records.vehicle.create", errorCode };

      if (errorCode === "23505") {
        logger.warn("records.vehicle_failed", logEntry);
      } else {
        logger.error("records.vehicle_failed", logEntry);
      }

      return redirectWithError(mapRecordError(error, "vehicle"), parsed.value.clientId);
    }

    return context.redirect(`/clients/${data.client_id}?info=vehicle-created`);
  });
};
