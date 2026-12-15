// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const allowWrites = process.env.SMOKE_WRITE_STEPS === "1";
const anonymousMode = process.env.SMOKE_ANONYMOUS === "1";
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const jar = new Map();

const stamp = Date.now();
const clientName = `Smoke Klient ${stamp}`;
const clientPhone = `+48 500 ${String(stamp).slice(-6)}`;
const vehicleMake = "Toyota";
const vehicleModel = "Corolla";
const registrationNumber = `WX ${String(stamp).slice(-4)}A`;
const duplicateRegistrationNumber = registrationNumber.toLowerCase().replace(" ", "-");
const duplicateRegistrationMessage = "Auto z tym numerem rejestracyjnym już istnieje na koncie.";
const serviceDescription = `Wymiana oleju i filtra (smoke-${stamp})`;
const serviceCreatedMessage = "Usługa została zapisana.";
const todayIso = new Date().toISOString().slice(0, 10);
const tomorrowIso = new Date(Date.parse(todayIso) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
let createdClientId = "";
let createdVehicleId = "";

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function storeCookies(response) {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
    if (expired) jar.delete(name.trim());
    else jar.set(name.trim(), rest.join("="));
  }
}

async function request(path, { method = "GET", form } = {}) {
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(),
      Origin: BASE_URL,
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

function postVehicle(registration) {
  return request("/api/vehicles", {
    method: "POST",
    form: {
      client_id: createdClientId,
      make: vehicleMake,
      model: vehicleModel,
      registration_number: registration,
    },
  });
}

function postService(vehicleId, serviceDate, description) {
  return request("/api/services", {
    method: "POST",
    form: {
      vehicle_id: vehicleId,
      service_date: serviceDate,
      description,
    },
  });
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SERVER_TIMING_PATTERN = /app;dur=\d+(?:\.\d+)?/;
const OBSERVABILITY_HEADERS = {
  "x-request-id": (value) => UUID_PATTERN.test(value),
  "server-timing": (value) => SERVER_TIMING_PATTERN.test(value),
};

const anonymousSteps = [
  [
    "home renders with observability headers",
    () => request("/"),
    {
      status: 200,
      headers: OBSERVABILITY_HEADERS,
    },
  ],
  [
    "dashboard redirects anonymous user",
    () => request("/dashboard"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "clients page redirects anonymous user",
    () => request("/clients"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "vehicles page redirects anonymous user",
    () => request("/vehicles"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "client form redirects anonymous user",
    () => request("/clients/new"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "vehicle form redirects anonymous user",
    () => request("/vehicles/new"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "service form redirects anonymous user",
    () => request("/services/new"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "client API redirects anonymous users to signin",
    () => request("/api/clients", { method: "POST", form: { full_name: "Anonymous", phone: "1" } }),
    { status: 302, location: "/auth/signin" },
  ],
  [
    "vehicle API redirects anonymous users to signin",
    () =>
      request("/api/vehicles", {
        method: "POST",
        form: {
          client_id: "00000000-0000-4000-8000-000000000000",
          make: "Make",
          model: "Model",
          registration_number: "ANON",
        },
      }),
    { status: 302, location: "/auth/signin" },
  ],
  [
    "service API redirects anonymous users to signin",
    () => postService("00000000-0000-4000-8000-000000000000", todayIso, "Przegląd anonimowy"),
    { status: 302, location: "/auth/signin" },
  ],
  [
    "signin page renders with observability headers",
    () => request("/auth/signin"),
    { status: 200, headers: OBSERVABILITY_HEADERS },
  ],
  [
    "signup page renders with observability headers",
    () => request("/auth/signup"),
    { status: 200, headers: OBSERVABILITY_HEADERS },
  ],
  [
    "confirm-email route is gone",
    () => request("/auth/confirm-email"),
    { status: 404, headers: OBSERVABILITY_HEADERS },
  ],
  [
    "unknown route shows Polish 404",
    () => request("/nie-ma-takiej-strony"),
    { status: 404, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Nie znaleziono strony" },
  ],
];

const steps = anonymousMode
  ? anonymousSteps
  : [
      [
        "home renders with observability headers",
        () => request("/"),
        {
          status: 200,
          headers: OBSERVABILITY_HEADERS,
        },
      ],
      [
        "dashboard redirects anonymous user",
        () => request("/dashboard"),
        { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
      ],
      [
        "signup creates account",
        () => request("/api/auth/signup", { method: "POST", form: { email, password } }),
        { status: 302, location: "/dashboard" },
      ],
      [
        "signed-in home renders with observability headers",
        () => request("/"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "signed-in auth signin redirects to dashboard",
        () => request("/auth/signin"),
        { status: 302, location: "/dashboard", headers: OBSERVABILITY_HEADERS },
      ],
      [
        "signed-in auth signup redirects to dashboard",
        () => request("/auth/signup"),
        { status: 302, location: "/dashboard", headers: OBSERVABILITY_HEADERS },
      ],
      [
        "signin rejects wrong password",
        () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong" } }),
        { status: 302, location: "/auth/signin?error=" },
      ],
      [
        "signin accepts correct password",
        () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
        { status: 302, location: "/dashboard" },
      ],
      ["dashboard renders for signed-in user", () => request("/dashboard"), { status: 200 }],
      [
        "clients list renders with observability headers",
        () => request("/clients"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "vehicles list renders with observability headers",
        () => request("/vehicles"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "client form renders with observability headers",
        () => request("/clients/new"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "vehicle form renders with observability headers",
        () => request("/vehicles/new"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      ...(allowWrites
        ? [
            [
              "client creation redirects to the new client page",
              async () => {
                const result = await request("/api/clients", {
                  method: "POST",
                  form: { full_name: clientName, phone: clientPhone },
                });
                const clientPath = result.location.split("?")[0];
                const candidateId = clientPath.startsWith("/clients/") ? clientPath.slice("/clients/".length) : "";
                createdClientId = UUID_PATTERN.test(candidateId) ? candidateId : "";
                return result;
              },
              {
                status: 302,
                get location() {
                  return `/clients/${createdClientId}?info=created`;
                },
              },
            ],
            [
              "client page renders the saved client",
              () => request(`/clients/${createdClientId}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientName },
            ],
            [
              "vehicle creation redirects to the vehicle page",
              async () => {
                const result = await postVehicle(registrationNumber);
                const vehiclePath = result.location.split("?")[0];
                const candidateId = vehiclePath.startsWith("/vehicles/") ? vehiclePath.slice("/vehicles/".length) : "";
                createdVehicleId = UUID_PATTERN.test(candidateId) ? candidateId : "";
                return result;
              },
              {
                status: 302,
                get location() {
                  return `/vehicles/${createdVehicleId}?info=vehicle-created`;
                },
              },
            ],
            [
              "vehicle page shows the saved vehicle",
              () => request(`/vehicles/${createdVehicleId}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "client page shows the saved vehicle",
              () => request(`/clients/${createdClientId}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "vehicles list shows the saved vehicle",
              () => request("/vehicles"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "vehicles list shows the owner name",
              () => request("/vehicles"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientName },
            ],
            [
              "duplicate registration number is rejected",
              () => postVehicle(duplicateRegistrationNumber),
              {
                status: 302,
                location: "/vehicles/new?",
                locationIncludes: encodeURIComponent(duplicateRegistrationMessage),
              },
            ],
            [
              "service form renders for the saved vehicle",
              () => request(`/services/new?vehicle=${createdVehicleId}`),
              { status: 200, headers: OBSERVABILITY_HEADERS },
            ],
            [
              "service creation redirects to the vehicle page",
              () => postService(createdVehicleId, todayIso, serviceDescription),
              {
                status: 302,
                get location() {
                  return `/vehicles/${createdVehicleId}?info=service-created`;
                },
              },
            ],
            [
              "vehicle page shows the saved service",
              () => request(`/vehicles/${createdVehicleId}?info=service-created`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceDescription },
            ],
            [
              "vehicle page confirms the saved service",
              () => request(`/vehicles/${createdVehicleId}?info=service-created`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceCreatedMessage },
            ],
            [
              "vehicle page finds the service by text filter",
              () => request(`/vehicles/${createdVehicleId}?q=${stamp}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceDescription },
            ],
            [
              "vehicle page hides the service for a non-matching text filter",
              () => request(`/vehicles/${createdVehicleId}?q=brak-${stamp}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyExcludes: serviceDescription },
            ],
            [
              "vehicle page finds the service in an inclusive date range",
              () => request(`/vehicles/${createdVehicleId}?from=${todayIso}&to=${todayIso}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceDescription },
            ],
            [
              "vehicle page hides the service for a later date filter",
              () => request(`/vehicles/${createdVehicleId}?from=${tomorrowIso}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyExcludes: serviceDescription },
            ],
          ]
        : []),
      [
        "signout clears session",
        () => request("/api/auth/signout", { method: "POST" }),
        { status: 302, location: "/" },
      ],
      ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
      [
        "client API redirects anonymous users to signin",
        () => request("/api/clients", { method: "POST", form: { full_name: clientName, phone: clientPhone } }),
        { status: 302, location: "/auth/signin" },
      ],
      [
        "service API redirects anonymous users to signin",
        () => postService("00000000-0000-4000-8000-000000000000", todayIso, "Przegląd anonimowy"),
        { status: 302, location: "/auth/signin" },
      ],
      [
        "confirm-email route is gone",
        () => request("/auth/confirm-email"),
        { status: 404, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "unknown route shows Polish 404",
        () => request("/nie-ma-takiej-strony"),
        { status: 404, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Nie znaleziono strony" },
      ],
    ];

let failed = 0;
for (const [name, run, expected] of steps) {
  const actual = await run();
  const statusOk = actual.status === expected.status;
  const locationOk = expected.location === undefined || actual.location.startsWith(expected.location);
  const locationIncludesOk =
    expected.locationIncludes === undefined || actual.location.includes(expected.locationIncludes);
  const headersOk = Object.entries(expected.headers ?? {}).every(([header, check]) =>
    check(actual.headers[header] ?? ""),
  );
  const bodyOk = expected.bodyIncludes === undefined || actual.body.includes(expected.bodyIncludes);
  const bodyExcludesOk = expected.bodyExcludes === undefined || !actual.body.includes(expected.bodyExcludes);
  const ok = statusOk && locationOk && locationIncludesOk && headersOk && bodyOk && bodyExcludesOk;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
    if (expected.locationIncludes !== undefined) {
      console.log(`      location should include: ${expected.locationIncludes}`);
    }
    if (expected.bodyIncludes !== undefined) {
      console.log(`      body should contain: ${expected.bodyIncludes}`);
    }
    if (expected.bodyExcludes !== undefined) {
      console.log(`      body should not contain: ${expected.bodyExcludes}`);
    }
    for (const header of Object.keys(expected.headers ?? {})) {
      console.log(`      ${header}: ${actual.headers[header] ?? "(missing)"}`);
    }
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
