import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import {
  parseClientForm,
  parseServiceFields,
  parseVehicleForm,
  readClientInput,
  readServiceFieldsInput,
  readVehicleInput,
  type ClientFormValues,
  type ServiceFormValues,
  type VehicleFormValues,
} from "@/lib/records";
import { updateClientRecord, updateServiceRecord, updateVehicleRecord } from "@/lib/record-updates";

type ServiceEditValues = Pick<ServiceFormValues, "serviceDate" | "description">;

export type RecordEditResult<TValues> =
  | { status: "updated" }
  | { status: "not_found" }
  | { status: "invalid"; message: string; values: TValues }
  | { status: "failed"; message: string; values: TValues; errorCode?: string };

export async function submitClientEdit(
  supabase: SupabaseClient<Database>,
  id: string,
  form: FormData,
): Promise<RecordEditResult<ClientFormValues>> {
  const values = readClientInput(form);
  const parsed = parseClientForm(form);

  if (!parsed.ok) {
    return { status: "invalid", message: parsed.error, values };
  }

  const result = await updateClientRecord(supabase, id, parsed.value);

  if (result.status === "updated") {
    return { status: "updated" };
  }

  if (result.status === "not_found") {
    return { status: "not_found" };
  }

  return { status: "failed", message: result.message, values, errorCode: result.errorCode };
}

export async function submitVehicleEdit(
  supabase: SupabaseClient<Database>,
  id: string,
  form: FormData,
): Promise<RecordEditResult<VehicleFormValues>> {
  const values = readVehicleInput(form);
  const parsed = parseVehicleForm(form);

  if (!parsed.ok) {
    return { status: "invalid", message: parsed.error, values };
  }

  const result = await updateVehicleRecord(supabase, id, parsed.value);

  if (result.status === "updated") {
    return { status: "updated" };
  }

  if (result.status === "not_found") {
    return { status: "not_found" };
  }

  return { status: "failed", message: result.message, values, errorCode: result.errorCode };
}

export async function submitServiceEdit(
  supabase: SupabaseClient<Database>,
  id: string,
  form: FormData,
  today: string,
): Promise<RecordEditResult<ServiceEditValues>> {
  const values = readServiceFieldsInput(form);
  const parsed = parseServiceFields(form, today);

  if (!parsed.ok) {
    return { status: "invalid", message: parsed.error, values };
  }

  const result = await updateServiceRecord(supabase, id, parsed.value);

  if (result.status === "updated") {
    return { status: "updated" };
  }

  if (result.status === "not_found") {
    return { status: "not_found" };
  }

  return { status: "failed", message: result.message, values, errorCode: result.errorCode };
}
