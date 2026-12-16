import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AI_FETCH_PAGE_SIZE,
  AI_MAX_SCAN_ROWS,
  AI_PREFILTER_RELATION_LIMIT,
  AI_PREFILTER_ROW_LIMIT,
} from "@/lib/ai/config";
import { buildTableSearchFilter, extractSearchTerms, serializeAccountData } from "@/lib/ai/grounding";
import type { AccountData, ClientContextRow, ServiceContextRow, VehicleContextRow } from "@/lib/ai/types";
import type { Database } from "@/lib/database.types";
import { readRecordErrorCode } from "@/lib/records";

export type LoadAccountDataResult =
  { ok: true; data: AccountData; limited: boolean } | { ok: false; errorCode: string | null; timedOut?: boolean };

interface QueryError {
  ok: false;
  errorCode: string | null;
  timedOut?: boolean;
}
type RowsResult<TRow> = { ok: true; rows: TRow[] } | QueryError;

interface ScanState {
  data: AccountData;
  scannedRows: number;
}

function timeoutError(): QueryError {
  return { ok: false, errorCode: null, timedOut: true };
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function queryError(error: unknown, signal: AbortSignal): QueryError {
  if (isAborted(signal)) {
    return timeoutError();
  }

  return { ok: false, errorCode: readRecordErrorCode(error) };
}

function mergeById<TRow extends { id: string }>(existing: TRow[], incoming: TRow[]): TRow[] {
  const seen = new Set(existing.map((row) => row.id));
  const merged = [...existing];

  for (const row of incoming) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }

  return merged;
}

function mergeClientRows(data: AccountData, rows: ClientContextRow[]): void {
  data.clients = mergeById(data.clients, rows);
}

function mergeVehicleRows(data: AccountData, rows: VehicleContextRow[]): void {
  data.vehicles = mergeById(data.vehicles, rows);
}

function mergeServiceRows(data: AccountData, rows: ServiceContextRow[]): void {
  data.services = mergeById(data.services, rows);
}

function missingIds(ids: string[], existing: Set<string>): string[] {
  const seen = new Set<string>();
  const missing: string[] = [];

  for (const id of ids) {
    if (!existing.has(id) && !seen.has(id)) {
      seen.add(id);
      missing.push(id);
    }
  }

  return missing;
}

async function fetchClientPage(
  supabase: SupabaseClient<Database>,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<RowsResult<ClientContextRow>> {
  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone, created_at")
    .order("id")
    .abortSignal(signal)
    .range(from, to);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function fetchVehiclePage(
  supabase: SupabaseClient<Database>,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<RowsResult<VehicleContextRow>> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .order("id")
    .abortSignal(signal)
    .range(from, to);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function fetchServicePage(
  supabase: SupabaseClient<Database>,
  from: number,
  to: number,
  signal: AbortSignal,
): Promise<RowsResult<ServiceContextRow>> {
  const { data, error } = await supabase
    .from("services")
    .select("id, vehicle_id, service_date, description, created_at")
    .order("service_date", { ascending: false })
    .order("id", { ascending: false })
    .abortSignal(signal)
    .range(from, to);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function searchClients(
  supabase: SupabaseClient<Database>,
  filter: string,
  signal: AbortSignal,
): Promise<RowsResult<ClientContextRow>> {
  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone, created_at")
    .or(filter)
    .abortSignal(signal)
    .limit(AI_PREFILTER_ROW_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function searchVehicles(
  supabase: SupabaseClient<Database>,
  filter: string,
  signal: AbortSignal,
): Promise<RowsResult<VehicleContextRow>> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .or(filter)
    .abortSignal(signal)
    .limit(AI_PREFILTER_ROW_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function searchServices(
  supabase: SupabaseClient<Database>,
  filter: string,
  signal: AbortSignal,
): Promise<RowsResult<ServiceContextRow>> {
  const { data, error } = await supabase
    .from("services")
    .select("id, vehicle_id, service_date, description, created_at")
    .or(filter)
    .abortSignal(signal)
    .limit(AI_PREFILTER_ROW_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function fetchClientsByIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
  signal: AbortSignal,
): Promise<RowsResult<ClientContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("clients")
    .select("id, full_name, phone, created_at")
    .in("id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .abortSignal(signal)
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function fetchVehiclesByIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
  signal: AbortSignal,
): Promise<RowsResult<VehicleContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .in("id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .abortSignal(signal)
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function fetchVehiclesByClientIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
  signal: AbortSignal,
): Promise<RowsResult<VehicleContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("vehicles")
    .select("id, client_id, make, model, registration_number, created_at")
    .in("client_id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .abortSignal(signal)
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function fetchServicesByVehicleIds(
  supabase: SupabaseClient<Database>,
  ids: string[],
  signal: AbortSignal,
): Promise<RowsResult<ServiceContextRow>> {
  if (ids.length === 0) {
    return { ok: true, rows: [] };
  }

  const { data, error } = await supabase
    .from("services")
    .select("id, vehicle_id, service_date, description, created_at")
    .in("vehicle_id", ids.slice(0, AI_PREFILTER_RELATION_LIMIT))
    .abortSignal(signal)
    .limit(AI_PREFILTER_RELATION_LIMIT);

  if (error) {
    return queryError(error, signal);
  }

  return { ok: true, rows: data };
}

async function scanTable<TRow extends { id: string }>(
  state: ScanState,
  fetchPage: (from: number, to: number) => Promise<RowsResult<TRow>>,
  mergeRows: (data: AccountData, rows: TRow[]) => void,
  signal: AbortSignal,
): Promise<{ ok: true; exceeded: boolean } | QueryError> {
  let offset = 0;

  for (;;) {
    if (isAborted(signal)) {
      return timeoutError();
    }

    const remaining = AI_MAX_SCAN_ROWS - state.scannedRows;

    if (remaining <= 0) {
      return { ok: true, exceeded: true };
    }

    const pageSize = Math.min(AI_FETCH_PAGE_SIZE, remaining);
    const page = await fetchPage(offset, offset + pageSize - 1);

    if (!page.ok) {
      return page;
    }

    if (isAborted(signal)) {
      return timeoutError();
    }

    mergeRows(state.data, page.rows);
    state.scannedRows += page.rows.length;

    if (serializeAccountData(state.data).limited) {
      return { ok: true, exceeded: true };
    }

    if (page.rows.length < pageSize) {
      return { ok: true, exceeded: false };
    }

    offset += page.rows.length;

    if (state.scannedRows >= AI_MAX_SCAN_ROWS) {
      return { ok: true, exceeded: true };
    }
  }
}

async function loadFilteredData(
  supabase: SupabaseClient<Database>,
  question: string,
  prefix: AccountData,
  signal: AbortSignal,
): Promise<LoadAccountDataResult> {
  if (isAborted(signal)) {
    return timeoutError();
  }

  const terms = extractSearchTerms(question);

  if (terms.length === 0) {
    return { ok: true, data: serializeAccountData(prefix).included, limited: true };
  }

  const clientFilter = buildTableSearchFilter("clients", terms);
  const vehicleFilter = buildTableSearchFilter("vehicles", terms);
  const serviceFilter = buildTableSearchFilter("services", terms);

  if (clientFilter === null || vehicleFilter === null || serviceFilter === null) {
    return { ok: true, data: serializeAccountData(prefix).included, limited: true };
  }

  const matchedClients = await searchClients(supabase, clientFilter, signal);

  if (!matchedClients.ok) {
    return matchedClients;
  }

  if (isAborted(signal)) {
    return timeoutError();
  }

  const matchedVehicles = await searchVehicles(supabase, vehicleFilter, signal);

  if (!matchedVehicles.ok) {
    return matchedVehicles;
  }

  if (isAborted(signal)) {
    return timeoutError();
  }

  const matchedServices = await searchServices(supabase, serviceFilter, signal);

  if (!matchedServices.ok) {
    return matchedServices;
  }

  if (isAborted(signal)) {
    return timeoutError();
  }

  let clients = mergeById<ClientContextRow>([], matchedClients.rows);
  let vehicles = mergeById<VehicleContextRow>([], matchedVehicles.rows);
  let services = mergeById<ServiceContextRow>([], matchedServices.rows);

  const missingVehicles = missingIds(
    services.map((row) => row.vehicle_id),
    new Set(vehicles.map((row) => row.id)),
  );

  if (missingVehicles.length > 0) {
    const fetchedVehicles = await fetchVehiclesByIds(supabase, missingVehicles, signal);

    if (!fetchedVehicles.ok) {
      return fetchedVehicles;
    }

    if (isAborted(signal)) {
      return timeoutError();
    }

    vehicles = mergeById(vehicles, fetchedVehicles.rows);
  }

  const missingClients = missingIds(
    vehicles.map((row) => row.client_id),
    new Set(clients.map((row) => row.id)),
  );

  if (missingClients.length > 0) {
    const fetchedClients = await fetchClientsByIds(supabase, missingClients, signal);

    if (!fetchedClients.ok) {
      return fetchedClients;
    }

    if (isAborted(signal)) {
      return timeoutError();
    }

    clients = mergeById(clients, fetchedClients.rows);
  }

  const childVehicles = await fetchVehiclesByClientIds(
    supabase,
    clients.map((row) => row.id),
    signal,
  );

  if (!childVehicles.ok) {
    return childVehicles;
  }

  if (isAborted(signal)) {
    return timeoutError();
  }

  vehicles = mergeById(vehicles, childVehicles.rows);

  const childServices = await fetchServicesByVehicleIds(
    supabase,
    vehicles.map((row) => row.id),
    signal,
  );

  if (!childServices.ok) {
    return childServices;
  }

  if (isAborted(signal)) {
    return timeoutError();
  }

  services = mergeById(services, childServices.rows);

  const serialized = serializeAccountData({ clients, vehicles, services });

  return { ok: true, data: serialized.included, limited: true };
}

export async function loadAccountData(
  supabase: SupabaseClient<Database>,
  question: string,
  signal?: AbortSignal,
): Promise<LoadAccountDataResult> {
  const effectiveSignal = signal ?? new AbortController().signal;

  if (isAborted(effectiveSignal)) {
    return timeoutError();
  }

  const state: ScanState = {
    data: { clients: [], vehicles: [], services: [] },
    scannedRows: 0,
  };

  const clientsScan = await scanTable<ClientContextRow>(
    state,
    (from, to) => fetchClientPage(supabase, from, to, effectiveSignal),
    mergeClientRows,
    effectiveSignal,
  );

  if (!clientsScan.ok) {
    return clientsScan;
  }

  if (isAborted(effectiveSignal)) {
    return timeoutError();
  }

  if (clientsScan.exceeded) {
    return loadFilteredData(supabase, question, state.data, effectiveSignal);
  }

  const vehiclesScan = await scanTable<VehicleContextRow>(
    state,
    (from, to) => fetchVehiclePage(supabase, from, to, effectiveSignal),
    mergeVehicleRows,
    effectiveSignal,
  );

  if (!vehiclesScan.ok) {
    return vehiclesScan;
  }

  if (isAborted(effectiveSignal)) {
    return timeoutError();
  }

  if (vehiclesScan.exceeded) {
    return loadFilteredData(supabase, question, state.data, effectiveSignal);
  }

  const servicesScan = await scanTable<ServiceContextRow>(
    state,
    (from, to) => fetchServicePage(supabase, from, to, effectiveSignal),
    mergeServiceRows,
    effectiveSignal,
  );

  if (!servicesScan.ok) {
    return servicesScan;
  }

  if (isAborted(effectiveSignal)) {
    return timeoutError();
  }

  if (servicesScan.exceeded) {
    return loadFilteredData(supabase, question, state.data, effectiveSignal);
  }

  return { ok: true, data: state.data, limited: false };
}
