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

const CLIENT_NOT_FOUND_ALERT = "Nie znaleziono wybranego klienta.";
const VEHICLE_NOT_FOUND_ALERT = "Nie znaleziono wybranego auta.";
const INVALID_FORM_ALERT = "Nieprawidłowe dane formularza.";

const UUID_SOURCE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const CLIENT_CREATED_LOCATION = new RegExp(`^/clients/(${UUID_SOURCE})\\?info=created$`, "i");
const VEHICLE_CREATED_LOCATION = new RegExp(`^/vehicles/(${UUID_SOURCE})\\?info=vehicle-created$`, "i");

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

  for (const text of toArray(expected.bodyIncludes)) {
    if (!actual.body.includes(text)) {
      problems.push(`expected body to include ${JSON.stringify(text)}`);
    }
  }

  for (const text of toArray(expected.bodyExcludes)) {
    if (actual.body.includes(text)) {
      problems.push(`expected body to exclude ${JSON.stringify(text)}`);
    }
  }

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

  console.log(failed ? `\n${failed} step(s) failed` : "\nAll HTTP integration steps passed");
  process.exit(failed ? 1 : 0);
}

await main();
