import { describe, expect, it } from "vitest";
import {
  CLIENT_CREATED_FOR_VEHICLE_MESSAGE,
  CLIENT_CREATED_MESSAGE,
  CLIENT_NOT_FOUND_MESSAGE,
  DUPLICATE_REGISTRATION_MESSAGE,
  RECORDS_NOT_CONFIGURED_MESSAGE,
  RECORD_INVALID_FORM_MESSAGE,
  RECORD_SAVE_FAILED_MESSAGE,
  VEHICLE_CREATED_MESSAGE,
  mapRecordError,
  normalizeRecordErrorMessage,
  normalizeRecordInfoMessage,
  parseClientForm,
  parseVehicleForm,
  readRecordErrorCode,
} from "@/lib/records";

const CLIENT_ID = "a1b2c3d4-0000-4000-8000-000000000001";
const FULL_NAME = "Anna Kowalska";
const PHONE = "+48 500 100 100";
const MAKE = "Toyota";
const MODEL = "Corolla";
const REGISTRATION_NUMBER = "WX 1234A";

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

describe("readRecordErrorCode", () => {
  it("reads a string error code", () => {
    expect(readRecordErrorCode({ code: "23505" })).toBe("23505");
  });

  it("returns null without a non-empty string code", () => {
    expect(readRecordErrorCode(null)).toBeNull();
    expect(readRecordErrorCode(new Error("database unavailable"))).toBeNull();
    expect(readRecordErrorCode({ code: 23505 })).toBeNull();
    expect(readRecordErrorCode({ code: "" })).toBeNull();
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

  it("reads only the error code and ignores message and details", () => {
    expect(mapRecordError({ code: "23505", message: "23503", details: REGISTRATION_NUMBER }, "vehicle")).toBe(
      DUPLICATE_REGISTRATION_MESSAGE,
    );
    expect(mapRecordError({ message: "23505" }, "vehicle")).toBe(RECORD_SAVE_FAILED_MESSAGE);
  });
});

describe("normalizeRecordErrorMessage", () => {
  it.each([
    RECORDS_NOT_CONFIGURED_MESSAGE,
    RECORD_INVALID_FORM_MESSAGE,
    RECORD_SAVE_FAILED_MESSAGE,
    DUPLICATE_REGISTRATION_MESSAGE,
    CLIENT_NOT_FOUND_MESSAGE,
  ])("keeps the known error message %s", (message) => {
    expect(normalizeRecordErrorMessage(message)).toBe(message);
  });

  it("returns null for arbitrary text", () => {
    expect(normalizeRecordErrorMessage("Zmień dane tutaj: evil.example")).toBeNull();
    expect(normalizeRecordErrorMessage("created")).toBeNull();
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
