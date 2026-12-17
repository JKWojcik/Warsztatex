export const RECORDS_NOT_CONFIGURED_MESSAGE = "Supabase nie jest skonfigurowany — zapisywanie danych jest wyłączone.";

export const RECORD_INVALID_FORM_MESSAGE = "Nieprawidłowe dane formularza.";

export const RECORD_SAVE_FAILED_MESSAGE = "Nie udało się zapisać danych. Spróbuj ponownie.";

export const DUPLICATE_REGISTRATION_MESSAGE = "Auto z tym numerem rejestracyjnym już istnieje na koncie.";

export const CLIENT_NOT_FOUND_MESSAGE = "Nie znaleziono wybranego klienta. Odśwież stronę i spróbuj ponownie.";

export const CLIENT_CREATED_MESSAGE = "Klient został dodany.";

export const VEHICLE_CREATED_MESSAGE = "Auto zostało dodane.";

export const CLIENT_CREATED_FOR_VEHICLE_MESSAGE = "Klient został dodany. Teraz dodaj jego auto.";

export const SERVICE_DATE_INVALID_MESSAGE = "Podaj poprawną datę wykonania usługi (nie późniejszą niż dziś).";

export const VEHICLE_NOT_FOUND_MESSAGE = "Nie znaleziono wybranego auta. Odśwież stronę i spróbuj ponownie.";

export const SERVICE_CREATED_MESSAGE = "Usługa została zapisana.";

export const CLIENT_UPDATED_MESSAGE = "Dane klienta zostały zaktualizowane.";

export const VEHICLE_UPDATED_MESSAGE = "Dane auta zostały zaktualizowane.";

export const SERVICE_UPDATED_MESSAGE = "Usługa została zaktualizowana.";

export const CLIENT_DELETED_MESSAGE = "Klient został usunięty.";

export const VEHICLE_DELETED_MESSAGE = "Auto zostało usunięte.";

export const SERVICE_DELETED_MESSAGE = "Usługa została usunięta.";

export const RECORD_DELETE_FAILED_MESSAGE = "Nie udało się usunąć danych. Spróbuj ponownie.";

export const CLIENT_DELETE_WARNING =
  "Usunięcie klienta usunie także wszystkie jego auta oraz historię ich usług. Tej operacji nie można cofnąć.";

export const VEHICLE_DELETE_WARNING =
  "Usunięcie auta usunie także całą jego historię usług. Tej operacji nie można cofnąć.";

export const SERVICE_DELETE_WARNING = "Usunięcie usługi jest nieodwracalne.";

export const SERVICE_FILTER_INVALID_MESSAGE = "Nieprawidłowy filtr listy usług. Sprawdź daty i spróbuj ponownie.";

export const SERVICE_PAGE_SIZE = 25;

export const LIST_PAGE_SIZE = 25;

export const CLIENT_SEARCH_LIMIT = 20;

export const LIST_FILTER_INVALID_MESSAGE = "Nieprawidłowy filtr listy. Popraw frazę i spróbuj ponownie.";

const CLIENT_NAME_MAX_LENGTH = 120;
const CLIENT_PHONE_MAX_LENGTH = 40;
const VEHICLE_MAKE_MAX_LENGTH = 80;
const VEHICLE_MODEL_MAX_LENGTH = 80;
const VEHICLE_REGISTRATION_MAX_LENGTH = 16;
const SERVICE_DESCRIPTION_MAX_LENGTH = 2000;
const SERVICE_FILTER_QUERY_MAX_LENGTH = 100;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERVICE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

const RECORD_ERROR_MESSAGES = new Set<string>([
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  CLIENT_NOT_FOUND_MESSAGE,
  SERVICE_DATE_INVALID_MESSAGE,
  VEHICLE_NOT_FOUND_MESSAGE,
]);

const RECORD_INFO_MESSAGES = new Map<string, string>([
  ["created", CLIENT_CREATED_MESSAGE],
  ["vehicle-created", VEHICLE_CREATED_MESSAGE],
  ["client-created", CLIENT_CREATED_FOR_VEHICLE_MESSAGE],
  ["service-created", SERVICE_CREATED_MESSAGE],
  ["client-updated", CLIENT_UPDATED_MESSAGE],
  ["vehicle-updated", VEHICLE_UPDATED_MESSAGE],
  ["service-updated", SERVICE_UPDATED_MESSAGE],
  ["client-deleted", CLIENT_DELETED_MESSAGE],
  ["vehicle-deleted", VEHICLE_DELETED_MESSAGE],
  ["service-deleted", SERVICE_DELETED_MESSAGE],
]);

export interface ClientFormValues {
  fullName: string;
  phone: string;
}

export interface VehicleFormValues {
  clientId: string;
  make: string;
  model: string;
  registrationNumber: string;
}

export interface ServiceFormValues {
  vehicleId: string;
  serviceDate: string;
  description: string;
}

export interface ServiceFilterValues {
  q: string;
  from: string;
  to: string;
}

type ParseFormResult<T> = { ok: true; value: T } | { ok: false; error: string };

function readTrimmedField(form: FormData, name: string): string {
  const value = form.get(name);

  return typeof value === "string" ? value.trim() : "";
}

function readTrimmedParam(params: URLSearchParams, name: string): string {
  return (params.get(name) ?? "").trim();
}

function isWithinLimit(value: string, maxLength: number): boolean {
  return value.length > 0 && value.length <= maxLength;
}

function isCalendarDate(value: string): boolean {
  if (!SERVICE_DATE_PATTERN.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(parsed.getTime())) {
    return false;
  }

  return parsed.toISOString().slice(0, 10) === value;
}

export function readClientInput(form: FormData): ClientFormValues {
  return {
    fullName: readTrimmedField(form, "full_name"),
    phone: readTrimmedField(form, "phone"),
  };
}

export function readVehicleInput(form: FormData): VehicleFormValues {
  return {
    clientId: readTrimmedField(form, "client_id"),
    make: readTrimmedField(form, "make"),
    model: readTrimmedField(form, "model"),
    registrationNumber: readTrimmedField(form, "registration_number"),
  };
}

export function readServiceFieldsInput(form: FormData): Pick<ServiceFormValues, "serviceDate" | "description"> {
  return {
    serviceDate: readTrimmedField(form, "service_date"),
    description: readTrimmedField(form, "description"),
  };
}

export function readServiceInput(form: FormData): ServiceFormValues {
  return {
    vehicleId: readTrimmedField(form, "vehicle_id"),
    ...readServiceFieldsInput(form),
  };
}

export function parseClientForm(form: FormData): ParseFormResult<ClientFormValues> {
  const { fullName, phone } = readClientInput(form);

  if (!isWithinLimit(fullName, CLIENT_NAME_MAX_LENGTH) || !isWithinLimit(phone, CLIENT_PHONE_MAX_LENGTH)) {
    return { ok: false, error: RECORD_INVALID_FORM_MESSAGE };
  }

  return { ok: true, value: { fullName, phone } };
}

export function parseVehicleForm(form: FormData): ParseFormResult<VehicleFormValues> {
  const { clientId, make, model, registrationNumber } = readVehicleInput(form);

  if (
    !isUuid(clientId) ||
    !isWithinLimit(make, VEHICLE_MAKE_MAX_LENGTH) ||
    !isWithinLimit(model, VEHICLE_MODEL_MAX_LENGTH) ||
    !isWithinLimit(registrationNumber, VEHICLE_REGISTRATION_MAX_LENGTH)
  ) {
    return { ok: false, error: RECORD_INVALID_FORM_MESSAGE };
  }

  return { ok: true, value: { clientId, make, model, registrationNumber } };
}

export function parseServiceFields(
  form: FormData,
  today: string = currentDateInEuropeWarsaw(),
): ParseFormResult<Pick<ServiceFormValues, "serviceDate" | "description">> {
  const { serviceDate, description } = readServiceFieldsInput(form);

  if (!isWithinLimit(description, SERVICE_DESCRIPTION_MAX_LENGTH)) {
    return { ok: false, error: RECORD_INVALID_FORM_MESSAGE };
  }

  if (!isCalendarDate(serviceDate) || serviceDate > today) {
    return { ok: false, error: SERVICE_DATE_INVALID_MESSAGE };
  }

  return { ok: true, value: { serviceDate, description } };
}

export function parseServiceForm(
  form: FormData,
  today: string = currentDateInEuropeWarsaw(),
): ParseFormResult<ServiceFormValues> {
  const { vehicleId } = readServiceInput(form);

  if (!isUuid(vehicleId)) {
    return { ok: false, error: RECORD_INVALID_FORM_MESSAGE };
  }

  const fields = parseServiceFields(form, today);

  if (!fields.ok) {
    return fields;
  }

  return { ok: true, value: { vehicleId, ...fields.value } };
}

export function parseServiceFilter(params: URLSearchParams): ParseFormResult<ServiceFilterValues> {
  const q = readTrimmedParam(params, "q");
  const from = readTrimmedParam(params, "from");
  const to = readTrimmedParam(params, "to");

  if (q.length > SERVICE_FILTER_QUERY_MAX_LENGTH || q.includes("*")) {
    return { ok: false, error: SERVICE_FILTER_INVALID_MESSAGE };
  }

  if ((from.length > 0 && !isCalendarDate(from)) || (to.length > 0 && !isCalendarDate(to))) {
    return { ok: false, error: SERVICE_FILTER_INVALID_MESSAGE };
  }

  if (from.length > 0 && to.length > 0 && from > to) {
    return { ok: false, error: SERVICE_FILTER_INVALID_MESSAGE };
  }

  return { ok: true, value: { q, from, to } };
}

export function parsePage(value: string | null | undefined): number {
  const trimmed = value?.trim() ?? "";

  if (!/^\d+$/.test(trimmed)) {
    return 1;
  }

  const page = Number.parseInt(trimmed, 10);

  return Number.isSafeInteger(page) && page >= 1 && page <= 10000 ? page : 1;
}

export function parseListQuery(params: URLSearchParams): ParseFormResult<string> {
  const q = readTrimmedParam(params, "q");

  if (q.length > 100 || /[,"()*]/.test(q)) {
    return { ok: false, error: LIST_FILTER_INVALID_MESSAGE };
  }

  return { ok: true, value: q };
}

export const CLIENT_SORT_OPTIONS = ["name", "name-desc", "cars", "cars-desc", "newest", "oldest"] as const;
export type ClientSort = (typeof CLIENT_SORT_OPTIONS)[number];

export const VEHICLE_SORT_OPTIONS = [
  "make",
  "make-desc",
  "plate",
  "plate-desc",
  "owner",
  "owner-desc",
  "newest",
  "oldest",
] as const;
export type VehicleSort = (typeof VEHICLE_SORT_OPTIONS)[number];

export const SERVICE_SORT_OPTIONS = [
  "date-desc",
  "date-asc",
  "created-desc",
  "created-asc",
  "description",
  "description-desc",
] as const;
export type ServiceSort = (typeof SERVICE_SORT_OPTIONS)[number];

function parseSort<T extends string>(value: string | null | undefined, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

export function parseClientSort(value: string | null | undefined): ClientSort {
  return parseSort(value, CLIENT_SORT_OPTIONS, "name");
}

export function parseVehicleSort(value: string | null | undefined): VehicleSort {
  return parseSort(value, VEHICLE_SORT_OPTIONS, "plate");
}

export function parseServiceSort(value: string | null | undefined): ServiceSort {
  return parseSort(value, SERVICE_SORT_OPTIONS, "date-desc");
}

export function formatRecordDate(value: string): string {
  return new Intl.DateTimeFormat("pl-PL", {
    timeZone: "Europe/Warsaw",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

export function currentDateInEuropeWarsaw(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
}

export function formatServiceDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return new Intl.DateTimeFormat("pl-PL", {
    timeZone: "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function clientSearchFilter(q: string): string {
  const pattern = `%${escapeLikePattern(q)}%`;

  return `full_name.ilike.${pattern},phone.ilike.${pattern}`;
}

export function vehicleSearchFilter(q: string): string {
  const pattern = `%${escapeLikePattern(q)}%`;

  return `make.ilike.${pattern},model.ilike.${pattern},registration_number.ilike.${pattern}`;
}

export function readRecordErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const code = (error as Record<string, unknown>).code;

  return typeof code === "string" && code.length > 0 ? code : null;
}

export function mapRecordError(error: unknown, context: "client" | "vehicle" | "service"): string {
  const code = readRecordErrorCode(error);

  if (code === "23505" && context === "vehicle") {
    return DUPLICATE_REGISTRATION_MESSAGE;
  }

  if (code === "23503" || code === "42501") {
    return context === "service" ? VEHICLE_NOT_FOUND_MESSAGE : CLIENT_NOT_FOUND_MESSAGE;
  }

  return RECORD_SAVE_FAILED_MESSAGE;
}

export function normalizeRecordErrorMessage(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  return RECORD_ERROR_MESSAGES.has(value) ? value : null;
}

export function normalizeRecordInfoMessage(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  return RECORD_INFO_MESSAGES.get(value) ?? null;
}

export function resolvePageReadStatus({
  notFound,
  loadFailed,
}: {
  notFound: boolean;
  loadFailed: boolean;
}): 404 | 503 | undefined {
  if (notFound) {
    return 404;
  }

  if (loadFailed) {
    return 503;
  }

  return undefined;
}
