import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { RECORD_DELETE_FAILED_MESSAGE, readRecordErrorCode } from "@/lib/records";

export type RecordDeleteResult =
  { status: "deleted" } | { status: "not_found" } | { status: "failed"; message: string; errorCode?: string };

function mapDeleteError(error: unknown): RecordDeleteResult {
  return {
    status: "failed",
    message: RECORD_DELETE_FAILED_MESSAGE,
    errorCode: readRecordErrorCode(error) ?? undefined,
  };
}

export async function deleteClientRecord(supabase: SupabaseClient<Database>, id: string): Promise<RecordDeleteResult> {
  const { data, error } = await supabase.from("clients").delete().eq("id", id).select("id").maybeSingle();

  if (error) {
    return mapDeleteError(error);
  }

  return data === null ? { status: "not_found" } : { status: "deleted" };
}

export async function deleteVehicleRecord(supabase: SupabaseClient<Database>, id: string): Promise<RecordDeleteResult> {
  const { data, error } = await supabase.from("vehicles").delete().eq("id", id).select("id").maybeSingle();

  if (error) {
    return mapDeleteError(error);
  }

  return data === null ? { status: "not_found" } : { status: "deleted" };
}

export async function deleteServiceRecord(supabase: SupabaseClient<Database>, id: string): Promise<RecordDeleteResult> {
  const { data, error } = await supabase.from("services").delete().eq("id", id).select("id").maybeSingle();

  if (error) {
    return mapDeleteError(error);
  }

  return data === null ? { status: "not_found" } : { status: "deleted" };
}
