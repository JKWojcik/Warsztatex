import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  mapRecordError,
  readRecordErrorCode,
  type ClientFormValues,
  type ServiceFormValues,
  type VehicleFormValues,
} from "@/lib/records";

export type RecordUpdateResult =
  { status: "updated" } | { status: "not_found" } | { status: "failed"; message: string; errorCode?: string };

export async function updateClientRecord(
  supabase: SupabaseClient<Database>,
  id: string,
  values: ClientFormValues,
): Promise<RecordUpdateResult> {
  const { data, error } = await supabase
    .from("clients")
    .update({ full_name: values.fullName, phone: values.phone })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      status: "failed",
      message: mapRecordError(error, "client"),
      errorCode: readRecordErrorCode(error) ?? undefined,
    };
  }

  return data === null ? { status: "not_found" } : { status: "updated" };
}

export async function updateVehicleRecord(
  supabase: SupabaseClient<Database>,
  id: string,
  values: VehicleFormValues,
): Promise<RecordUpdateResult> {
  const { data, error } = await supabase
    .from("vehicles")
    .update({
      client_id: values.clientId,
      make: values.make,
      model: values.model,
      registration_number: values.registrationNumber,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      status: "failed",
      message: mapRecordError(error, "vehicle"),
      errorCode: readRecordErrorCode(error) ?? undefined,
    };
  }

  return data === null ? { status: "not_found" } : { status: "updated" };
}

export async function updateServiceRecord(
  supabase: SupabaseClient<Database>,
  id: string,
  values: Pick<ServiceFormValues, "serviceDate" | "description">,
): Promise<RecordUpdateResult> {
  const { data, error } = await supabase
    .from("services")
    .update({ service_date: values.serviceDate, description: values.description })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      status: "failed",
      message: mapRecordError(error, "service"),
      errorCode: readRecordErrorCode(error) ?? undefined,
    };
  }

  return data === null ? { status: "not_found" } : { status: "updated" };
}
