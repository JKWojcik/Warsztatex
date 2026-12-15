import type { APIRoute } from "astro";
import { getRequestLogger, withOperation } from "@/lib/observability";
import {
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  isUuid,
  mapRecordError,
  parseServiceForm,
  readRecordErrorCode,
} from "@/lib/records";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const logger = getRequestLogger(context.locals);

  const redirectWithError = (message: string, vehicleId?: string) => {
    const vehicleQuery = vehicleId ? `vehicle=${encodeURIComponent(vehicleId)}&` : "";

    return context.redirect(`/services/new?${vehicleQuery}error=${encodeURIComponent(message)}`);
  };

  return withOperation(logger, { name: "records.service.create" }, async () => {
    if (!context.locals.user) {
      return context.redirect("/auth/signin");
    }

    let form: FormData;
    try {
      form = await context.request.formData();
    } catch {
      logger.warn("records.invalid_form", { operation: "records.service.create" });
      return redirectWithError(RECORD_INVALID_FORM_MESSAGE);
    }

    const parsed = parseServiceForm(form);
    if (!parsed.ok) {
      logger.warn("records.invalid_form", { operation: "records.service.create" });
      const rawVehicleId = form.get("vehicle_id");
      const vehicleId = typeof rawVehicleId === "string" && isUuid(rawVehicleId) ? rawVehicleId : undefined;
      return redirectWithError(parsed.error, vehicleId);
    }

    const supabase = createClient(context.request.headers, context.cookies);
    if (!supabase) {
      logger.warn("records.unavailable", { operation: "records.service.create" });
      return redirectWithError(RECORDS_NOT_CONFIGURED_MESSAGE, parsed.value.vehicleId);
    }

    const { data, error } = await supabase
      .from("services")
      .insert({
        vehicle_id: parsed.value.vehicleId,
        service_date: parsed.value.serviceDate,
        description: parsed.value.description,
      })
      .select("vehicle_id")
      .single();

    if (error) {
      const errorCode = readRecordErrorCode(error) ?? undefined;
      const logEntry = { operation: "records.service.create", errorCode };

      if (errorCode === "23503" || errorCode === "42501") {
        logger.warn("records.service_failed", logEntry);
      } else {
        logger.error("records.service_failed", logEntry);
      }

      return redirectWithError(mapRecordError(error, "service"), parsed.value.vehicleId);
    }

    return context.redirect(`/vehicles/${data.vehicle_id}?info=service-created`);
  });
};
