import { describe, expect, it } from "vitest";
import {
  AUTH_ERROR_FALLBACK,
  AUTH_NOT_CONFIGURED_MESSAGE,
  AUTH_SIGNOUT_FAILED_MESSAGE,
  mapAuthError,
  normalizeAuthErrorMessage,
} from "@/lib/auth-errors";

const codeCases: [code: string, message: string][] = [
  ["invalid_credentials", "Nieprawidłowy adres e-mail lub hasło."],
  ["invalid_grant", "Nieprawidłowy adres e-mail lub hasło."],
  ["email_not_confirmed", "Potwierdź adres e-mail, aby się zalogować."],
  ["user_already_exists", "Konto z tym adresem e-mail już istnieje."],
  ["email_exists", "Konto z tym adresem e-mail już istnieje."],
  ["weak_password", "Hasło jest zbyt słabe. Użyj co najmniej 6 znaków."],
  ["over_request_rate_limit", "Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie."],
  ["over_email_send_rate_limit", "Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie."],
  ["signup_disabled", "Rejestracja nowych kont jest wyłączona."],
  ["email_address_invalid", "Adres e-mail jest nieprawidłowy."],
  ["validation_failed", "Nieprawidłowe dane formularza."],
  ["session_expired", "Sesja wygasła. Zaloguj się ponownie."],
  ["session_not_found", "Sesja wygasła. Zaloguj się ponownie."],
];

const fragmentCases: [fragment: string, message: string][] = [
  ["Invalid login credentials", "Nieprawidłowy adres e-mail lub hasło."],
  ["Email not confirmed", "Potwierdź adres e-mail, aby się zalogować."],
  ["User already registered", "Konto z tym adresem e-mail już istnieje."],
  ["Password should be at least 6 characters.", "Hasło jest zbyt słabe. Użyj co najmniej 6 znaków."],
];

describe("mapAuthError", () => {
  it.each(codeCases)("maps the %s code to a Polish message", (code, expected) => {
    expect(mapAuthError({ code, message: "Technical Supabase message" })).toBe(expected);
  });

  it.each(fragmentCases)("maps the %s message to a Polish message", (fragment, expected) => {
    expect(mapAuthError(new Error(fragment))).toBe(expected);
  });

  it("prefers the error code over the message", () => {
    expect(mapAuthError({ code: "weak_password", message: "User already registered" })).toBe(
      "Hasło jest zbyt słabe. Użyj co najmniej 6 znaków.",
    );
  });

  it("maps a plain string message by its known fragment", () => {
    expect(mapAuthError("Invalid login credentials")).toBe("Nieprawidłowy adres e-mail lub hasło.");
  });

  it("returns the Polish fallback for an unknown message", () => {
    expect(mapAuthError(new Error("Unexpected failure"))).toBe(AUTH_ERROR_FALLBACK);
  });

  it("returns the Polish fallback for an unknown code", () => {
    expect(mapAuthError({ code: "mystery", message: "Unexpected failure" })).toBe(AUTH_ERROR_FALLBACK);
  });

  it("returns the Polish fallback for non-error values", () => {
    expect(mapAuthError(null)).toBe(AUTH_ERROR_FALLBACK);
    expect(mapAuthError(undefined)).toBe(AUTH_ERROR_FALLBACK);
    expect(mapAuthError(42)).toBe(AUTH_ERROR_FALLBACK);
  });

  it("exposes the shared not-configured message", () => {
    expect(AUTH_NOT_CONFIGURED_MESSAGE).toBe(
      "Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone.",
    );
  });
});

describe("normalizeAuthErrorMessage", () => {
  it("keeps a known Polish message", () => {
    expect(normalizeAuthErrorMessage("Nieprawidłowy adres e-mail lub hasło.")).toBe(
      "Nieprawidłowy adres e-mail lub hasło.",
    );
  });

  it("keeps the signout failure message", () => {
    expect(normalizeAuthErrorMessage(AUTH_SIGNOUT_FAILED_MESSAGE)).toBe(AUTH_SIGNOUT_FAILED_MESSAGE);
  });

  it("replaces an arbitrary message with the fallback", () => {
    expect(normalizeAuthErrorMessage("Zmień hasło tutaj: evil.example")).toBe(AUTH_ERROR_FALLBACK);
  });

  it("returns null for a missing message", () => {
    expect(normalizeAuthErrorMessage(null)).toBeNull();
    expect(normalizeAuthErrorMessage("")).toBeNull();
  });
});
