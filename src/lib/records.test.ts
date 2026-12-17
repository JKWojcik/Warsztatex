import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_CREATED_FOR_VEHICLE_MESSAGE,
  CLIENT_CREATED_MESSAGE,
  CLIENT_DELETE_WARNING,
  CLIENT_DELETED_MESSAGE,
  CLIENT_NOT_FOUND_MESSAGE,
  CLIENT_UPDATED_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_DELETE_FAILED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  SERVICE_CREATED_MESSAGE,
  SERVICE_DATE_INVALID_MESSAGE,
  SERVICE_DELETE_WARNING,
  SERVICE_DELETED_MESSAGE,
  SERVICE_FILTER_INVALID_MESSAGE,
  SERVICE_PAGE_SIZE,
  SERVICE_UPDATED_MESSAGE,
  LIST_FILTER_INVALID_MESSAGE,
  VEHICLE_CREATED_MESSAGE,
  VEHICLE_DELETE_WARNING,
  VEHICLE_DELETED_MESSAGE,
  VEHICLE_NOT_FOUND_MESSAGE,
  VEHICLE_UPDATED_MESSAGE,
  currentDateInEuropeWarsaw,
  clientSearchFilter,
  escapeLikePattern,
  formatRecordDate,
  formatServiceDate,
  mapRecordError,
  normalizeRecordErrorMessage,
  normalizeRecordInfoMessage,
  parseClientForm,
  parseClientSort,
  parseListQuery,
  parsePage,
  parseServiceFields,
  parseServiceFilter,
  parseServiceForm,
  parseServiceSort,
  parseVehicleForm,
  parseVehicleSort,
  readClientInput,
  readRecordErrorCode,
  readServiceFieldsInput,
  readServiceInput,
  readVehicleInput,
  resolvePageReadStatus,
  vehicleSearchFilter,
} from "@/lib/records";

const CLIENT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const MAKE = "Toyota";
const MODEL = "Corolla";
const REGISTRATION_NUMBER = "WX 1234A";
const SERVICE_VEHICLE_ID = "b1c2d3e4-0000-4000-8000-000000000002";
const SERVICE_DATE = "2024-05-10";
const SERVICE_DESCRIPTION = "Wymiana oleju silnikowego i filtra.";
const TODAY = "2026-12-15";

function buildForm(values: Record<string, string>): FormData {
  const form = new FormData();

  for (const [key, value] of Object.entries(values)) {
    form.set(key, value);
  }

  return form;
}

function buildVehicleForm(overrides: Record<string, string> = {}): FormData {
  return buildForm({
    client_id: CLIENT_ID,
    make: MAKE,
    model: MODEL,
    registration_number: REGISTRATION_NUMBER,
    ...overrides,
  });
}

function buildServiceForm(overrides: Record<string, string> = {}): FormData {
  return buildForm({
    vehicle_id: SERVICE_VEHICLE_ID,
    service_date: SERVICE_DATE,
    description: SERVICE_DESCRIPTION,
    ...overrides,
  });
}

describe("record messages", () => {
  it("exposes the Polish message texts", () => {
    expect(RECORDS_NOT_CONFIGURED_MESSAGE).toBe(
      "Supabase nie jest skonfigurowany — zapisywanie danych jest wyłączone.",
    );
    expect(RECORD_INVALID_FORM_MESSAGE).toBe("Nieprawidłowe dane formularza.");
    expect(RECORD_SAVE_FAILED_MESSAGE).toBe("Nie udało się zapisać danych. Spróbuj ponownie.");
    expect(DUPLICATE_REGISTRATION_MESSAGE).toBe("Auto z tym numerem rejestracyjnym już istnieje na koncie.");
    expect(CLIENT_NOT_FOUND_MESSAGE).toBe("Nie znaleziono wybranego klienta. Odśwież stronę i spróbuj ponownie.");
    expect(CLIENT_CREATED_MESSAGE).toBe("Klient został dodany.");
    expect(VEHICLE_CREATED_MESSAGE).toBe("Auto zostało dodane.");
    expect(CLIENT_CREATED_FOR_VEHICLE_MESSAGE).toBe("Klient został dodany. Teraz dodaj jego auto.");
    expect(SERVICE_DATE_INVALID_MESSAGE).toBe("Podaj poprawną datę wykonania usługi (nie późniejszą niż dziś).");
    expect(VEHICLE_NOT_FOUND_MESSAGE).toBe("Nie znaleziono wybranego auta. Odśwież stronę i spróbuj ponownie.");
    expect(SERVICE_CREATED_MESSAGE).toBe("Usługa została zapisana.");
    expect(CLIENT_UPDATED_MESSAGE).toBe("Dane klienta zostały zaktualizowane.");
    expect(VEHICLE_UPDATED_MESSAGE).toBe("Dane auta zostały zaktualizowane.");
    expect(SERVICE_UPDATED_MESSAGE).toBe("Usługa została zaktualizowana.");
    expect(CLIENT_DELETED_MESSAGE).toBe("Klient został usunięty.");
    expect(VEHICLE_DELETED_MESSAGE).toBe("Auto zostało usunięte.");
    expect(SERVICE_DELETED_MESSAGE).toBe("Usługa została usunięta.");
    expect(RECORD_DELETE_FAILED_MESSAGE).toBe("Nie udało się usunąć danych. Spróbuj ponownie.");
    expect(CLIENT_DELETE_WARNING).toBe(
      "Usunięcie klienta usunie także wszystkie jego auta oraz historię ich usług. Tej operacji nie można cofnąć.",
    );
    expect(VEHICLE_DELETE_WARNING).toBe(
      "Usunięcie auta usunie także całą jego historię usług. Tej operacji nie można cofnąć.",
    );
    expect(SERVICE_DELETE_WARNING).toBe("Usunięcie usługi jest nieodwracalne.");
    expect(SERVICE_FILTER_INVALID_MESSAGE).toBe("Nieprawidłowy filtr listy usług. Sprawdź daty i spróbuj ponownie.");
  });
});

describe("readClientInput", () => {
  it("trims the client fields without validating them", () => {
    expect(readClientInput(buildForm({ full_name: `  ${FULL_NAME}  `, phone: `  ${PHONE}  ` }))).toEqual({
      fullName: FULL_NAME,
      phone: PHONE,
    });
    expect(readClientInput(buildForm({ full_name: "   ", phone: "" }))).toEqual({ fullName: "", phone: "" });
  });

  it("returns empty strings for missing fields", () => {
    expect(readClientInput(buildForm({}))).toEqual({ fullName: "", phone: "" });
  });
});

describe("readVehicleInput", () => {
  it("trims the vehicle fields without validating them", () => {
    const form = buildForm({
      client_id: `  ${CLIENT_ID}  `,
      make: `  ${MAKE}  `,
      model: `  ${MODEL}  `,
      registration_number: `  ${REGISTRATION_NUMBER}  `,
    });

    expect(readVehicleInput(form)).toEqual({
      clientId: CLIENT_ID,
      make: MAKE,
      model: MODEL,
      registrationNumber: REGISTRATION_NUMBER,
    });
    expect(
      readVehicleInput(buildForm({ client_id: "not-a-uuid", make: "", model: "", registration_number: "" })),
    ).toEqual({
      clientId: "not-a-uuid",
      make: "",
      model: "",
      registrationNumber: "",
    });
  });

  it("returns empty strings for missing fields", () => {
    expect(readVehicleInput(buildForm({}))).toEqual({
      clientId: "",
      make: "",
      model: "",
      registrationNumber: "",
    });
  });
});

describe("readServiceFieldsInput", () => {
  it("trims the fields without validating the raw date", () => {
    expect(
      readServiceFieldsInput(buildForm({ service_date: "  2026-02-30  ", description: `  ${SERVICE_DESCRIPTION}  ` })),
    ).toEqual({ serviceDate: "2026-02-30", description: SERVICE_DESCRIPTION });
  });

  it("returns empty strings for missing fields", () => {
    expect(readServiceFieldsInput(buildForm({}))).toEqual({ serviceDate: "", description: "" });
  });
});

describe("readServiceInput", () => {
  it("composes the vehicle id with the service fields", () => {
    const form = buildForm({
      vehicle_id: `  ${SERVICE_VEHICLE_ID}  `,
      service_date: `  ${SERVICE_DATE}  `,
      description: `  ${SERVICE_DESCRIPTION}  `,
    });

    expect(readServiceInput(form)).toEqual({
      vehicleId: SERVICE_VEHICLE_ID,
      serviceDate: SERVICE_DATE,
      description: SERVICE_DESCRIPTION,
    });
  });

  it("returns empty strings for missing fields", () => {
    expect(readServiceInput(buildForm({}))).toEqual({ vehicleId: "", serviceDate: "", description: "" });
  });
});

describe("parseClientForm", () => {
  it("trims the client fields", () => {
    expect(parseClientForm(buildForm({ full_name: `  ${FULL_NAME}  `, phone: `  ${PHONE}  ` }))).toEqual({
      ok: true,
      value: { fullName: FULL_NAME, phone: PHONE },
    });
  });

  it("rejects a form without the client fields", () => {
    expect(parseClientForm(buildForm({}))).toEqual({ ok: false, error: RECORD_INVALID_FORM_MESSAGE });
  });

  it("rejects whitespace-only client fields", () => {
    expect(parseClientForm(buildForm({ full_name: "   ", phone: PHONE }))).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
    expect(parseClientForm(buildForm({ full_name: FULL_NAME, phone: "   " }))).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it("accepts values at the field length limits", () => {
    const fullName = "a".repeat(120);
    const phone = "1".repeat(40);

    expect(parseClientForm(buildForm({ full_name: fullName, phone }))).toEqual({
      ok: true,
      value: { fullName, phone },
    });
  });

  it("rejects values over the field length limits", () => {
    expect(parseClientForm(buildForm({ full_name: "a".repeat(121), phone: PHONE }))).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
    expect(parseClientForm(buildForm({ full_name: FULL_NAME, phone: "1".repeat(41) }))).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });
});

describe("parseVehicleForm", () => {
  it("trims the vehicle fields", () => {
    const form = buildForm({
      client_id: `  ${CLIENT_ID}  `,
      make: `  ${MAKE}  `,
      model: `  ${MODEL}  `,
      registration_number: `  ${REGISTRATION_NUMBER}  `,
    });

    expect(parseVehicleForm(form)).toEqual({
      ok: true,
      value: { clientId: CLIENT_ID, make: MAKE, model: MODEL, registrationNumber: REGISTRATION_NUMBER },
    });
  });

  it("rejects a form without the vehicle fields", () => {
    expect(parseVehicleForm(buildForm({}))).toEqual({ ok: false, error: RECORD_INVALID_FORM_MESSAGE });
  });

  it.each([
    ["client_id", "not-a-uuid"],
    ["client_id", "a1b2c3d4-0000-4000-8000"],
    ["make", "   "],
    ["model", "   "],
    ["registration_number", "   "],
  ])("rejects the %s value %s", (field, value) => {
    expect(parseVehicleForm(buildVehicleForm({ [field]: value }))).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it("accepts values at the field length limits", () => {
    const make = "a".repeat(80);
    const model = "b".repeat(80);
    const registrationNumber = "1".repeat(16);

    expect(parseVehicleForm(buildVehicleForm({ make, model, registration_number: registrationNumber }))).toEqual({
      ok: true,
      value: { clientId: CLIENT_ID, make, model, registrationNumber },
    });
  });

  it.each([
    ["make", "a".repeat(81)],
    ["model", "b".repeat(81)],
    ["registration_number", "1".repeat(17)],
  ])("rejects a %s value over the limit", (field, value) => {
    expect(parseVehicleForm(buildVehicleForm({ [field]: value }))).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });
});

describe("parseServiceForm", () => {
  it("trims the service fields", () => {
    const form = buildForm({
      vehicle_id: `  ${SERVICE_VEHICLE_ID}  `,
      service_date: `  ${SERVICE_DATE}  `,
      description: `  ${SERVICE_DESCRIPTION}  `,
    });

    expect(parseServiceForm(form, TODAY)).toEqual({
      ok: true,
      value: { vehicleId: SERVICE_VEHICLE_ID, serviceDate: SERVICE_DATE, description: SERVICE_DESCRIPTION },
    });
  });

  it("rejects a form without the service fields", () => {
    expect(parseServiceForm(buildForm({}), TODAY)).toEqual({ ok: false, error: RECORD_INVALID_FORM_MESSAGE });
  });

  it.each(["not-a-uuid", "b1c2d3e4-0000-4000-8000", ""])("rejects the vehicle id %s", (vehicleId) => {
    expect(parseServiceForm(buildServiceForm({ vehicle_id: vehicleId }), TODAY)).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it("rejects a whitespace-only description", () => {
    expect(parseServiceForm(buildServiceForm({ description: "   " }), TODAY)).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it("accepts a description at the length limits", () => {
    expect(parseServiceForm(buildServiceForm({ description: "a" }), TODAY)).toEqual({
      ok: true,
      value: { vehicleId: SERVICE_VEHICLE_ID, serviceDate: SERVICE_DATE, description: "a" },
    });

    const description = "a".repeat(2000);

    expect(parseServiceForm(buildServiceForm({ description }), TODAY)).toEqual({
      ok: true,
      value: { vehicleId: SERVICE_VEHICLE_ID, serviceDate: SERVICE_DATE, description },
    });
  });

  it("rejects a description over the length limit", () => {
    expect(parseServiceForm(buildServiceForm({ description: "a".repeat(2001) }), TODAY)).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it.each(["2026-02-30", "15.12.2026", "not-a-date"])("rejects the invalid date %s", (serviceDate) => {
    expect(parseServiceForm(buildServiceForm({ service_date: serviceDate }), TODAY)).toEqual({
      ok: false,
      error: SERVICE_DATE_INVALID_MESSAGE,
    });
  });

  it("rejects a future date against the injected today", () => {
    expect(parseServiceForm(buildServiceForm({ service_date: "2026-12-16" }), TODAY)).toEqual({
      ok: false,
      error: SERVICE_DATE_INVALID_MESSAGE,
    });
  });

  it("rejects a future date against the current Warsaw date", () => {
    expect(parseServiceForm(buildServiceForm({ service_date: "2999-12-31" }))).toEqual({
      ok: false,
      error: SERVICE_DATE_INVALID_MESSAGE,
    });
  });

  it("accepts the injected today and a past date", () => {
    expect(parseServiceForm(buildServiceForm({ service_date: TODAY }), TODAY)).toEqual({
      ok: true,
      value: { vehicleId: SERVICE_VEHICLE_ID, serviceDate: TODAY, description: SERVICE_DESCRIPTION },
    });
    expect(parseServiceForm(buildServiceForm({ service_date: "2026-12-14" }), TODAY)).toEqual({
      ok: true,
      value: { vehicleId: SERVICE_VEHICLE_ID, serviceDate: "2026-12-14", description: SERVICE_DESCRIPTION },
    });
  });
});

describe("parseServiceFields", () => {
  it("rejects a whitespace-only description", () => {
    expect(parseServiceFields(buildServiceForm({ description: "   " }), TODAY)).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it("validates the description before the date", () => {
    expect(parseServiceFields(buildServiceForm({ description: "   ", service_date: "2999-12-31" }), TODAY)).toEqual({
      ok: false,
      error: RECORD_INVALID_FORM_MESSAGE,
    });
  });

  it("rejects a future date against the injected today", () => {
    expect(parseServiceFields(buildServiceForm({ service_date: "2026-12-16" }), TODAY)).toEqual({
      ok: false,
      error: SERVICE_DATE_INVALID_MESSAGE,
    });
  });

  it("accepts a valid date and description", () => {
    expect(parseServiceFields(buildServiceForm({}), TODAY)).toEqual({
      ok: true,
      value: { serviceDate: SERVICE_DATE, description: SERVICE_DESCRIPTION },
    });
    expect(parseServiceFields(buildServiceForm({ service_date: TODAY }), TODAY)).toEqual({
      ok: true,
      value: { serviceDate: TODAY, description: SERVICE_DESCRIPTION },
    });
  });
});

describe("parseServiceFilter", () => {
  it("accepts empty parameters", () => {
    expect(parseServiceFilter(new URLSearchParams())).toEqual({ ok: true, value: { q: "", from: "", to: "" } });
  });

  it("trims the query and keeps a valid range", () => {
    const params = new URLSearchParams({ q: "  olej  ", from: "2026-01-01", to: "2026-12-31" });

    expect(parseServiceFilter(params)).toEqual({
      ok: true,
      value: { q: "olej", from: "2026-01-01", to: "2026-12-31" },
    });
  });

  it("accepts a query at the length limit", () => {
    const q = "a".repeat(100);

    expect(parseServiceFilter(new URLSearchParams({ q }))).toEqual({ ok: true, value: { q, from: "", to: "" } });
  });

  it("rejects a query over the length limit", () => {
    expect(parseServiceFilter(new URLSearchParams({ q: "a".repeat(101) }))).toEqual({
      ok: false,
      error: SERVICE_FILTER_INVALID_MESSAGE,
    });
  });

  it("rejects the PostgREST asterisk wildcard alias", () => {
    expect(parseServiceFilter(new URLSearchParams({ q: "*" }))).toEqual({
      ok: false,
      error: SERVICE_FILTER_INVALID_MESSAGE,
    });
  });

  it("rejects an inverted date range", () => {
    const params = new URLSearchParams({ from: "2026-12-31", to: "2026-01-01" });

    expect(parseServiceFilter(params)).toEqual({ ok: false, error: SERVICE_FILTER_INVALID_MESSAGE });
  });

  it.each(["2026-02-30", "15.12.2026", "not-a-date"])("rejects the invalid date %s", (value) => {
    expect(parseServiceFilter(new URLSearchParams({ from: value }))).toEqual({
      ok: false,
      error: SERVICE_FILTER_INVALID_MESSAGE,
    });
    expect(parseServiceFilter(new URLSearchParams({ to: value }))).toEqual({
      ok: false,
      error: SERVICE_FILTER_INVALID_MESSAGE,
    });
  });
});

describe("parsePage", () => {
  it("exposes a page size of 25", () => {
    expect(SERVICE_PAGE_SIZE).toBe(25);
  });

  it("defaults to the first page", () => {
    expect(parsePage(null)).toBe(1);
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("")).toBe(1);
  });

  it("accepts a positive page number", () => {
    expect(parsePage("1")).toBe(1);
    expect(parsePage("2")).toBe(2);
    expect(parsePage(" 3 ")).toBe(3);
  });

  it.each(["0", "-1", "1.5", "abc", "10001"])("falls back to the first page for %s", (value) => {
    expect(parsePage(value)).toBe(1);
  });
});

describe("parseListQuery", () => {
  it("accepts an empty query", () => {
    expect(parseListQuery(new URLSearchParams())).toEqual({ ok: true, value: "" });
  });

  it("trims a plain query", () => {
    expect(parseListQuery(new URLSearchParams({ q: "  Jan  " }))).toEqual({ ok: true, value: "Jan" });
  });

  it.each(["*", "a,b", 'a"b', "a(b)", "a".repeat(101)])("rejects the unsupported query %s", (value) => {
    expect(parseListQuery(new URLSearchParams({ q: value }))).toEqual({
      ok: false,
      error: LIST_FILTER_INVALID_MESSAGE,
    });
  });
});

describe("search filter builders", () => {
  it("builds the client OR filter", () => {
    expect(clientSearchFilter("Jan")).toBe("full_name.ilike.%Jan%,phone.ilike.%Jan%");
  });

  it("builds the vehicle OR filter", () => {
    expect(vehicleSearchFilter("WX 1234A")).toBe(
      "make.ilike.%WX 1234A%,model.ilike.%WX 1234A%,registration_number.ilike.%WX 1234A%",
    );
  });

  it("escapes LIKE wildcards inside both OR filters", () => {
    expect(clientSearchFilter("100%")).toBe("full_name.ilike.%100\\%%,phone.ilike.%100\\%%");
    expect(vehicleSearchFilter("a_b")).toBe("make.ilike.%a\\_b%,model.ilike.%a\\_b%,registration_number.ilike.%a\\_b%");
  });
});

describe("sort parsers", () => {
  it("defaults to the canonical order", () => {
    expect(parseClientSort(null)).toBe("name");
    expect(parseVehicleSort(undefined)).toBe("plate");
    expect(parseServiceSort("")).toBe("date-desc");
  });

  it("accepts allowlisted values", () => {
    expect(parseClientSort("name-desc")).toBe("name-desc");
    expect(parseClientSort("cars")).toBe("cars");
    expect(parseClientSort("cars-desc")).toBe("cars-desc");
    expect(parseClientSort("newest")).toBe("newest");
    expect(parseClientSort("oldest")).toBe("oldest");
    expect(parseVehicleSort("make-desc")).toBe("make-desc");
    expect(parseVehicleSort("newest")).toBe("newest");
    expect(parseVehicleSort("plate")).toBe("plate");
    expect(parseVehicleSort("plate-desc")).toBe("plate-desc");
    expect(parseVehicleSort("owner")).toBe("owner");
    expect(parseVehicleSort("owner-desc")).toBe("owner-desc");
    expect(parseVehicleSort("oldest")).toBe("oldest");
    expect(parseServiceSort("date-asc")).toBe("date-asc");
    expect(parseServiceSort("created-desc")).toBe("created-desc");
    expect(parseServiceSort("created-asc")).toBe("created-asc");
    expect(parseServiceSort("description")).toBe("description");
    expect(parseServiceSort("description-desc")).toBe("description-desc");
  });

  it.each(["nope", "NAME", "name asc", "created_at"])("falls back to the default for %s", (value) => {
    expect(parseClientSort(value)).toBe("name");
    expect(parseVehicleSort(value)).toBe("plate");
    expect(parseServiceSort(value)).toBe("date-desc");
  });
});

describe("escapeLikePattern", () => {
  it("leaves plain text unchanged", () => {
    expect(escapeLikePattern("wymiana oleju")).toBe("wymiana oleju");
  });

  it("escapes the LIKE wildcard and escape characters", () => {
    expect(escapeLikePattern("100%")).toBe("100\\%");
    expect(escapeLikePattern("olej_silnikowy")).toBe("olej\\_silnikowy");
    expect(escapeLikePattern("c:\\temp")).toBe("c:\\\\temp");
  });
});

describe("formatRecordDate", () => {
  it("formats a timestamp as dd.MM.yyyy in Warsaw time", () => {
    expect(formatRecordDate("2026-12-15T10:00:00Z")).toBe("15.12.2026");
  });
});

describe("formatServiceDate", () => {
  it("formats the date as dd.MM.yyyy without a day shift", () => {
    expect(formatServiceDate("2026-12-15")).toBe("15.12.2026");
    expect(formatServiceDate("2026-01-05")).toBe("05.01.2026");
  });
});

describe("currentDateInEuropeWarsaw", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the Warsaw date around UTC midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T23:30:00Z"));

    expect(currentDateInEuropeWarsaw()).toBe("2026-12-16");
  });
});

describe("readRecordErrorCode", () => {
  it("reads a string error code", () => {
    expect(readRecordErrorCode({ code: "23505" })).toBe("23505");
  });

  it("returns null without a non-empty string code", () => {
    expect(readRecordErrorCode(null)).toBeNull();
    expect(readRecordErrorCode(new Error("database unavailable"))).toBeNull();
    expect(readRecordErrorCode({ code: 23505 })).toBeNull();
    expect(readRecordErrorCode({ code: "" })).toBeNull();
    expect(readRecordErrorCode({ message: FULL_NAME, details: PHONE, hint: SERVICE_DESCRIPTION })).toBeNull();
  });
});

describe("mapRecordError", () => {
  it("maps the duplicate registration code for vehicles", () => {
    expect(mapRecordError({ code: "23505" }, "vehicle")).toBe(DUPLICATE_REGISTRATION_MESSAGE);
  });

  it("does not map the duplicate code for clients", () => {
    expect(mapRecordError({ code: "23505" }, "client")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });

  it.each(["23503", "42501"])("maps the %s code to the missing-client message", (code) => {
    expect(mapRecordError({ code }, "client")).toBe(CLIENT_NOT_FOUND_MESSAGE);
    expect(mapRecordError({ code }, "vehicle")).toBe(CLIENT_NOT_FOUND_MESSAGE);
  });

  it("maps an unknown code to the save failure message", () => {
    expect(mapRecordError({ code: "XX000" }, "client")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });

  it("maps non-object and string errors to the save failure message", () => {
    expect(mapRecordError(null, "vehicle")).toBe(RECORD_SAVE_FAILED_MESSAGE);
    expect(mapRecordError(new Error("23505"), "vehicle")).toBe(RECORD_SAVE_FAILED_MESSAGE);
    expect(mapRecordError("23505", "vehicle")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });

  it("reads only the error code and ignores message, details and hint with PII", () => {
    expect(
      mapRecordError(
        {
          code: "23505",
          message: `23503 ${FULL_NAME} ${PHONE}`,
          details: `${REGISTRATION_NUMBER} ${SERVICE_DESCRIPTION}`,
          hint: `${FULL_NAME} ${SERVICE_DESCRIPTION}`,
        },
        "vehicle",
      ),
    ).toBe(DUPLICATE_REGISTRATION_MESSAGE);
    expect(
      mapRecordError(
        {
          message: `23505 ${FULL_NAME}`,
          details: REGISTRATION_NUMBER,
          hint: SERVICE_DESCRIPTION,
        },
        "vehicle",
      ),
    ).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });

  it.each(["23503", "42501"])("maps the %s code to the missing-vehicle message for services", (code) => {
    expect(mapRecordError({ code }, "service")).toBe(VEHICLE_NOT_FOUND_MESSAGE);
  });

  it("does not map the duplicate code for services", () => {
    expect(mapRecordError({ code: "23505" }, "service")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });

  it("maps an unknown code for services to the save failure message", () => {
    expect(mapRecordError({ code: "XX000" }, "service")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });

  it("maps non-object service errors to the save failure message", () => {
    expect(mapRecordError(null, "service")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });
});

describe("normalizeRecordErrorMessage", () => {
  it.each([
    RECORDS_NOT_CONFIGURED_MESSAGE,
    RECORD_INVALID_FORM_MESSAGE,
    RECORD_SAVE_FAILED_MESSAGE,
    DUPLICATE_REGISTRATION_MESSAGE,
    CLIENT_NOT_FOUND_MESSAGE,
    SERVICE_DATE_INVALID_MESSAGE,
    VEHICLE_NOT_FOUND_MESSAGE,
  ])("keeps the known error message %s", (message) => {
    expect(normalizeRecordErrorMessage(message)).toBe(message);
  });

  it("returns null for arbitrary text", () => {
    expect(normalizeRecordErrorMessage("Zmień dane tutaj: evil.example")).toBeNull();
    expect(normalizeRecordErrorMessage("created")).toBeNull();
    expect(normalizeRecordErrorMessage(CLIENT_UPDATED_MESSAGE)).toBeNull();
    expect(normalizeRecordErrorMessage(VEHICLE_UPDATED_MESSAGE)).toBeNull();
    expect(normalizeRecordErrorMessage(SERVICE_UPDATED_MESSAGE)).toBeNull();
  });

  it("returns null for a missing message", () => {
    expect(normalizeRecordErrorMessage(null)).toBeNull();
    expect(normalizeRecordErrorMessage(undefined)).toBeNull();
    expect(normalizeRecordErrorMessage("")).toBeNull();
  });
});

describe("normalizeRecordInfoMessage", () => {
  it.each([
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
  ])("maps the %s info code to a Polish message", (code, message) => {
    expect(normalizeRecordInfoMessage(code)).toBe(message);
  });

  it("returns null for an unknown info code", () => {
    expect(normalizeRecordInfoMessage("deleted")).toBeNull();
    expect(normalizeRecordInfoMessage(CLIENT_CREATED_MESSAGE)).toBeNull();
  });

  it("returns null for a missing info code", () => {
    expect(normalizeRecordInfoMessage(null)).toBeNull();
    expect(normalizeRecordInfoMessage(undefined)).toBeNull();
    expect(normalizeRecordInfoMessage("")).toBeNull();
  });
});

describe("resolvePageReadStatus", () => {
  it("returns 404 when the record is missing", () => {
    expect(resolvePageReadStatus({ notFound: true, loadFailed: true })).toBe(404);
    expect(resolvePageReadStatus({ notFound: true, loadFailed: false })).toBe(404);
  });

  it("returns 503 when the read failed", () => {
    expect(resolvePageReadStatus({ notFound: false, loadFailed: true })).toBe(503);
  });

  it("returns undefined when no read failed", () => {
    expect(resolvePageReadStatus({ notFound: false, loadFailed: false })).toBeUndefined();
  });
});
