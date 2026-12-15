export const RECORDS_NOT_CONFIGURED_MESSAGE = "Supabase nie jest skonfigurowany — zapisywanie danych jest wyłączone.";

export const RECORD_INVALID_FORM_MESSAGE = "Nieprawidłowe dane formularza.";

export const RECORD_SAVE_FAILED_MESSAGE = "Nie udało się zapisać danych. Spróbuj ponownie.";

export const DUPLICATE_REGISTRATION_MESSAGE = "Auto z tym numerem rejestracyjnym już istnieje na koncie.";

export const CLIENT_NOT_FOUND_MESSAGE = "Nie znaleziono wybranego klienta. Odśwież stronę i spróbuj ponownie.";

export const CLIENT_CREATED_MESSAGE = "Klient został dodany.";

export const VEHICLE_CREATED_MESSAGE = "Auto zostało dodane.";

export const CLIENT_CREATED_FOR_VEHICLE_MESSAGE = "Klient został dodany. Teraz dodaj jego auto.";

const CLIENT_NAME_MAX_LENGTH = 120;
const CLIENT_PHONE_MAX_LENGTH = 40;
const VEHICLE_MAKE_MAX_LENGTH = 80;
const VEHICLE_MODEL_MAX_LENGTH = 80;
const VEHICLE_REGISTRATION_MAX_LENGTH = 16;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

const RECORD_ERROR_MESSAGES = new Set<string>([
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  CLIENT_NOT_FOUND_MESSAGE,
]);

const RECORD_INFO_MESSAGES = new Map<string, string>([
  ["created", CLIENT_CREATED_MESSAGE],
  ["vehicle-created", VEHICLE_CREATED_MESSAGE],
  ["client-created", CLIENT_CREATED_FOR_VEHICLE_MESSAGE],
]);

interface ClientFormValues {
  fullName: string;
  phone: string;
}

interface VehicleFormValues {
  clientId: string;
  make: string;
  model: string;
  registrationNumber: string;
}

type ParseFormResult<T> = { ok: true; value: T } | { ok: false; error: string };

function readTrimmedField(form: FormData, name: string): string {
  const value = form.get(name);

  return typeof value === "string" ? value.trim() : "";
}

function isWithinLimit(value: string, maxLength: number): boolean {
  return value.length > 0 && value.length <= maxLength;
}

export function parseClientForm(form: FormData): ParseFormResult<ClientFormValues> {
  const fullName = readTrimmedField(form, "full_name");
  const phone = readTrimmedField(form, "phone");

  if (!isWithinLimit(fullName, CLIENT_NAME_MAX_LENGTH) || !isWithinLimit(phone, CLIENT_PHONE_MAX_LENGTH)) {
    return { ok: false, error: RECORD_INVALID_FORM_MESSAGE };
  }

  return { ok: true, value: { fullName, phone } };
}

export function parseVehicleForm(form: FormData): ParseFormResult<VehicleFormValues> {
  const clientId = readTrimmedField(form, "client_id");
  const make = readTrimmedField(form, "make");
  const model = readTrimmedField(form, "model");
  const registrationNumber = readTrimmedField(form, "registration_number");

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

export function readRecordErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const code = (error as Record<string, unknown>).code;

  return typeof code === "string" && code.length > 0 ? code : null;
}

export function mapRecordError(error: unknown, context: "client" | "vehicle"): string {
  const code = readRecordErrorCode(error);

  if (code === "23505" && context === "vehicle") {
    return DUPLICATE_REGISTRATION_MESSAGE;
  }

  if (code === "23503" || code === "42501") {
    return CLIENT_NOT_FOUND_MESSAGE;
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
