import type { APIRoute } from "astro";
import { getRequestLogger, withOperation } from "@/lib/observability";
import {
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  mapRecordError,
  parseVehicleForm,
  readRecordErrorCode,
} from "@/lib/records";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  return withOperation(logger, { name: "records.vehicle.create" }, async () => {
    if (!context.locals.user) {
      return context.redirect("/auth/signin");
    }

    let form: FormData;
    try {
      form = await context.request.formData();
    } catch {
      logger.warn("records.invalid_form", { operation: "records.vehicle.create" });
      return context.redirect(`/vehicles/new?error=${encodeURIComponent(RECORD_INVALID_FORM_MESSAGE)}`);
    }

    const parsed = parseVehicleForm(form);
    if (!parsed.ok) {
      logger.warn("records.invalid_form", { operation: "records.vehicle.create" });
      return context.redirect(`/vehicles/new?error=${encodeURIComponent(parsed.error)}`);
    }

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("records.unavailable", { operation: "records.vehicle.create" });
      return context.redirect(`/vehicles/new?error=${encodeURIComponent(RECORDS_NOT_CONFIGURED_MESSAGE)}`);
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
      logger.error("records.vehicle_failed", {
        operation: "records.vehicle.create",
        errorCode: readRecordErrorCode(error) ?? undefined,
      });
      return context.redirect(`/vehicles/new?error=${encodeURIComponent(mapRecordError(error, "vehicle"))}`);
    }

    return context.redirect(`/clients/${data.client_id}?info=vehicle-created`);
  });
};
