export const AUTH_NOT_CONFIGURED_MESSAGE = "Supabase nie jest skonfigurowany — funkcje uwierzytelniania są wyłączone.";

export const AUTH_ERROR_FALLBACK = "Nie udało się wykonać operacji. Spróbuj ponownie.";

export const AUTH_INVALID_FORM_MESSAGE = "Nieprawidłowe dane formularza.";

export const AUTH_SIGNOUT_FAILED_MESSAGE = "Nie udało się wylogować. Spróbuj ponownie.";

const AUTH_ERROR_MESSAGES_BY_CODE = new Map<string, string>([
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
  ["validation_failed", AUTH_INVALID_FORM_MESSAGE],
  ["session_expired", "Sesja wygasła. Zaloguj się ponownie."],
  ["session_not_found", "Sesja wygasła. Zaloguj się ponownie."],
]);

const AUTH_ERROR_MESSAGES_BY_FRAGMENT: readonly [fragment: string, message: string][] = [
  ["Invalid login credentials", "Nieprawidłowy adres e-mail lub hasło."],
  ["Invalid email or password", "Nieprawidłowy adres e-mail lub hasło."],
  ["Email not confirmed", "Potwierdź adres e-mail, aby się zalogować."],
  ["User already registered", "Konto z tym adresem e-mail już istnieje."],
  ["Password should be at least", "Hasło jest zbyt słabe. Użyj co najmniej 6 znaków."],
  ["For security purposes", "Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie."],
];

const KNOWN_AUTH_MESSAGES = new Set<string>([
  ...AUTH_ERROR_MESSAGES_BY_CODE.values(),
  ...AUTH_ERROR_MESSAGES_BY_FRAGMENT.map(([, message]) => message),
  AUTH_ERROR_FALLBACK,
  AUTH_NOT_CONFIGURED_MESSAGE,
  AUTH_INVALID_FORM_MESSAGE,
  AUTH_SIGNOUT_FAILED_MESSAGE,
]);

export function normalizeAuthErrorMessage(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  return KNOWN_AUTH_MESSAGES.has(value) ? value : AUTH_ERROR_FALLBACK;
}

function readStringField(value: unknown, field: "code" | "message"): string | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  const candidate = (value as Record<string, unknown>)[field];
  return typeof candidate === "string" ? candidate : undefined;
}

export function mapAuthError(error: unknown): string {
  const code = readStringField(error, "code");

  if (code) {
    const mappedByCode = AUTH_ERROR_MESSAGES_BY_CODE.get(code);

    if (mappedByCode) {
      return mappedByCode;
    }
  }

  const message = readStringField(error, "message") ?? (typeof error === "string" ? error : "");
  const normalizedMessage = message.toLowerCase();

  for (const [fragment, mappedByFragment] of AUTH_ERROR_MESSAGES_BY_FRAGMENT) {
    if (normalizedMessage.includes(fragment.toLowerCase())) {
      return mappedByFragment;
    }
  }

  return AUTH_ERROR_FALLBACK;
}
