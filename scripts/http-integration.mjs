// Two-account HTTP integration harness: real sessions, service-role DB reads, cross-account isolation checks.
// Zero dependencies on purpose. Runs against a live preview: BASE_URL=http://localhost:4321 SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/http-integration.mjs

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:4321").replace(/\/+$/, "");
const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const missingEnv = [];
if (!SUPABASE_URL) missingEnv.push("SUPABASE_URL");
if (!SUPABASE_SERVICE_ROLE_KEY) missingEnv.push("SUPABASE_SERVICE_ROLE_KEY");

if (missingEnv.length > 0) {
  console.error(`Missing required environment variable(s): ${missingEnv.join(", ")}`);
  process.exit(1);
}

function isLocalHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (host === "localhost" || host.endsWith(".localhost") || host === "::1") {
    return true;
  }

  if (host.includes(":") && (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:"))) {
    return true;
  }

  const parts = host.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [a, b] = parts;
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

if (process.env.ALLOW_REMOTE_HTTP_IT !== "1") {
  for (const [name, value] of [
    ["BASE_URL", BASE_URL],
    ["SUPABASE_URL", SUPABASE_URL],
  ]) {
    let hostname = "";
    try {
      hostname = new URL(value).hostname;
    } catch {
      console.error(`${name} is not a valid URL`);
      process.exit(1);
    }

    if (!isLocalHost(hostname)) {
      console.error(`${name} must point to a local host (got ${hostname}); set ALLOW_REMOTE_HTTP_IT=1 to override`);
      process.exit(1);
    }
  }
}

const stamp = String(Date.now());
const password = "Http-It-Passw0rd!";
const emailA = `http-it-${stamp}-a@example.com`;
const emailB = `http-it-${stamp}-b@example.com`;
const tokenA = `http-it-a-${stamp}`;
const tokenB = `http-it-b-${stamp}`;
const shortDigits = stamp.slice(-6);
const phoneA = `+48 511 ${shortDigits}`;
const phoneB = `+48 522 ${shortDigits}`;
const phoneFragmentB = `522 ${shortDigits}`;
const clientAName = `Klient A ${tokenA}`;
const clientBName = `Klient B ${tokenB}`;
const plateSuffix = Number(stamp).toString(36).toUpperCase().slice(-7);
const registrationA = `ITA${plateSuffix}`;
const registrationB = `ITB${plateSuffix}`;
const registrationBUpdate = `ITZ${plateSuffix}`;
const registrationAttempt = `ITX${plateSuffix}`;
const registrationAnonymous = `ITN${plateSuffix}`;
const vehicleAMake = `Skoda ${tokenA}`;
const vehicleAModel = `Model A ${tokenA}`;
const vehicleBMake = `Volvo ${tokenB}`;
const vehicleBModel = `Model B ${tokenB}`;
const serviceADescription = `Przegląd A ${tokenA}`;
const serviceBDescription = `Przegląd B ${tokenB}`;
const crossServiceDescription = `Cross service ${tokenB}`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());
const p4ClientName = `Klient P4 ${tokenA}`;
const p4ClientPhone = `+48 600 ${shortDigits}`;
const p4ClientNameUpdated = `Klient P4 zmieniony ${tokenA}`;
const p4ClientPhoneUpdated = `+48 601 ${shortDigits}`;
const p4ReturnClientName = `Klient P4 auto ${tokenA}`;
const p4ReturnClientPhone = `+48 602 ${shortDigits}`;
const p4VehicleMake = `P4 Marka ${tokenA}`;
const p4VehicleModel = `P4 Model ${tokenA}`;
const p4VehicleRegistration = `P4V${plateSuffix}`;
const p4VehicleMakeUpdated = `P4 Marka nowa ${tokenA}`;
const p4VehicleModelUpdated = `P4 Model nowy ${tokenA}`;
const p4VehicleRegistrationUpdated = `P4U${plateSuffix}`;
const p4ServiceVehicleMake = `P4 Auto serwis ${tokenA}`;
const p4ServiceVehicleModel = `P4 Model serwis ${tokenA}`;
const p4ServiceVehicleRegistration = `P4S${plateSuffix}`;
const p4ServiceDescription = `P4 usługa ${tokenA}`;
const p4ServiceDescriptionUpdated = `P4 usługa zmieniona ${tokenA}`;
const p4FutureServiceDescription = `P4 przyszła usługa ${tokenA}`;
const p4PastDate = "2020-01-15";
const p4InvalidClientName = `P4 długie imię ${"x".repeat(120)}`;
const p4InvalidVehicleMake = `P4 ${"y".repeat(90)}`;
const p4DuplicatePrefix = p4VehicleRegistration.slice(0, 3);
const p4DuplicateSuffix = p4VehicleRegistration.slice(3);
const p4DuplicateRegistration = `${p4DuplicatePrefix}-${p4DuplicateSuffix}`.toLowerCase();
const p4UnknownErrorText = "P4 nieznany komunikat błędu p4-unknown-error-marker";
const p4UnknownInfoCode = "p4-unknown-info-marker";

const CLIENT_NOT_FOUND_ALERT = "Nie znaleziono wybranego klienta.";
const VEHICLE_NOT_FOUND_ALERT = "Nie znaleziono wybranego auta.";
const INVALID_FORM_ALERT = "Nieprawidłowe dane formularza.";
const RECORD_SAVE_FAILED_ALERT = "Nie udało się zapisać danych. Spróbuj ponownie.";
const DUPLICATE_REGISTRATION_ALERT = "Auto z tym numerem rejestracyjnym już istnieje na koncie.";
const SERVICE_DATE_INVALID_ALERT = "Podaj poprawną datę wykonania usługi (nie późniejszą niż dziś).";
const CLIENT_CREATED_INFO = "Klient został dodany.";
const VEHICLE_CREATED_INFO = "Auto zostało dodane.";
const CLIENT_CREATED_FOR_VEHICLE_INFO = "Klient został dodany. Teraz dodaj jego auto.";
const SERVICE_CREATED_INFO = "Usługa została zapisana.";
const CLIENT_UPDATED_INFO = "Dane klienta zostały zaktualizowane.";
const VEHICLE_UPDATED_INFO = "Dane auta zostały zaktualizowane.";
const SERVICE_UPDATED_INFO = "Usługa została zaktualizowana.";
const CLIENT_DELETED_INFO = "Klient został usunięty.";
const VEHICLE_DELETED_INFO = "Auto zostało usunięte.";
const SERVICE_DELETED_INFO = "Usługa została usunięta.";
const LIST_FILTER_INVALID_ALERT = "Nieprawidłowy filtr listy. Popraw frazę i spróbuj ponownie.";
const SERVICE_FILTER_INVALID_ALERT = "Nieprawidłowy filtr listy usług. Sprawdź daty i spróbuj ponownie.";

const UUID_SOURCE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CLIENT_CREATED_LOCATION = new RegExp(`^/clients/(${UUID_SOURCE})\\?info=created$`, "i");
const VEHICLE_CREATED_LOCATION = new RegExp(`^/vehicles/(${UUID_SOURCE})\\?info=vehicle-created$`, "i");
const CLIENT_CREATED_FOR_VEHICLE_LOCATION = new RegExp(
  `^/vehicles/new\\?client=(${UUID_SOURCE})&info=client-created$`,
  "i",
);

const state = {};
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function toArray(value) {
  if (value === undefined) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

function assertResponse(actual, expected) {
  const problems = [];
  const statuses = toArray(expected.status);

  if (!statuses.includes(actual.status)) {
    problems.push(`expected status ${statuses.join(" or ")} but got ${actual.status}`);
  }

  if (expected.location !== undefined) {
    const locationMatches = expected.locationExact
      ? actual.location === expected.location
      : actual.location.startsWith(expected.location);

    if (!locationMatches) {
      const prefix = expected.locationExact ? "" : "prefix ";
      problems.push(`expected location ${prefix}${expected.location} but got ${actual.location || "(none)"}`);
    }
  }

  for (const fragment of toArray(expected.locationIncludes)) {
    if (!actual.location.includes(fragment)) {
      problems.push(`expected location to include ${fragment} but got ${actual.location || "(none)"}`);
    }
  }

  toArray(expected.bodyIncludes).forEach((text, index) => {
    if (!actual.body.includes(text)) {
      problems.push(`expected body to include expected fragment #${index + 1} (length ${text.length})`);
    }
  });

  toArray(expected.bodyExcludes).forEach((text, index) => {
    if (actual.body.includes(text)) {
      problems.push(`expected body to exclude expected fragment #${index + 1} (length ${text.length})`);
    }
  });

  if (problems.length > 0) {
    throw new Error(problems.join("; "));
  }
}

function formatOutcome(outcome) {
  if (!outcome) {
    return "";
  }

  if (typeof outcome === "string") {
    return outcome;
  }

  if (Array.isArray(outcome)) {
    return outcome.map(formatOutcome).filter(Boolean).join(" ; ");
  }

  if (typeof outcome === "object" && "status" in outcome) {
    return `${outcome.status}${outcome.location ? ` ${outcome.location}` : ""}`;
  }

  return "";
}

async function step(name, run) {
  try {
    const outcome = await run();
    const detail = formatOutcome(outcome);
    console.log(`PASS  ${name}${detail ? `  -> ${detail}` : ""}`);
    return true;
  } catch (error) {
    failed++;
    const message = error instanceof Error ? error.message : String(error);
    console.log(`FAIL  ${name}  -> ${message}`);
    return false;
  }
}

function parseJson(response, label) {
  try {
    return JSON.parse(response.body);
  } catch {
    throw new Error(`${label} was not valid JSON`);
  }
}

function assertNoStore(response, label) {
  const cacheControl = response.headers["cache-control"] ?? "";
  assert(
    cacheControl.toLowerCase().includes("no-store"),
    `${label} expected Cache-Control to include no-store but got ${cacheControl || "(none)"}`,
  );
}

function readLocationParam(response, name) {
  const queryIndex = response.location.indexOf("?");
  const query = queryIndex === -1 ? "" : response.location.slice(queryIndex + 1);

  return new URLSearchParams(query).get(name);
}

function assertLocationParam(response, name, expected) {
  const actual = readLocationParam(response, name);
  assert(
    actual === expected,
    `expected Location parameter ${name} to be ${JSON.stringify(expected)} but got ${JSON.stringify(actual)}`,
  );
}

function createSession() {
  const jar = new Map();

  function cookieHeader() {
    return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  function storeCookies(response) {
    for (const raw of response.headers.getSetCookie()) {
      const [pair, ...attributes] = raw.split(";");
      const [name, ...rest] = pair.split("=");
      const expired = attributes.some((attribute) => /max-age=0/i.test(attribute.trim()));

      if (expired) {
        jar.delete(name.trim());
      } else {
        jar.set(name.trim(), rest.join("="));
      }
    }
  }

  async function request(path, { method = "GET", form } = {}) {
    const response = await fetch(BASE_URL + path, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
      headers: {
        Cookie: cookieHeader(),
        ...(method === "GET" ? {} : { Origin: BASE_URL }),
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
    storeCookies(response);
    return {
      status: response.status,
      location: response.headers.get("location") ?? "",
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    };
  }

  return { request };
}

async function dbSelect(table, query) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`service-role read of ${table} failed with status ${response.status}`);
  }

  const rows = await response.json();
  assert(Array.isArray(rows), `service-role read of ${table} returned a non-array response`);
  return rows;
}

async function fetchRowById(table, id) {
  const rows = await dbSelect(table, `select=*&id=eq.${encodeURIComponent(id)}`);
  assert(rows.length === 1, `expected one ${table} row for ${id}, got ${rows.length}`);
  return rows[0];
}

async function fetchServicesForVehicle(vehicleId) {
  return dbSelect("services", `select=*&vehicle_id=eq.${encodeURIComponent(vehicleId)}`);
}

async function fetchServiceByDescription(vehicleId, description) {
  const rows = await fetchServicesForVehicle(vehicleId);
  const matches = rows.filter((row) => row.description === description);
  assert(matches.length === 1, `expected one service row with the requested description, got ${matches.length}`);
  return matches[0];
}

async function fetchRowsByField(table, field, value) {
  return dbSelect(table, `select=*&${field}=eq.${encodeURIComponent(value)}`);
}

async function snapshotAccountRows(userId) {
  const [clients, vehicles, services] = await Promise.all([
    fetchRowsByField("clients", "user_id", userId),
    fetchRowsByField("vehicles", "user_id", userId),
    fetchRowsByField("services", "user_id", userId),
  ]);
  const sortById = (rows) => [...rows].sort((left, right) => String(left.id).localeCompare(String(right.id)));

  return {
    clients: sortById(clients),
    vehicles: sortById(vehicles),
    services: sortById(services),
  };
}

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }

  return JSON.stringify(value);
}

function bLeakTokens() {
  return [
    emailB,
    clientBName,
    phoneB,
    vehicleBMake,
    vehicleBModel,
    registrationB,
    serviceBDescription,
    state.clientBId,
    state.vehicleBId,
    state.serviceBId,
  ];
}

async function withUnchangedAccount(userId, label, operation) {
  const before = await snapshotAccountRows(userId);
  const response = await operation();
  const after = await snapshotAccountRows(userId);
  assert(stableStringify(before) === stableStringify(after), `account ${label} rows changed during the request`);
  return response;
}

async function withUnchangedRow(table, id, label, operation) {
  const before = await fetchRowById(table, id);
  const response = await operation();
  const after = await fetchRowById(table, id);
  assert(stableStringify(before) === stableStringify(after), `${table} row ${id} changed during ${label}`);
  return response;
}

async function signUpAndSignIn(session, email) {
  const signup = await session.request("/api/auth/signup", { method: "POST", form: { email, password } });
  assertResponse(signup, { status: 302, location: "/", locationExact: true });
  const signin = await session.request("/api/auth/signin", { method: "POST", form: { email, password } });
  assertResponse(signin, { status: 302, location: "/", locationExact: true });
  return [signup, signin];
}

async function createClientRecord(session, payload) {
  const response = await session.request("/api/clients", { method: "POST", form: payload });
  assert(response.status === 302, `client create expected 302 but got ${response.status}`);
  const match = response.location.match(CLIENT_CREATED_LOCATION);
  assert(match, `client create returned unexpected Location ${response.location || "(none)"}`);
  return { id: match[1], response };
}

async function createVehicleRecord(session, payload) {
  const response = await session.request("/api/vehicles", { method: "POST", form: payload });
  assert(response.status === 302, `vehicle create expected 302 but got ${response.status}`);
  const match = response.location.match(VEHICLE_CREATED_LOCATION);
  assert(match, `vehicle create returned unexpected Location ${response.location || "(none)"}`);
  return { id: match[1], response };
}

async function createServiceRecord(session, payload) {
  const response = await session.request("/api/services", { method: "POST", form: payload });
  assert(response.status === 302, `service create expected 302 but got ${response.status}`);
  const expectedLocation = `/vehicles/${payload.vehicle_id}?info=service-created`;
  assert(
    response.location === expectedLocation,
    `service create expected Location ${expectedLocation} but got ${response.location || "(none)"}`,
  );
  return { response };
}

async function createClientWithRow(session, payload) {
  const created = await createClientRecord(session, payload);
  const row = await fetchRowById("clients", created.id);
  return { id: created.id, row };
}

async function createVehicleWithRow(session, payload) {
  const created = await createVehicleRecord(session, payload);
  const row = await fetchRowById("vehicles", created.id);
  return { id: created.id, row };
}

async function createServiceWithRow(session, payload) {
  await createServiceRecord(session, payload);
  const row = await fetchServiceByDescription(payload.vehicle_id, payload.description);
  return { id: row.id, row };
}

async function snapshotVehicleServices(vehicleId) {
  const rows = await fetchServicesForVehicle(vehicleId);
  return [...rows].sort((left, right) => String(left.id).localeCompare(String(right.id)));
}

async function assertRowAbsent(table, id, label) {
  const rows = await fetchRowsByField(table, "id", id);
  assert(rows.length === 0, `${label} still exists with ${rows.length} row(s)`);
}

function assertStableEqual(actual, expected, label) {
  assert(stableStringify(actual) === stableStringify(expected), `${label} changed unexpectedly`);
}

const sessionA = createSession();
const sessionB = createSession();
const anonymous = createSession();

async function main() {
  const setupSteps = [
    ["account A signs up and signs in", () => signUpAndSignIn(sessionA, emailA)],
    ["account B signs up and signs in", () => signUpAndSignIn(sessionB, emailB)],
    [
      "empty account A shows the clients empty state without alerts",
      async () => {
        const response = await sessionA.request("/clients");
        assertResponse(response, {
          status: 200,
          bodyIncludes: "Nie masz jeszcze klientów.",
          bodyExcludes: 'role="alert"',
        });
        return response;
      },
    ],
    [
      "empty account A shows the vehicles empty state without alerts",
      async () => {
        const response = await sessionA.request("/vehicles");
        assertResponse(response, {
          status: 200,
          bodyIncludes: "Nie masz jeszcze aut.",
          bodyExcludes: 'role="alert"',
        });
        return response;
      },
    ],
    [
      "B client is created over HTTP and owned via DB read",
      async () => {
        const created = await createClientRecord(sessionB, { full_name: clientBName, phone: phoneB });
        const row = await fetchRowById("clients", created.id);
        assert(row.full_name === clientBName && row.phone === phoneB, "B client row does not match created values");
        assert(typeof row.user_id === "string" && row.user_id.length > 0, "B client row has no user_id");
        state.clientBId = created.id;
        state.userIdB = row.user_id;
        return created.response;
      },
    ],
    [
      "B vehicle is created over HTTP and linked to B's client",
      async () => {
        const created = await createVehicleRecord(sessionB, {
          client_id: state.clientBId,
          make: vehicleBMake,
          model: vehicleBModel,
          registration_number: registrationB,
        });
        const row = await fetchRowById("vehicles", created.id);
        assert(row.user_id === state.userIdB, "B vehicle user_id does not match B");
        assert(row.client_id === state.clientBId, "B vehicle client_id does not match B's client");
        assert(
          row.make === vehicleBMake && row.model === vehicleBModel && row.registration_number === registrationB,
          "B vehicle row does not match created values",
        );
        state.vehicleBId = created.id;
        return created.response;
      },
    ],
    [
      "B service is created over HTTP and linked to B's vehicle",
      async () => {
        const created = await createServiceRecord(sessionB, {
          vehicle_id: state.vehicleBId,
          service_date: today,
          description: serviceBDescription,
        });
        const rows = await fetchServicesForVehicle(state.vehicleBId);
        const matches = rows.filter((row) => row.description === serviceBDescription);
        assert(matches.length === 1, `expected one B service row, got ${matches.length}`);
        const row = matches[0];
        assert(row.user_id === state.userIdB, "B service user_id does not match B");
        assert(row.vehicle_id === state.vehicleBId, "B service vehicle_id does not match B's vehicle");
        assert(row.service_date === today, "B service date does not match");
        state.serviceBId = row.id;
        return created.response;
      },
    ],
    [
      "A client is created over HTTP and owned via DB read",
      async () => {
        const created = await createClientRecord(sessionA, { full_name: clientAName, phone: phoneA });
        const row = await fetchRowById("clients", created.id);
        assert(row.full_name === clientAName && row.phone === phoneA, "A client row does not match created values");
        assert(typeof row.user_id === "string" && row.user_id.length > 0, "A client row has no user_id");
        assert(row.user_id !== state.userIdB, "account A and B unexpectedly share a user_id");
        state.clientAId = created.id;
        state.userIdA = row.user_id;
        return created.response;
      },
    ],
    [
      "A vehicle is created over HTTP and linked to A's client",
      async () => {
        const created = await createVehicleRecord(sessionA, {
          client_id: state.clientAId,
          make: vehicleAMake,
          model: vehicleAModel,
          registration_number: registrationA,
        });
        const row = await fetchRowById("vehicles", created.id);
        assert(row.user_id === state.userIdA, "A vehicle user_id does not match A");
        assert(row.client_id === state.clientAId, "A vehicle client_id does not match A's client");
        assert(
          row.make === vehicleAMake && row.model === vehicleAModel && row.registration_number === registrationA,
          "A vehicle row does not match created values",
        );
        state.vehicleAId = created.id;
        return created.response;
      },
    ],
    [
      "A service is created over HTTP and linked to A's vehicle",
      async () => {
        const created = await createServiceRecord(sessionA, {
          vehicle_id: state.vehicleAId,
          service_date: today,
          description: serviceADescription,
        });
        const rows = await fetchServicesForVehicle(state.vehicleAId);
        const matches = rows.filter((row) => row.description === serviceADescription);
        assert(matches.length === 1, `expected one A service row, got ${matches.length}`);
        const row = matches[0];
        assert(row.user_id === state.userIdA, "A service user_id does not match A");
        assert(row.vehicle_id === state.vehicleAId, "A service vehicle_id does not match A's vehicle");
        assert(row.service_date === today, "A service date does not match");
        state.serviceAId = row.id;
        return created.response;
      },
    ],
  ];

  for (const [name, run] of setupSteps) {
    const ok = await step(name, run);

    if (!ok) {
      console.log("\nSetup failed; stopping before risk #1 checks");
      process.exit(1);
    }
  }

  const anonymousGets = [
    ["anonymous clients list redirects to sign-in without B data", "/clients"],
    ["anonymous vehicles list redirects to sign-in without B data", "/vehicles"],
    ["anonymous B client detail redirects to sign-in without B data", `/clients/${state.clientBId}`],
    ["anonymous B client edit redirects to sign-in without B data", `/clients/${state.clientBId}/edit`],
    ["anonymous B client delete redirects to sign-in without B data", `/clients/${state.clientBId}/delete`],
    ["anonymous B vehicle detail redirects to sign-in without B data", `/vehicles/${state.vehicleBId}`],
    ["anonymous B vehicle edit redirects to sign-in without B data", `/vehicles/${state.vehicleBId}/edit`],
    ["anonymous B vehicle delete redirects to sign-in without B data", `/vehicles/${state.vehicleBId}/delete`],
    ["anonymous B service edit redirects to sign-in without B data", `/services/${state.serviceBId}/edit`],
    ["anonymous B service delete redirects to sign-in without B data", `/services/${state.serviceBId}/delete`],
    [
      "anonymous client search with B token redirects to sign-in without B data",
      `/api/clients/search?q=${encodeURIComponent(tokenB)}`,
    ],
  ];

  for (const [name, path] of anonymousGets) {
    await step(name, async () => {
      const response = await anonymous.request(path);
      assertResponse(response, {
        status: 302,
        location: "/auth/signin",
        locationExact: true,
        bodyExcludes: bLeakTokens(),
      });
      return response;
    });
  }

  const anonymousPosts = [
    [
      "anonymous B client edit POST redirects to sign-in without B data",
      `/clients/${state.clientBId}/edit`,
      { full_name: "Anon Klient", phone: "+48 000 000 000" },
    ],
    [
      "anonymous B vehicle edit POST redirects to sign-in without B data",
      `/vehicles/${state.vehicleBId}/edit`,
      {
        client_id: state.clientBId,
        make: "Anon Marka",
        model: "Anon Model",
        registration_number: registrationAnonymous,
      },
    ],
    [
      "anonymous B service edit POST redirects to sign-in without B data",
      `/services/${state.serviceBId}/edit`,
      { service_date: today, description: "Anon serwis" },
    ],
    ["anonymous B client delete POST redirects to sign-in without B data", `/clients/${state.clientBId}/delete`],
    ["anonymous B vehicle delete POST redirects to sign-in without B data", `/vehicles/${state.vehicleBId}/delete`],
    ["anonymous B service delete POST redirects to sign-in without B data", `/services/${state.serviceBId}/delete`],
    [
      "anonymous client create POST redirects to sign-in without B data",
      "/api/clients",
      { full_name: "Anon Klient", phone: "+48 000 000 000" },
    ],
    [
      "anonymous vehicle create POST redirects to sign-in without B data",
      "/api/vehicles",
      {
        client_id: state.clientBId,
        make: "Anon Marka",
        model: "Anon Model",
        registration_number: registrationAnonymous,
      },
    ],
    [
      "anonymous service create POST redirects to sign-in without B data",
      "/api/services",
      { vehicle_id: state.vehicleBId, service_date: today, description: "Anon serwis" },
    ],
  ];

  for (const [name, path, form] of anonymousPosts) {
    await step(name, async () => {
      const response = await anonymous.request(path, { method: "POST", form });
      assertResponse(response, {
        status: 302,
        location: "/auth/signin",
        locationExact: true,
        bodyExcludes: bLeakTokens(),
      });
      return response;
    });
  }

  const crossReads = [
    ["A GET B client detail returns 404 without B data", `/clients/${state.clientBId}`],
    ["A GET B client edit returns 404 without B data", `/clients/${state.clientBId}/edit`],
    ["A GET B client delete returns 404 without B data", `/clients/${state.clientBId}/delete`],
    ["A GET B vehicle detail returns 404 without B data", `/vehicles/${state.vehicleBId}`],
    ["A GET B vehicle edit returns 404 without B data", `/vehicles/${state.vehicleBId}/edit`],
    ["A GET B vehicle delete returns 404 without B data", `/vehicles/${state.vehicleBId}/delete`],
    ["A GET B service edit returns 404 without B data", `/services/${state.serviceBId}/edit`],
    ["A GET B service delete returns 404 without B data", `/services/${state.serviceBId}/delete`],
  ];

  for (const [name, path] of crossReads) {
    await step(name, async () => {
      const response = await sessionA.request(path);
      assertResponse(response, { status: 404, bodyExcludes: bLeakTokens() });
      return response;
    });
  }

  await step("A POST valid client edit for B returns 404 without mutating B", async () => {
    const response = await withUnchangedAccount(state.userIdB, "B", () =>
      sessionA.request(`/clients/${state.clientBId}/edit`, {
        method: "POST",
        form: { full_name: `Przejęty ${clientBName}`, phone: "+48 000 000 000" },
      }),
    );
    assertResponse(response, { status: 404, bodyExcludes: bLeakTokens() });
    return response;
  });

  await step("A POST valid vehicle edit for B returns 404 without mutating B", async () => {
    const response = await withUnchangedAccount(state.userIdB, "B", () =>
      sessionA.request(`/vehicles/${state.vehicleBId}/edit`, {
        method: "POST",
        form: {
          client_id: state.clientBId,
          make: `Przejęta ${vehicleBMake}`,
          model: `Przejęty ${vehicleBModel}`,
          registration_number: registrationBUpdate,
        },
      }),
    );
    assertResponse(response, { status: 404, bodyExcludes: bLeakTokens() });
    return response;
  });

  await step("A POST valid service edit for B returns 404 without mutating B", async () => {
    const response = await withUnchangedAccount(state.userIdB, "B", () =>
      sessionA.request(`/services/${state.serviceBId}/edit`, {
        method: "POST",
        form: { service_date: today, description: `Przejęta ${serviceBDescription}` },
      }),
    );
    assertResponse(response, { status: 404, bodyExcludes: bLeakTokens() });
    return response;
  });

  const crossDeletes = [
    ["A POST client delete for B returns 404 without mutating B", `/clients/${state.clientBId}/delete`],
    ["A POST vehicle delete for B returns 404 without mutating B", `/vehicles/${state.vehicleBId}/delete`],
    ["A POST service delete for B returns 404 without mutating B", `/services/${state.serviceBId}/delete`],
  ];

  for (const [name, path] of crossDeletes) {
    await step(name, async () => {
      const response = await withUnchangedAccount(state.userIdB, "B", () => sessionA.request(path, { method: "POST" }));
      assertResponse(response, { status: 404, bodyExcludes: bLeakTokens() });
      return response;
    });
  }

  await step("A POST invalid client edit for B returns 400 without mutating B", async () => {
    const response = await withUnchangedAccount(state.userIdB, "B", () =>
      sessionA.request(`/clients/${state.clientBId}/edit`, {
        method: "POST",
        form: { full_name: "", phone: "" },
      }),
    );
    assertResponse(response, {
      status: 400,
      bodyIncludes: ['role="alert"', INVALID_FORM_ALERT],
    });
    return response;
  });

  await step("A POST invalid vehicle edit for B returns 400 without mutating B", async () => {
    const response = await withUnchangedAccount(state.userIdB, "B", () =>
      sessionA.request(`/vehicles/${state.vehicleBId}/edit`, {
        method: "POST",
        form: {
          client_id: state.clientBId,
          make: "",
          model: "",
          registration_number: "",
        },
      }),
    );
    assertResponse(response, {
      status: 400,
      bodyIncludes: ['role="alert"', INVALID_FORM_ALERT],
    });
    return response;
  });

  await step("A POST invalid service edit for B returns 404 without mutating B", async () => {
    const response = await withUnchangedAccount(state.userIdB, "B", () =>
      sessionA.request(`/services/${state.serviceBId}/edit`, {
        method: "POST",
        form: { service_date: "2999-12-31", description: "" },
      }),
    );
    assertResponse(response, { status: 404, bodyExcludes: bLeakTokens() });
    return response;
  });

  await step("A clients list hides B's data and shows A's client", async () => {
    const response = await sessionA.request("/clients");
    assertResponse(response, {
      status: 200,
      bodyIncludes: clientAName,
      bodyExcludes: [...bLeakTokens(), 'role="alert"', "Nie masz jeszcze klientów."],
    });
    return response;
  });

  await step("A vehicles list hides B's data and shows A's vehicle", async () => {
    const response = await sessionA.request("/vehicles");
    assertResponse(response, {
      status: 200,
      bodyIncludes: [registrationA, clientAName],
      bodyExcludes: [...bLeakTokens(), 'role="alert"', "Nie masz jeszcze aut."],
    });
    return response;
  });

  await step("A clients list filtered by B's phone fragment shows no B records", async () => {
    const response = await sessionA.request(`/clients?q=${encodeURIComponent(phoneFragmentB)}`);
    assertResponse(response, {
      status: 200,
      bodyIncludes: "Brak klientów pasujących do frazy.",
      bodyExcludes: [...bLeakTokens(), 'role="alert"'],
    });
    return response;
  });

  await step("A vehicles list filtered by B's registration shows no B records", async () => {
    const response = await sessionA.request(`/vehicles?q=${encodeURIComponent(registrationB)}`);
    assertResponse(response, {
      status: 200,
      bodyIncludes: "Brak aut pasujących do frazy.",
      bodyExcludes: [
        'role="alert"',
        clientBName,
        phoneB,
        vehicleBModel,
        state.clientBId,
        state.vehicleBId,
        state.serviceBId,
      ],
    });
    return response;
  });

  await step("A client search with B's name fragment returns no B data", async () => {
    const response = await sessionA.request(`/api/clients/search?q=${encodeURIComponent(tokenB)}`);
    assertResponse(response, { status: 200, bodyExcludes: bLeakTokens() });
    const parsed = parseJson(response, "client search response");
    assert(Array.isArray(parsed.clients), "client search response has no clients array");
    assert(parsed.clients.length === 0, `expected no clients for B's name fragment, got ${parsed.clients.length}`);
    return response;
  });

  await step("A client search with B's phone fragment returns no B data", async () => {
    const response = await sessionA.request(`/api/clients/search?q=${encodeURIComponent(phoneFragmentB)}`);
    assertResponse(response, { status: 200, bodyExcludes: bLeakTokens() });
    const parsed = parseJson(response, "client search response");
    assert(Array.isArray(parsed.clients), "client search response has no clients array");
    assert(parsed.clients.length === 0, `expected no clients for B's phone fragment, got ${parsed.clients.length}`);
    return response;
  });

  await step("A client search returns A's own client", async () => {
    const response = await sessionA.request(`/api/clients/search?q=${encodeURIComponent(tokenA)}`);
    assertResponse(response, {
      status: 200,
      bodyIncludes: [clientAName, state.clientAId],
      bodyExcludes: bLeakTokens(),
    });
    const parsed = parseJson(response, "client search response");
    assert(Array.isArray(parsed.clients), "client search response has no clients array");
    assert(
      parsed.clients.some((client) => client && client.id === state.clientAId && client.full_name === clientAName),
      "A's client is missing from client search results",
    );
    return response;
  });

  await step("A creating a vehicle for B's client is rejected without a new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/vehicles", {
        method: "POST",
        form: {
          client_id: state.clientBId,
          make: "Cross Marka",
          model: "Cross Model",
          registration_number: registrationAttempt,
        },
      }),
    );
    assertResponse(response, {
      status: 302,
      location: "/vehicles/new?",
      locationIncludes: [`client=${state.clientBId}`, "error="],
    });
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 200,
      bodyIncludes: ['role="alert"', CLIENT_NOT_FOUND_ALERT],
      bodyExcludes: bLeakTokens(),
    });
    const rows = await fetchRowsByField("vehicles", "registration_number", registrationAttempt);
    assert(rows.length === 0, `rejected vehicle create inserted ${rows.length} row(s)`);
    return formPage;
  });

  await step("A creating a service for B's vehicle is rejected without a new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/services", {
        method: "POST",
        form: {
          vehicle_id: state.vehicleBId,
          service_date: today,
          description: crossServiceDescription,
        },
      }),
    );
    assertResponse(response, {
      status: 302,
      location: "/services/new?",
      locationIncludes: [`vehicle=${state.vehicleBId}`, "error="],
    });
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 404,
      bodyIncludes: ['role="alert"', VEHICLE_NOT_FOUND_ALERT],
      bodyExcludes: bLeakTokens(),
    });
    const rows = await fetchRowsByField("services", "description", crossServiceDescription);
    assert(rows.length === 0, `rejected service create inserted ${rows.length} row(s)`);
    return formPage;
  });

  await step("A changing own vehicle owner to B's client returns 400 and leaves the vehicle unchanged", async () => {
    const before = await fetchRowById("vehicles", state.vehicleAId);
    const response = await sessionA.request(`/vehicles/${state.vehicleAId}/edit`, {
      method: "POST",
      form: {
        client_id: state.clientBId,
        make: vehicleAMake,
        model: vehicleAModel,
        registration_number: registrationA,
      },
    });
    assertResponse(response, {
      status: 400,
      bodyIncludes: ['role="alert"', CLIENT_NOT_FOUND_ALERT],
    });
    const after = await fetchRowById("vehicles", state.vehicleAId);
    assert(stableStringify(after) === stableStringify(before), "own vehicle row changed after rejected owner edit");
    assert(after.client_id === state.clientAId, "own vehicle client_id changed");
    assert(
      after.make === vehicleAMake &&
        after.model === vehicleAModel &&
        after.registration_number === registrationA &&
        after.user_id === state.userIdA,
      "own vehicle fields changed after rejected owner edit",
    );
    return response;
  });

  await step("risk #5: clients list ignores wrong-page and unknown info codes", async () => {
    const wrongPage = await sessionA.request("/clients?info=client-created");
    assertResponse(wrongPage, {
      status: 200,
      bodyExcludes: ["client-created", CLIENT_CREATED_FOR_VEHICLE_INFO, CLIENT_CREATED_INFO],
    });
    const unknown = await sessionA.request(`/clients?info=${p4UnknownInfoCode}`);
    assertResponse(unknown, {
      status: 200,
      bodyExcludes: [p4UnknownInfoCode],
    });
    return [wrongPage, unknown];
  });

  await step("risk #5: new pages ignore unknown errors and lists ignore wrong-page errors", async () => {
    const unknownErrorQuery = encodeURIComponent(p4UnknownErrorText);
    const clientsNew = await sessionA.request(`/clients/new?error=${unknownErrorQuery}`);
    assertResponse(clientsNew, {
      status: 200,
      bodyExcludes: ['role="alert"', p4UnknownErrorText, "p4-unknown-error-marker"],
    });
    const vehiclesNew = await sessionA.request(`/vehicles/new?error=${unknownErrorQuery}`);
    assertResponse(vehiclesNew, {
      status: 200,
      bodyExcludes: ['role="alert"', p4UnknownErrorText, "p4-unknown-error-marker"],
    });
    const servicesNew = await sessionA.request(`/services/new?vehicle=${state.vehicleAId}&error=${unknownErrorQuery}`);
    assertResponse(servicesNew, {
      status: 200,
      bodyExcludes: ['role="alert"', p4UnknownErrorText, "p4-unknown-error-marker"],
    });
    const listWrongPage = await sessionA.request(`/clients?error=${encodeURIComponent(INVALID_FORM_ALERT)}`);
    assertResponse(listWrongPage, {
      status: 200,
      bodyExcludes: ['role="alert"', INVALID_FORM_ALERT],
    });
    return [clientsNew, vehiclesNew, servicesNew, listWrongPage];
  });

  await step("risk #5: invalid list filters return 200 with validation alerts", async () => {
    const invalidQuery = encodeURIComponent("a,b");
    const clients = await sessionA.request(`/clients?q=${invalidQuery}`);
    assertResponse(clients, {
      status: 200,
      bodyIncludes: ['role="alert"', LIST_FILTER_INVALID_ALERT],
    });
    const vehicles = await sessionA.request(`/vehicles?q=${invalidQuery}`);
    assertResponse(vehicles, {
      status: 200,
      bodyIncludes: ['role="alert"', LIST_FILTER_INVALID_ALERT],
    });
    const services = await sessionA.request(`/vehicles/${state.vehicleAId}?from=2026-12-31&to=2026-01-01`);
    assertResponse(services, {
      status: 200,
      bodyIncludes: ['role="alert"', SERVICE_FILTER_INVALID_ALERT],
    });
    return [clients, vehicles, services];
  });

  const invalidSearchCases = [
    ["forbidden character", "bad,q"],
    ["overlong query", "x".repeat(101)],
  ];

  for (const [label, query] of invalidSearchCases) {
    await step(`risk #5: client search rejects invalid q (${label}) with 400 JSON and no-store`, async () => {
      const response = await sessionA.request(`/api/clients/search?q=${encodeURIComponent(query)}`);
      assertResponse(response, {
        status: 400,
        bodyIncludes: LIST_FILTER_INVALID_ALERT,
      });
      assertNoStore(response, "invalid client search");
      const parsed = parseJson(response, "client search error response");
      assert(
        parsed.error === LIST_FILTER_INVALID_ALERT,
        `client search error response has unexpected error field: ${JSON.stringify(parsed.error)}`,
      );
      return response;
    });
  }

  await step(
    "risk #5: client search with valid q and no matches returns 200 JSON empty list with no-store",
    async () => {
      const noHitQuery = `p4-no-hit-${tokenA}`;
      const response = await sessionA.request(`/api/clients/search?q=${encodeURIComponent(noHitQuery)}`);
      assertResponse(response, { status: 200 });
      assertNoStore(response, "client search with no matches");
      const parsed = parseJson(response, "client search response");
      assert(Array.isArray(parsed.clients), "client search response has no clients array");
      assert(parsed.clients.length === 0, `expected no clients for an unmatched query, got ${parsed.clients.length}`);
      assert(parsed.error === undefined, "client search success response unexpectedly has an error field");
      return response;
    },
  );

  await step("risk #5: client search with valid q and matches returns 200 JSON with no-store", async () => {
    const response = await sessionA.request(`/api/clients/search?q=${encodeURIComponent(tokenA)}`);
    assertResponse(response, {
      status: 200,
      bodyIncludes: clientAName,
    });
    assertNoStore(response, "client search with matches");
    const parsed = parseJson(response, "client search response");
    assert(Array.isArray(parsed.clients), "client search response has no clients array");
    assert(
      parsed.clients.some((client) => client && client.id === state.clientAId && client.full_name === clientAName),
      "A's client is missing from client search results",
    );
    assert(parsed.error === undefined, "client search success response unexpectedly has an error field");
    return response;
  });

  await step("risk #5: invalid client create redirects with validation alert and no new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/clients", {
        method: "POST",
        form: { full_name: "", phone: "" },
      }),
    );
    assertResponse(response, { status: 302, location: "/clients/new?" });
    assertLocationParam(response, "error", INVALID_FORM_ALERT);
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 200,
      bodyIncludes: ['role="alert"', INVALID_FORM_ALERT],
    });
    return formPage;
  });

  await step("risk #5: invalid vehicle create redirects with validation alert and no new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/vehicles", {
        method: "POST",
        form: {
          client_id: state.clientAId,
          make: "",
          model: "",
          registration_number: "",
        },
      }),
    );
    assertResponse(response, { status: 302, location: "/vehicles/new?" });
    assertLocationParam(response, "client", state.clientAId);
    assertLocationParam(response, "error", INVALID_FORM_ALERT);
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 200,
      bodyIncludes: ['role="alert"', INVALID_FORM_ALERT],
    });
    return formPage;
  });

  await step("risk #5: invalid service create redirects with validation alert and no new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/services", {
        method: "POST",
        form: { vehicle_id: state.vehicleAId, service_date: today, description: "" },
      }),
    );
    assertResponse(response, { status: 302, location: "/services/new?" });
    assertLocationParam(response, "vehicle", state.vehicleAId);
    assertLocationParam(response, "error", INVALID_FORM_ALERT);
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 200,
      bodyIncludes: ['role="alert"', INVALID_FORM_ALERT],
    });
    return formPage;
  });

  await step("risk #5: client create returns created info, renders confirmation and persists row", async () => {
    const created = await createClientRecord(sessionA, {
      full_name: p4ClientName,
      phone: p4ClientPhone,
    });
    assertResponse(created.response, {
      status: 302,
      location: `/clients/${created.id}?info=created`,
      locationExact: true,
    });
    const page = await sessionA.request(created.response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [CLIENT_CREATED_INFO, p4ClientName],
      bodyExcludes: ['role="alert"'],
    });
    const row = await fetchRowById("clients", created.id);
    assert(
      row.full_name === p4ClientName && row.phone === p4ClientPhone,
      "P4 client row does not match created values",
    );
    assert(row.user_id === state.userIdA, "P4 client row user_id does not match account A");
    state.p4ClientId = created.id;
    state.p4ClientCreatedAt = row.created_at;
    return page;
  });

  await step(
    "risk #5: client invalid edit returns 400 with alert and preserved values without mutating the row",
    async () => {
      const response = await withUnchangedRow("clients", state.p4ClientId, "invalid client edit", () =>
        sessionA.request(`/clients/${state.p4ClientId}/edit`, {
          method: "POST",
          form: { full_name: p4InvalidClientName, phone: p4ClientPhone },
        }),
      );
      assertResponse(response, {
        status: 400,
        bodyIncludes: [
          'role="alert"',
          INVALID_FORM_ALERT,
          `value="${p4InvalidClientName}"`,
          `value="${p4ClientPhone}"`,
        ],
      });
      return response;
    },
  );

  await step("risk #5: client edit with NUL returns 500 with save-failed alert without mutating the row", async () => {
    const response = await withUnchangedRow("clients", state.p4ClientId, "NUL client edit", () =>
      sessionA.request(`/clients/${state.p4ClientId}/edit`, {
        method: "POST",
        form: { full_name: `P4\u0000${tokenA}`, phone: p4ClientPhone },
      }),
    );
    assertResponse(response, {
      status: 500,
      bodyIncludes: ['role="alert"', RECORD_SAVE_FAILED_ALERT],
    });
    return response;
  });

  await step(
    "risk #5: client update returns client-updated info, renders confirmation and persists new values",
    async () => {
      const response = await sessionA.request(`/clients/${state.p4ClientId}/edit`, {
        method: "POST",
        form: { full_name: p4ClientNameUpdated, phone: p4ClientPhoneUpdated },
      });
      assertResponse(response, {
        status: 303,
        location: `/clients/${state.p4ClientId}?info=client-updated`,
        locationExact: true,
      });
      const page = await sessionA.request(response.location);
      assertResponse(page, {
        status: 200,
        bodyIncludes: [CLIENT_UPDATED_INFO, p4ClientNameUpdated],
        bodyExcludes: ['role="alert"'],
      });
      const row = await fetchRowById("clients", state.p4ClientId);
      assert(
        row.full_name === p4ClientNameUpdated && row.phone === p4ClientPhoneUpdated,
        "P4 client row was not updated with submitted values",
      );
      assert(row.user_id === state.userIdA, "P4 client user_id changed after update");
      assert(row.created_at === state.p4ClientCreatedAt, "P4 client created_at changed after update");
      return page;
    },
  );

  await step("risk #5: client delete returns client-deleted info, renders confirmation and removes row", async () => {
    const response = await sessionA.request(`/clients/${state.p4ClientId}/delete`, { method: "POST" });
    assertResponse(response, {
      status: 303,
      location: "/clients?info=client-deleted",
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: CLIENT_DELETED_INFO,
      bodyExcludes: ['role="alert"'],
    });
    const rows = await fetchRowsByField("clients", "id", state.p4ClientId);
    assert(rows.length === 0, `deleted P4 client still has ${rows.length} row(s)`);
    return page;
  });

  await step("risk #5: client create with return=vehicle returns client-created info and persists row", async () => {
    const response = await sessionA.request("/api/clients", {
      method: "POST",
      form: { full_name: p4ReturnClientName, phone: p4ReturnClientPhone, return: "vehicle" },
    });
    assert(response.status === 302, `client create with return expected 302 but got ${response.status}`);
    const match = response.location.match(CLIENT_CREATED_FOR_VEHICLE_LOCATION);
    assert(match, `client create with return returned unexpected Location ${response.location || "(none)"}`);
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [CLIENT_CREATED_FOR_VEHICLE_INFO],
      bodyExcludes: ['role="alert"'],
    });
    const row = await fetchRowById("clients", match[1]);
    assert(
      row.full_name === p4ReturnClientName && row.phone === p4ReturnClientPhone,
      "P4 return-client row does not match created values",
    );
    assert(row.user_id === state.userIdA, "P4 return-client user_id does not match account A");
    state.p4ReturnClientId = match[1];
    return page;
  });

  await step(
    "risk #5: vehicle create returns vehicle-created info, renders confirmation and persists row",
    async () => {
      const created = await createVehicleRecord(sessionA, {
        client_id: state.clientAId,
        make: p4VehicleMake,
        model: p4VehicleModel,
        registration_number: p4VehicleRegistration,
      });
      assertResponse(created.response, {
        status: 302,
        location: `/vehicles/${created.id}?info=vehicle-created`,
        locationExact: true,
      });
      const page = await sessionA.request(created.response.location);
      assertResponse(page, {
        status: 200,
        bodyIncludes: [VEHICLE_CREATED_INFO, p4VehicleMake, p4VehicleRegistration],
        bodyExcludes: ['role="alert"'],
      });
      const row = await fetchRowById("vehicles", created.id);
      assert(
        row.user_id === state.userIdA &&
          row.client_id === state.clientAId &&
          row.make === p4VehicleMake &&
          row.model === p4VehicleModel &&
          row.registration_number === p4VehicleRegistration,
        "P4 vehicle row does not match created values",
      );
      state.p4VehicleId = created.id;
      state.p4VehicleCreatedAt = row.created_at;
      return page;
    },
  );

  await step("risk #5: duplicate registration variant create returns duplicate alert without a new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/vehicles", {
        method: "POST",
        form: {
          client_id: state.clientAId,
          make: `P4 duplikat ${tokenA}`,
          model: p4VehicleModel,
          registration_number: p4DuplicateRegistration,
        },
      }),
    );
    assertResponse(response, {
      status: 302,
      location: "/vehicles/new?",
    });
    assertLocationParam(response, "client", state.clientAId);
    assertLocationParam(response, "error", DUPLICATE_REGISTRATION_ALERT);
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 200,
      bodyIncludes: ['role="alert"', DUPLICATE_REGISTRATION_ALERT],
    });
    const rows = await fetchRowsByField("vehicles", "registration_number", p4DuplicateRegistration);
    assert(rows.length === 0, `duplicate vehicle create inserted ${rows.length} row(s)`);
    return formPage;
  });

  await step(
    "risk #5: vehicle invalid edit returns 400 with alert and preserved values without mutating the row",
    async () => {
      const response = await withUnchangedRow("vehicles", state.p4VehicleId, "invalid vehicle edit", () =>
        sessionA.request(`/vehicles/${state.p4VehicleId}/edit`, {
          method: "POST",
          form: {
            client_id: state.clientAId,
            make: p4InvalidVehicleMake,
            model: p4VehicleModel,
            registration_number: p4VehicleRegistration,
          },
        }),
      );
      assertResponse(response, {
        status: 400,
        bodyIncludes: [
          'role="alert"',
          INVALID_FORM_ALERT,
          `value="${p4InvalidVehicleMake}"`,
          `value="${p4VehicleModel}"`,
          `value="${p4VehicleRegistration}"`,
        ],
      });
      return response;
    },
  );

  await step("risk #5: vehicle edit with NUL returns 500 with save-failed alert without mutating the row", async () => {
    const response = await withUnchangedRow("vehicles", state.p4VehicleId, "NUL vehicle edit", () =>
      sessionA.request(`/vehicles/${state.p4VehicleId}/edit`, {
        method: "POST",
        form: {
          client_id: state.clientAId,
          make: `P4\u0000${tokenA}`,
          model: p4VehicleModel,
          registration_number: p4VehicleRegistration,
        },
      }),
    );
    assertResponse(response, {
      status: 500,
      bodyIncludes: ['role="alert"', RECORD_SAVE_FAILED_ALERT],
    });
    return response;
  });

  await step(
    "risk #5: vehicle update returns vehicle-updated info, renders confirmation and persists new values",
    async () => {
      const response = await sessionA.request(`/vehicles/${state.p4VehicleId}/edit`, {
        method: "POST",
        form: {
          client_id: state.clientAId,
          make: p4VehicleMakeUpdated,
          model: p4VehicleModelUpdated,
          registration_number: p4VehicleRegistrationUpdated,
        },
      });
      assertResponse(response, {
        status: 303,
        location: `/vehicles/${state.p4VehicleId}?info=vehicle-updated`,
        locationExact: true,
      });
      const page = await sessionA.request(response.location);
      assertResponse(page, {
        status: 200,
        bodyIncludes: [VEHICLE_UPDATED_INFO, p4VehicleMakeUpdated, p4VehicleRegistrationUpdated],
        bodyExcludes: ['role="alert"'],
      });
      const row = await fetchRowById("vehicles", state.p4VehicleId);
      assert(
        row.make === p4VehicleMakeUpdated &&
          row.model === p4VehicleModelUpdated &&
          row.registration_number === p4VehicleRegistrationUpdated &&
          row.client_id === state.clientAId &&
          row.user_id === state.userIdA &&
          row.created_at === state.p4VehicleCreatedAt,
        "P4 vehicle row was not updated as expected",
      );
      return page;
    },
  );

  await step("risk #5: vehicle delete returns vehicle-deleted info, renders confirmation and removes row", async () => {
    const response = await sessionA.request(`/vehicles/${state.p4VehicleId}/delete`, { method: "POST" });
    assertResponse(response, {
      status: 303,
      location: `/clients/${state.clientAId}?info=vehicle-deleted`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: VEHICLE_DELETED_INFO,
      bodyExcludes: ['role="alert"'],
    });
    const rows = await fetchRowsByField("vehicles", "id", state.p4VehicleId);
    assert(rows.length === 0, `deleted P4 vehicle still has ${rows.length} row(s)`);
    return page;
  });

  await step(
    "risk #5: service create returns service-created info, renders confirmation and persists row",
    async () => {
      const vehicle = await createVehicleRecord(sessionA, {
        client_id: state.clientAId,
        make: p4ServiceVehicleMake,
        model: p4ServiceVehicleModel,
        registration_number: p4ServiceVehicleRegistration,
      });
      const service = await createServiceRecord(sessionA, {
        vehicle_id: vehicle.id,
        service_date: today,
        description: p4ServiceDescription,
      });
      assertResponse(service.response, {
        status: 302,
        location: `/vehicles/${vehicle.id}?info=service-created`,
        locationExact: true,
      });
      const page = await sessionA.request(service.response.location);
      assertResponse(page, {
        status: 200,
        bodyIncludes: [SERVICE_CREATED_INFO, p4ServiceDescription],
        bodyExcludes: ['role="alert"'],
      });
      const row = await fetchServiceByDescription(vehicle.id, p4ServiceDescription);
      assert(
        row.user_id === state.userIdA &&
          row.vehicle_id === vehicle.id &&
          row.service_date === today &&
          row.description === p4ServiceDescription,
        "P4 service row does not match created values",
      );
      state.p4ServiceVehicleId = vehicle.id;
      state.p4ServiceId = row.id;
      state.p4ServiceCreatedAt = row.created_at;
      return page;
    },
  );

  await step(
    "risk #5: service invalid edit returns 400 with alert and preserved values without mutating the row",
    async () => {
      const invalidDescription = `P4 przyszła data ${tokenA}`;
      const response = await withUnchangedRow("services", state.p4ServiceId, "invalid service edit", () =>
        sessionA.request(`/services/${state.p4ServiceId}/edit`, {
          method: "POST",
          form: { service_date: "2999-12-31", description: invalidDescription },
        }),
      );
      assertResponse(response, {
        status: 400,
        bodyIncludes: ['role="alert"', SERVICE_DATE_INVALID_ALERT, 'value="2999-12-31"', invalidDescription],
      });
      return response;
    },
  );

  await step("risk #5: service edit with NUL returns 500 with save-failed alert without mutating the row", async () => {
    const response = await withUnchangedRow("services", state.p4ServiceId, "NUL service edit", () =>
      sessionA.request(`/services/${state.p4ServiceId}/edit`, {
        method: "POST",
        form: { service_date: today, description: `P4\u0000${tokenA}` },
      }),
    );
    assertResponse(response, {
      status: 500,
      bodyIncludes: ['role="alert"', RECORD_SAVE_FAILED_ALERT],
    });
    return response;
  });

  await step("risk #5: service create with future date returns date alert without a new row", async () => {
    const response = await withUnchangedAccount(state.userIdA, "A", () =>
      sessionA.request("/api/services", {
        method: "POST",
        form: {
          vehicle_id: state.p4ServiceVehicleId,
          service_date: "2999-12-31",
          description: p4FutureServiceDescription,
        },
      }),
    );
    assertResponse(response, {
      status: 302,
      location: "/services/new?",
    });
    assertLocationParam(response, "vehicle", state.p4ServiceVehicleId);
    assertLocationParam(response, "error", SERVICE_DATE_INVALID_ALERT);
    const formPage = await sessionA.request(response.location);
    assertResponse(formPage, {
      status: 200,
      bodyIncludes: ['role="alert"', SERVICE_DATE_INVALID_ALERT],
    });
    const rows = await fetchRowsByField("services", "description", p4FutureServiceDescription);
    assert(rows.length === 0, `future-dated service create inserted ${rows.length} row(s)`);
    return formPage;
  });

  await step(
    "risk #5: service update returns service-updated info, renders confirmation and persists new values",
    async () => {
      const response = await sessionA.request(`/services/${state.p4ServiceId}/edit`, {
        method: "POST",
        form: { service_date: p4PastDate, description: p4ServiceDescriptionUpdated },
      });
      assertResponse(response, {
        status: 303,
        location: `/vehicles/${state.p4ServiceVehicleId}?info=service-updated`,
        locationExact: true,
      });
      const page = await sessionA.request(response.location);
      assertResponse(page, {
        status: 200,
        bodyIncludes: [SERVICE_UPDATED_INFO, p4ServiceDescriptionUpdated],
        bodyExcludes: ['role="alert"'],
      });
      const row = await fetchRowById("services", state.p4ServiceId);
      assert(
        row.service_date === p4PastDate &&
          row.description === p4ServiceDescriptionUpdated &&
          row.vehicle_id === state.p4ServiceVehicleId &&
          row.user_id === state.userIdA &&
          row.created_at === state.p4ServiceCreatedAt,
        "P4 service row was not updated as expected",
      );
      return page;
    },
  );

  await step("risk #5: service delete returns service-deleted info, renders confirmation and removes row", async () => {
    const response = await sessionA.request(`/services/${state.p4ServiceId}/delete`, { method: "POST" });
    assertResponse(response, {
      status: 303,
      location: `/vehicles/${state.p4ServiceVehicleId}?info=service-deleted`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: SERVICE_DELETED_INFO,
      bodyExcludes: ['role="alert"'],
    });
    const rows = await fetchRowsByField("services", "id", state.p4ServiceId);
    assert(rows.length === 0, `deleted P4 service still has ${rows.length} row(s)`);
    return page;
  });

  await step("risk #6: vehicle owner change keeps both services and updates ownership pages", async () => {
    const currentOwner = await createClientWithRow(sessionA, {
      full_name: `P5 właściciel C1 ${tokenA}`,
      phone: `+48 710 ${shortDigits}`,
    });
    const newOwner = await createClientWithRow(sessionA, {
      full_name: `P5 właściciel C2 ${tokenA}`,
      phone: `+48 711 ${shortDigits}`,
    });
    const make = `P5 właściciel marka ${tokenA}`;
    const model = `P5 właściciel model ${tokenA}`;
    const registration = `P5O${plateSuffix}`;
    const vehicle = await createVehicleWithRow(sessionA, {
      client_id: currentOwner.id,
      make,
      model,
      registration_number: registration,
    });
    const serviceOneDescription = `P5 właściciel usługa 1 ${tokenA}`;
    const serviceTwoDescription = `P5 właściciel usługa 2 ${tokenA}`;
    const serviceOne = await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-01-10",
      description: serviceOneDescription,
    });
    const serviceTwo = await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-02-11",
      description: serviceTwoDescription,
    });
    const vehicleBefore = await fetchRowById("vehicles", vehicle.id);
    const servicesBefore = await snapshotVehicleServices(vehicle.id);
    assert(
      servicesBefore.length === 2 &&
        servicesBefore.some((row) => row.id === serviceOne.id) &&
        servicesBefore.some((row) => row.id === serviceTwo.id),
      `owner-change fixture expected two services for the vehicle, got ${servicesBefore.length}`,
    );

    const updatedMake = `P5 właściciel marka nowa ${tokenA}`;
    const updatedModel = `P5 właściciel model nowy ${tokenA}`;
    const updatedRegistration = `P5N${plateSuffix}`;
    const response = await sessionA.request(`/vehicles/${vehicle.id}/edit`, {
      method: "POST",
      form: {
        client_id: newOwner.id,
        make: updatedMake,
        model: updatedModel,
        registration_number: updatedRegistration,
      },
    });
    assertResponse(response, {
      status: 303,
      location: `/vehicles/${vehicle.id}?info=vehicle-updated`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [
        VEHICLE_UPDATED_INFO,
        updatedMake,
        updatedModel,
        updatedRegistration,
        newOwner.row.full_name,
        serviceOneDescription,
        serviceTwoDescription,
      ],
      bodyExcludes: ['role="alert"'],
    });

    const vehicleAfter = await fetchRowById("vehicles", vehicle.id);
    assert(vehicleAfter.client_id === newOwner.id, "owner-change vehicle client_id was not updated to C2");
    assert(
      vehicleAfter.make === updatedMake &&
        vehicleAfter.model === updatedModel &&
        vehicleAfter.registration_number === updatedRegistration,
      "owner-change vehicle fields do not match submitted values",
    );
    assert(vehicleAfter.user_id === vehicleBefore.user_id, "owner-change vehicle user_id changed");
    assert(vehicleAfter.user_id === state.userIdA, "owner-change vehicle is not owned by account A");
    assert(vehicleAfter.created_at === vehicleBefore.created_at, "owner-change vehicle created_at changed");

    const servicesAfter = await snapshotVehicleServices(vehicle.id);
    assertStableEqual(servicesAfter, servicesBefore, "owner-change services");
    assert(servicesAfter.length === 2, `owner-change expected two services after update, got ${servicesAfter.length}`);

    const newOwnerPage = await sessionA.request(`/clients/${newOwner.id}`);
    assertResponse(newOwnerPage, {
      status: 200,
      bodyIncludes: [updatedRegistration, updatedMake, updatedModel],
      bodyExcludes: ['role="alert"'],
    });
    const previousOwnerPage = await sessionA.request(`/clients/${currentOwner.id}`);
    assertResponse(previousOwnerPage, {
      status: 200,
      bodyIncludes: [currentOwner.row.full_name],
      bodyExcludes: [updatedRegistration, updatedMake, updatedModel, 'role="alert"'],
    });
    return page;
  });

  await step("risk #6: exact client edit persists name and phone with technical columns unchanged", async () => {
    const created = await createClientWithRow(sessionA, {
      full_name: `P5 klient ${tokenA}`,
      phone: `+48 720 ${shortDigits}`,
    });
    const before = await fetchRowById("clients", created.id);
    const updatedName = `P5 klient zmieniony ${tokenA}`;
    const updatedPhone = `+48 721 ${shortDigits}`;
    const response = await sessionA.request(`/clients/${created.id}/edit`, {
      method: "POST",
      form: { full_name: updatedName, phone: updatedPhone },
    });
    assertResponse(response, {
      status: 303,
      location: `/clients/${created.id}?info=client-updated`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [CLIENT_UPDATED_INFO, updatedName, updatedPhone],
      bodyExcludes: ['role="alert"'],
    });
    const after = await fetchRowById("clients", created.id);
    assert(after.full_name === updatedName, "exact client edit did not persist full_name");
    assert(after.phone === updatedPhone, "exact client edit did not persist phone");
    assert(after.user_id === before.user_id && after.user_id === state.userIdA, "exact client edit changed user_id");
    assert(after.created_at === before.created_at, "exact client edit changed created_at");
    return page;
  });

  await step("risk #6: exact vehicle edit persists all four fields and keeps both services", async () => {
    const currentOwner = await createClientWithRow(sessionA, {
      full_name: `P5 auto właściciel ${tokenA}`,
      phone: `+48 730 ${shortDigits}`,
    });
    const newOwner = await createClientWithRow(sessionA, {
      full_name: `P5 auto nowy właściciel ${tokenA}`,
      phone: `+48 731 ${shortDigits}`,
    });
    const vehicle = await createVehicleWithRow(sessionA, {
      client_id: currentOwner.id,
      make: `P5 auto marka ${tokenA}`,
      model: `P5 auto model ${tokenA}`,
      registration_number: `P5E${plateSuffix}`,
    });
    const firstDescription = `P5 auto usługa 1 ${tokenA}`;
    const secondDescription = `P5 auto usługa 2 ${tokenA}`;
    await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-03-12",
      description: firstDescription,
    });
    await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-04-13",
      description: secondDescription,
    });
    const vehicleBefore = await fetchRowById("vehicles", vehicle.id);
    const servicesBefore = await snapshotVehicleServices(vehicle.id);
    const updatedMake = `P5 auto marka nowa ${tokenA}`;
    const updatedModel = `P5 auto model nowy ${tokenA}`;
    const updatedRegistration = `P5F${plateSuffix}`;
    const response = await sessionA.request(`/vehicles/${vehicle.id}/edit`, {
      method: "POST",
      form: {
        client_id: newOwner.id,
        make: updatedMake,
        model: updatedModel,
        registration_number: updatedRegistration,
      },
    });
    assertResponse(response, {
      status: 303,
      location: `/vehicles/${vehicle.id}?info=vehicle-updated`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [
        VEHICLE_UPDATED_INFO,
        updatedMake,
        updatedModel,
        updatedRegistration,
        newOwner.row.full_name,
        firstDescription,
        secondDescription,
      ],
      bodyExcludes: ['role="alert"'],
    });
    const after = await fetchRowById("vehicles", vehicle.id);
    assert(
      after.client_id === newOwner.id &&
        after.make === updatedMake &&
        after.model === updatedModel &&
        after.registration_number === updatedRegistration,
      "exact vehicle edit did not persist all four fields",
    );
    assert(
      after.user_id === vehicleBefore.user_id && after.user_id === state.userIdA,
      "exact vehicle edit changed user_id",
    );
    assert(after.created_at === vehicleBefore.created_at, "exact vehicle edit changed created_at");
    const servicesAfter = await snapshotVehicleServices(vehicle.id);
    assertStableEqual(servicesAfter, servicesBefore, "exact vehicle edit services");
    assert(servicesAfter.length === 2, `exact vehicle edit expected two services, got ${servicesAfter.length}`);
    return page;
  });

  await step("risk #6: exact service edit persists date and description and keeps sibling service", async () => {
    const owner = await createClientWithRow(sessionA, {
      full_name: `P5 usługa właściciel ${tokenA}`,
      phone: `+48 740 ${shortDigits}`,
    });
    const vehicle = await createVehicleWithRow(sessionA, {
      client_id: owner.id,
      make: `P5 usługa marka ${tokenA}`,
      model: `P5 usługa model ${tokenA}`,
      registration_number: `P5S${plateSuffix}`,
    });
    const editedService = await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-05-14",
      description: `P5 usługa edytowana ${tokenA}`,
    });
    const siblingService = await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-06-15",
      description: `P5 usługa siostrzana ${tokenA}`,
    });
    const editedBefore = await fetchRowById("services", editedService.id);
    const siblingBefore = await fetchRowById("services", siblingService.id);
    const updatedDate = "2021-07-16";
    const updatedDescription = `P5 usługa po edycji ${tokenA}`;
    const response = await sessionA.request(`/services/${editedService.id}/edit`, {
      method: "POST",
      form: { service_date: updatedDate, description: updatedDescription },
    });
    assertResponse(response, {
      status: 303,
      location: `/vehicles/${vehicle.id}?info=service-updated`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [SERVICE_UPDATED_INFO, updatedDescription, siblingService.row.description],
      bodyExcludes: ['role="alert"'],
    });
    const editedAfter = await fetchRowById("services", editedService.id);
    assert(editedAfter.service_date === updatedDate, "exact service edit did not persist service_date");
    assert(editedAfter.description === updatedDescription, "exact service edit did not persist description");
    assert(
      editedAfter.vehicle_id === vehicle.id && editedAfter.vehicle_id === editedBefore.vehicle_id,
      "exact service edit changed vehicle_id",
    );
    assert(
      editedAfter.user_id === editedBefore.user_id && editedAfter.user_id === state.userIdA,
      "exact service edit changed user_id",
    );
    assert(editedAfter.created_at === editedBefore.created_at, "exact service edit changed created_at");
    const siblingAfter = await fetchRowById("services", siblingService.id);
    assertStableEqual(siblingAfter, siblingBefore, "exact service edit sibling service");
    return page;
  });

  await step("risk #6: invalid owner change returns 400 and leaves vehicle and services unchanged", async () => {
    const currentOwner = await createClientWithRow(sessionA, {
      full_name: `P5 walidacja właściciel ${tokenA}`,
      phone: `+48 750 ${shortDigits}`,
    });
    const newOwner = await createClientWithRow(sessionA, {
      full_name: `P5 walidacja nowy właściciel ${tokenA}`,
      phone: `+48 751 ${shortDigits}`,
    });
    const make = `P5 walidacja marka ${tokenA}`;
    const model = `P5 walidacja model ${tokenA}`;
    const registration = `P5W${plateSuffix}`;
    const vehicle = await createVehicleWithRow(sessionA, {
      client_id: currentOwner.id,
      make,
      model,
      registration_number: registration,
    });
    await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-08-17",
      description: `P5 walidacja usługa 1 ${tokenA}`,
    });
    await createServiceWithRow(sessionA, {
      vehicle_id: vehicle.id,
      service_date: "2021-09-18",
      description: `P5 walidacja usługa 2 ${tokenA}`,
    });
    const vehicleBefore = await fetchRowById("vehicles", vehicle.id);
    const servicesBefore = await snapshotVehicleServices(vehicle.id);
    const invalidMake = `P5 ${"w".repeat(90)}`;
    const response = await sessionA.request(`/vehicles/${vehicle.id}/edit`, {
      method: "POST",
      form: {
        client_id: newOwner.id,
        make: invalidMake,
        model,
        registration_number: registration,
      },
    });
    assertResponse(response, {
      status: 400,
      bodyIncludes: [
        'role="alert"',
        INVALID_FORM_ALERT,
        `value="${invalidMake}"`,
        `value="${model}"`,
        `value="${registration}"`,
      ],
    });
    const vehicleAfter = await fetchRowById("vehicles", vehicle.id);
    assertStableEqual(vehicleAfter, vehicleBefore, "rejected owner-change vehicle");
    assert(vehicleAfter.client_id === currentOwner.id, "rejected owner-change changed vehicle client_id");
    const servicesAfter = await snapshotVehicleServices(vehicle.id);
    assertStableEqual(servicesAfter, servicesBefore, "rejected owner-change services");
    assert(servicesAfter.length === 2, `rejected owner-change expected two services, got ${servicesAfter.length}`);
    return response;
  });

  await step("risk #6: client delete cascades its vehicles and services and leaves B untouched", async () => {
    const accountBBefore = await snapshotAccountRows(state.userIdB);
    const deletedClient = await createClientWithRow(sessionA, {
      full_name: `P5 kaskada klient usuwany ${tokenA}`,
      phone: `+48 760 ${shortDigits}`,
    });
    const keptClient = await createClientWithRow(sessionA, {
      full_name: `P5 kaskada klient zostaje ${tokenA}`,
      phone: `+48 761 ${shortDigits}`,
    });
    const deletedVehicle = await createVehicleWithRow(sessionA, {
      client_id: deletedClient.id,
      make: `P5 kaskada auto usuwane ${tokenA}`,
      model: `P5 kaskada model usuwany ${tokenA}`,
      registration_number: `P5D1${plateSuffix}`,
    });
    const keptVehicle = await createVehicleWithRow(sessionA, {
      client_id: keptClient.id,
      make: `P5 kaskada auto zostaje ${tokenA}`,
      model: `P5 kaskada model zostaje ${tokenA}`,
      registration_number: `P5D2${plateSuffix}`,
    });
    const deletedServiceOne = await createServiceWithRow(sessionA, {
      vehicle_id: deletedVehicle.id,
      service_date: "2021-10-19",
      description: `P5 kaskada usługa usuwana 1 ${tokenA}`,
    });
    const deletedServiceTwo = await createServiceWithRow(sessionA, {
      vehicle_id: deletedVehicle.id,
      service_date: "2021-11-20",
      description: `P5 kaskada usługa usuwana 2 ${tokenA}`,
    });
    const keptService = await createServiceWithRow(sessionA, {
      vehicle_id: keptVehicle.id,
      service_date: "2021-12-21",
      description: `P5 kaskada usługa zostaje ${tokenA}`,
    });
    const keptClientBefore = await fetchRowById("clients", keptClient.id);
    const keptVehicleBefore = await fetchRowById("vehicles", keptVehicle.id);
    const keptServiceBefore = await fetchRowById("services", keptService.id);

    const response = await sessionA.request(`/clients/${deletedClient.id}/delete`, { method: "POST" });
    assertResponse(response, {
      status: 303,
      location: "/clients?info=client-deleted",
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: CLIENT_DELETED_INFO,
      bodyExcludes: ['role="alert"'],
    });

    await assertRowAbsent("clients", deletedClient.id, "client-delete cascade client");
    await assertRowAbsent("vehicles", deletedVehicle.id, "client-delete cascade vehicle");
    await assertRowAbsent("services", deletedServiceOne.id, "client-delete cascade service 1");
    await assertRowAbsent("services", deletedServiceTwo.id, "client-delete cascade service 2");
    assertStableEqual(await fetchRowById("clients", keptClient.id), keptClientBefore, "client-delete kept client");
    assertStableEqual(await fetchRowById("vehicles", keptVehicle.id), keptVehicleBefore, "client-delete kept vehicle");
    assertStableEqual(await fetchRowById("services", keptService.id), keptServiceBefore, "client-delete kept service");
    const accountBAfter = await snapshotAccountRows(state.userIdB);
    assertStableEqual(accountBAfter, accountBBefore, "client-delete account B");
    return page;
  });

  await step("risk #6: vehicle delete cascades its services and leaves sibling vehicle and B untouched", async () => {
    const accountBBefore = await snapshotAccountRows(state.userIdB);
    const client = await createClientWithRow(sessionA, {
      full_name: `P5 kaskada auto klient ${tokenA}`,
      phone: `+48 770 ${shortDigits}`,
    });
    const deletedVehicle = await createVehicleWithRow(sessionA, {
      client_id: client.id,
      make: `P5 kaskada auto usuwane auto ${tokenA}`,
      model: `P5 kaskada model usuwany auto ${tokenA}`,
      registration_number: `P5V1${plateSuffix}`,
    });
    const keptVehicle = await createVehicleWithRow(sessionA, {
      client_id: client.id,
      make: `P5 kaskada auto zostaje auto ${tokenA}`,
      model: `P5 kaskada model zostaje auto ${tokenA}`,
      registration_number: `P5V2${plateSuffix}`,
    });
    const deletedServiceOne = await createServiceWithRow(sessionA, {
      vehicle_id: deletedVehicle.id,
      service_date: "2022-01-22",
      description: `P5 kaskada auto usługa usuwana 1 ${tokenA}`,
    });
    const deletedServiceTwo = await createServiceWithRow(sessionA, {
      vehicle_id: deletedVehicle.id,
      service_date: "2022-02-23",
      description: `P5 kaskada auto usługa usuwana 2 ${tokenA}`,
    });
    const keptService = await createServiceWithRow(sessionA, {
      vehicle_id: keptVehicle.id,
      service_date: "2022-03-24",
      description: `P5 kaskada auto usługa zostaje ${tokenA}`,
    });
    const clientBefore = await fetchRowById("clients", client.id);
    const keptVehicleBefore = await fetchRowById("vehicles", keptVehicle.id);
    const keptServiceBefore = await fetchRowById("services", keptService.id);

    const response = await sessionA.request(`/vehicles/${deletedVehicle.id}/delete`, { method: "POST" });
    assertResponse(response, {
      status: 303,
      location: `/clients/${client.id}?info=vehicle-deleted`,
      locationExact: true,
    });
    const page = await sessionA.request(response.location);
    assertResponse(page, {
      status: 200,
      bodyIncludes: [VEHICLE_DELETED_INFO, keptVehicle.row.registration_number, keptVehicle.row.make],
      bodyExcludes: ['role="alert"'],
    });

    await assertRowAbsent("vehicles", deletedVehicle.id, "vehicle-delete cascade vehicle");
    await assertRowAbsent("services", deletedServiceOne.id, "vehicle-delete cascade service 1");
    await assertRowAbsent("services", deletedServiceTwo.id, "vehicle-delete cascade service 2");
    assertStableEqual(await fetchRowById("clients", client.id), clientBefore, "vehicle-delete kept client");
    assertStableEqual(await fetchRowById("vehicles", keptVehicle.id), keptVehicleBefore, "vehicle-delete kept vehicle");
    assertStableEqual(await fetchRowById("services", keptService.id), keptServiceBefore, "vehicle-delete kept service");
    const accountBAfter = await snapshotAccountRows(state.userIdB);
    assertStableEqual(accountBAfter, accountBBefore, "vehicle-delete account B");
    return page;
  });

  await step(
    "risk #6: single service delete removes only that service and leaves vehicle and B untouched",
    async () => {
      const accountBBefore = await snapshotAccountRows(state.userIdB);
      const client = await createClientWithRow(sessionA, {
        full_name: `P5 kaskada usługa klient ${tokenA}`,
        phone: `+48 780 ${shortDigits}`,
      });
      const vehicle = await createVehicleWithRow(sessionA, {
        client_id: client.id,
        make: `P5 kaskada usługa marka ${tokenA}`,
        model: `P5 kaskada usługa model ${tokenA}`,
        registration_number: `P5C${plateSuffix}`,
      });
      const deletedService = await createServiceWithRow(sessionA, {
        vehicle_id: vehicle.id,
        service_date: "2022-04-25",
        description: `P5 kaskada usługa usuwana ${tokenA}`,
      });
      const keptService = await createServiceWithRow(sessionA, {
        vehicle_id: vehicle.id,
        service_date: "2022-05-26",
        description: `P5 kaskada usługa zostaje ${tokenA}`,
      });
      const clientBefore = await fetchRowById("clients", client.id);
      const vehicleBefore = await fetchRowById("vehicles", vehicle.id);
      const keptServiceBefore = await fetchRowById("services", keptService.id);

      const response = await sessionA.request(`/services/${deletedService.id}/delete`, { method: "POST" });
      assertResponse(response, {
        status: 303,
        location: `/vehicles/${vehicle.id}?info=service-deleted`,
        locationExact: true,
      });
      const page = await sessionA.request(response.location);
      assertResponse(page, {
        status: 200,
        bodyIncludes: [SERVICE_DELETED_INFO, keptService.row.description],
        bodyExcludes: ['role="alert"', deletedService.row.description],
      });

      await assertRowAbsent("services", deletedService.id, "service-delete cascade service");
      assertStableEqual(
        await fetchRowById("services", keptService.id),
        keptServiceBefore,
        "service-delete kept service",
      );
      assertStableEqual(await fetchRowById("vehicles", vehicle.id), vehicleBefore, "service-delete kept vehicle");
      assertStableEqual(await fetchRowById("clients", client.id), clientBefore, "service-delete kept client");
      const accountBAfter = await snapshotAccountRows(state.userIdB);
      assertStableEqual(accountBAfter, accountBBefore, "service-delete account B");
      return page;
    },
  );

  console.log(failed ? `\n${failed} step(s) failed` : "\nAll HTTP integration steps passed");
  process.exit(failed ? 1 : 0);
}

await main();
