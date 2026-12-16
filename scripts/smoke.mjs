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
const serviceFilterInvalidMessage = "Nieprawidłowy filtr listy usług. Sprawdź daty i spróbuj ponownie.";
const aiQuestionInvalidMessage = "Wpisz pytanie (do 500 znaków).";
const aiRequestInvalidMessage = "Nieprawidłowe żądanie.";
const aiAudioInvalidMessage = "Nieprawidłowe nagranie. Nagraj pytanie ponownie.";
const AI_QUESTION_MAX_LENGTH = 500;
const updatedClientName = `Smoke Klient Nowy ${stamp}`;
const updatedPhone = `+48 600 ${String(stamp).slice(-6)}`;
const updatedVehicleMake = "Honda";
const updatedVehicleModel = "Civic";
const updatedRegistrationNumber = `KR ${String(stamp).slice(-4)}B`;
const secondVehicleMake = "Skoda";
const secondVehicleModel = "Fabia";
const secondRegistrationNumber = `PO ${String(stamp).slice(-4)}C`;
const updatedServiceDescription = `Wymiana klocków hamulcowych (smoke-${stamp})`;
const retainedServiceDescription = `Opis zachowany po błędzie (smoke-${stamp})`;
const clientUpdatedMessage = "Dane klienta zostały zaktualizowane.";
const vehicleUpdatedMessage = "Dane auta zostały zaktualizowane.";
const serviceUpdatedMessage = "Usługa została zaktualizowana.";
const clientDeletedMessage = "Klient został usunięty.";
const vehicleDeletedMessage = "Auto zostało usunięte.";
const serviceDeletedMessage = "Usługa została usunięta.";
const clientDeleteWarning =
  "Usunięcie klienta usunie także wszystkie jego auta oraz historię ich usług. Tej operacji nie można cofnąć.";
const vehicleDeleteWarning = "Usunięcie auta usunie także całą jego historię usług. Tej operacji nie można cofnąć.";
const serviceDeleteWarning = "Usunięcie usługi jest nieodwracalne.";
const todayIso = new Date().toISOString().slice(0, 10);
const tomorrowIso = new Date(Date.parse(todayIso) + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const futureIso = "2999-12-31";
let createdClientId = "";
let createdVehicleId = "";
let secondVehicleId = "";
let createdServiceId = "";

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

async function request(path, { method = "GET", form, json } = {}) {
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(),
      Origin: BASE_URL,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: json !== undefined ? JSON.stringify(json) : form ? new URLSearchParams(form).toString() : undefined,
  });
  storeCookies(response);
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    headers: Object.fromEntries(response.headers),
    body: await response.text(),
  };
}

function postVehicle(registration, { make = vehicleMake, model = vehicleModel } = {}) {
  return request("/api/vehicles", {
    method: "POST",
    form: {
      client_id: createdClientId,
      make,
      model,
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
const SERVICE_EDIT_PATTERN = /\/services\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/edit/i;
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
    "client edit redirects anonymous user",
    () => request("/clients/00000000-0000-4000-8000-000000000000/edit"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "client search redirects anonymous user",
    () => request("/api/clients/search?q=a"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "vehicle edit redirects anonymous user",
    () => request("/vehicles/00000000-0000-4000-8000-000000000000/edit"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "service edit redirects anonymous user",
    () => request("/services/00000000-0000-4000-8000-000000000000/edit"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "client delete redirects anonymous user",
    () => request("/clients/00000000-0000-4000-8000-000000000000/delete"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "vehicle delete redirects anonymous user",
    () => request("/vehicles/00000000-0000-4000-8000-000000000000/delete"),
    { status: 302, location: "/auth/signin", headers: OBSERVABILITY_HEADERS },
  ],
  [
    "service delete redirects anonymous user",
    () => request("/services/00000000-0000-4000-8000-000000000000/delete"),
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
    "ask API redirects anonymous users to signin",
    () => request("/api/ai/ask", { method: "POST", json: { question: "Kto ma auto?" } }),
    { status: 302, location: "/auth/signin" },
  ],
  [
    "transcribe API redirects anonymous users to signin",
    () => request("/api/ai/transcribe", { method: "POST", form: {} }),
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
        { status: 302, location: "/", locationExact: true },
      ],
      [
        "signed-in home renders the ask panel with observability headers",
        () => request("/"),
        {
          status: 200,
          headers: OBSERVABILITY_HEADERS,
          bodyIncludes: ["Zapytaj o historię", "data-ask-panel"],
        },
      ],
      [
        "signed-in auth signin redirects to home",
        () => request("/auth/signin"),
        { status: 302, location: "/", locationExact: true, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "signed-in auth signup redirects to home",
        () => request("/auth/signup"),
        { status: 302, location: "/", locationExact: true, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "signin rejects wrong password",
        () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong" } }),
        { status: 302, location: "/auth/signin?error=" },
      ],
      [
        "signin accepts correct password",
        () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
        { status: 302, location: "/", locationExact: true },
      ],
      ["dashboard renders for signed-in user", () => request("/dashboard"), { status: 200 }],
      [
        "clients list renders with observability headers",
        () => request("/clients"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "navigation exposes the Start link to home",
        () => request("/clients"),
        {
          status: 200,
          headers: OBSERVABILITY_HEADERS,
          bodyIncludes: ['href="/"', ">Start<"],
          bodyExcludes: 'href="/ask"',
        },
      ],
      [
        "navigation has no Zapytaj link",
        () => request("/clients"),
        {
          status: 200,
          headers: OBSERVABILITY_HEADERS,
          bodyExcludes: "Zapytaj",
        },
      ],
      [
        "vehicles list renders with observability headers",
        () => request("/vehicles"),
        { status: 200, headers: OBSERVABILITY_HEADERS },
      ],
      [
        "clients list renders the search fallback button hidden until JS",
        () => request("/clients"),
        { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: 'type="submit" hidden' },
      ],
      [
        "lists expose the live search status region",
        () => request("/clients"),
        { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: 'aria-live="polite"' },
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
      ["ask page is gone for signed-in user", () => request("/ask"), { status: 404, headers: OBSERVABILITY_HEADERS }],
      [
        "ask API rejects a blank question",
        () => request("/api/ai/ask", { method: "POST", json: { question: "   " } }),
        { status: 400, bodyIncludes: aiQuestionInvalidMessage },
      ],
      [
        "ask API rejects an overlong question",
        () =>
          request("/api/ai/ask", {
            method: "POST",
            json: { question: "x".repeat(AI_QUESTION_MAX_LENGTH + 1) },
          }),
        { status: 400, bodyIncludes: aiQuestionInvalidMessage },
      ],
      [
        "ask API rejects a non-JSON request",
        () => request("/api/ai/ask", { method: "POST", form: { question: "x" } }),
        { status: 400, bodyIncludes: aiRequestInvalidMessage },
      ],
      [
        "transcribe API rejects a missing recording",
        () => request("/api/ai/transcribe", { method: "POST", form: {} }),
        { status: 400, bodyIncludes: aiAudioInvalidMessage },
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
              "vehicle page confirms the saved vehicle",
              () => request(`/vehicles/${createdVehicleId}?info=vehicle-created`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Auto zostało dodane." },
            ],
            [
              "client page shows the saved vehicle",
              () => request(`/clients/${createdClientId}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "client page exposes clickable vehicle rows",
              () => request(`/clients/${createdClientId}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "data-href=" },
            ],
            [
              "client page finds the vehicle by registration",
              () => request(`/clients/${createdClientId}?q=${encodeURIComponent(registrationNumber)}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: registrationNumber,
                bodyExcludes: "Brak aut pasujących do frazy.",
              },
            ],
            [
              "client page hides vehicles for a non-matching query",
              () => request(`/clients/${createdClientId}?q=brak-${stamp}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyExcludes: registrationNumber,
                bodyIncludes: "Brak aut pasujących do frazy.",
              },
            ],
            [
              "client page blocks the list for an invalid filter",
              () => request(`/clients/${createdClientId}?q=*`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: "Popraw filtr, aby zobaczyć listę.",
                bodyExcludes: registrationNumber,
              },
            ],
            [
              "client page reports an out-of-range vehicle page",
              () => request(`/clients/${createdClientId}?page=2`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Ta strona nie zawiera aut." },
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
              "vehicles list exposes clickable rows",
              () => request("/vehicles"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "data-href=" },
            ],
            [
              "clients list shows the vehicle count",
              () => request("/clients"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Auta: 1" },
            ],
            [
              "clients list exposes sortable clickable rows",
              () => request("/clients"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "data-href=" },
            ],
            [
              "clients list exposes the car-count sort header",
              () => request("/clients"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "sort=cars" },
            ],
            [
              "clients list finds the client by name",
              () => request(`/clients?q=${encodeURIComponent(clientName)}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: clientName,
                bodyExcludes: "Brak klientów pasujących do frazy.",
              },
            ],
            [
              "clients list hides clients for a non-matching query",
              () => request(`/clients?q=brak-${stamp}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyExcludes: clientName,
                bodyIncludes: "Brak klientów pasujących do frazy.",
              },
            ],
            [
              "clients list blocks the list for an invalid filter",
              () => request("/clients?q=*"),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: "Popraw filtr, aby zobaczyć listę.",
                bodyExcludes: clientName,
              },
            ],
            [
              "clients list reports an out-of-range page",
              () => request("/clients?page=2"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Ta strona nie zawiera klientów." },
            ],
            [
              "vehicles list finds the vehicle by registration",
              () => request(`/vehicles?q=${encodeURIComponent(registrationNumber)}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: registrationNumber,
                bodyExcludes: "Brak aut pasujących do frazy.",
              },
            ],
            [
              "vehicles list hides vehicles for a non-matching query",
              () => request(`/vehicles?q=brak-${stamp}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyExcludes: registrationNumber,
                bodyIncludes: "Brak aut pasujących do frazy.",
              },
            ],
            [
              "vehicles list blocks the list for an invalid filter",
              () => request("/vehicles?q=*"),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: "Popraw filtr, aby zobaczyć listę.",
                bodyExcludes: registrationNumber,
              },
            ],
            [
              "vehicles list reports an out-of-range page",
              () => request("/vehicles?page=2"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: "Ta strona nie zawiera aut." },
            ],
            [
              "clients list accepts the newest sort",
              () => request("/clients?sort=newest"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientName },
            ],
            [
              "clients list accepts the car-count sort",
              () => request("/clients?sort=cars-desc"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientName },
            ],
            [
              "clients list falls back to the default sort for an unknown value",
              () => request("/clients?sort=nope"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientName },
            ],
            [
              "vehicles list accepts the plate sort",
              () => request("/vehicles?sort=plate"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "vehicles list accepts the owner sort",
              () => request("/vehicles?sort=owner"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "vehicles list preserves the active sort in the filter form",
              () => request("/vehicles?sort=owner"),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: 'name="sort" value="owner"' },
            ],
            [
              "client page accepts the plate sort",
              () => request(`/clients/${createdClientId}?sort=plate`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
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
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "service form redirects when no vehicle is selected",
              () => request("/services/new"),
              { status: 302, location: "/vehicles", headers: OBSERVABILITY_HEADERS },
            ],
            [
              "service form without a vehicle shows the API error",
              () => request(`/services/new?error=${encodeURIComponent("Nieprawidłowe dane formularza.")}`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: "Brak wybranego auta",
              },
            ],
            [
              "service form returns 404 for a missing vehicle",
              () => request("/services/new?vehicle=11111111-2222-4333-8444-555555555555"),
              { status: 404, headers: OBSERVABILITY_HEADERS },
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
              "vehicle page accepts the ascending date sort",
              () => request(`/vehicles/${createdVehicleId}?sort=date-asc`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceDescription },
            ],
            [
              "vehicle page accepts the description sort",
              () => request(`/vehicles/${createdVehicleId}?sort=description`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceDescription },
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
              "vehicle page rejects the asterisk wildcard in the text filter",
              () => request(`/vehicles/${createdVehicleId}?q=*`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: serviceFilterInvalidMessage,
                bodyExcludes: serviceDescription,
              },
            ],
            [
              "vehicle page reports an out-of-range service page",
              () => request(`/vehicles/${createdVehicleId}?page=2`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: "Ta strona nie zawiera usług.",
                bodyExcludes: serviceDescription,
              },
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
            [
              "client edit form renders the saved values",
              () => request(`/clients/${createdClientId}/edit`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientName },
            ],
            [
              "client update redirects to the client page",
              () =>
                request(`/clients/${createdClientId}/edit`, {
                  method: "POST",
                  form: { full_name: updatedClientName, phone: updatedPhone },
                }),
              {
                status: 303,
                get location() {
                  return `/clients/${createdClientId}?info=client-updated`;
                },
              },
            ],
            [
              "client page shows the updated name",
              () => request(`/clients/${createdClientId}?info=client-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedClientName },
            ],
            [
              "client page confirms the client update",
              () => request(`/clients/${createdClientId}?info=client-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: clientUpdatedMessage },
            ],
            [
              "vehicle edit preselects the current owner",
              () => request(`/vehicles/${createdVehicleId}/edit`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedClientName },
            ],
            [
              "client search returns the current owner",
              () => request(`/api/clients/search?q=${encodeURIComponent(updatedClientName)}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedClientName },
            ],
            [
              "client search hides non-matching clients",
              () => request(`/api/clients/search?q=brak-${stamp}`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyExcludes: updatedClientName },
            ],
            [
              "vehicle edit form renders the saved values",
              () => request(`/vehicles/${createdVehicleId}/edit`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: registrationNumber },
            ],
            [
              "vehicle update redirects to the vehicle page",
              () =>
                request(`/vehicles/${createdVehicleId}/edit`, {
                  method: "POST",
                  form: {
                    client_id: createdClientId,
                    make: updatedVehicleMake,
                    model: updatedVehicleModel,
                    registration_number: updatedRegistrationNumber,
                  },
                }),
              {
                status: 303,
                get location() {
                  return `/vehicles/${createdVehicleId}?info=vehicle-updated`;
                },
              },
            ],
            [
              "vehicle page shows the updated vehicle",
              () => request(`/vehicles/${createdVehicleId}?info=vehicle-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedRegistrationNumber },
            ],
            [
              "vehicle page shows the updated make",
              () => request(`/vehicles/${createdVehicleId}?info=vehicle-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedVehicleMake },
            ],
            [
              "vehicle page shows the updated model",
              () => request(`/vehicles/${createdVehicleId}?info=vehicle-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedVehicleModel },
            ],
            [
              "vehicle page confirms the vehicle update",
              () => request(`/vehicles/${createdVehicleId}?info=vehicle-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: vehicleUpdatedMessage },
            ],
            [
              "service edit form renders the saved values",
              async () => {
                const vehiclePage = await request(`/vehicles/${createdVehicleId}`);
                const match = vehiclePage.body.match(SERVICE_EDIT_PATTERN);
                createdServiceId = match?.[1] ?? "";
                return request(`/services/${createdServiceId}/edit`);
              },
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceDescription },
            ],
            [
              "service update redirects to the vehicle page",
              () =>
                request(`/services/${createdServiceId}/edit`, {
                  method: "POST",
                  form: { service_date: todayIso, description: updatedServiceDescription },
                }),
              {
                status: 303,
                get location() {
                  return `/vehicles/${createdVehicleId}?info=service-updated`;
                },
              },
            ],
            [
              "vehicle page shows the updated service",
              () => request(`/vehicles/${createdVehicleId}?info=service-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: updatedServiceDescription },
            ],
            [
              "vehicle page confirms the service update",
              () => request(`/vehicles/${createdVehicleId}?info=service-updated`),
              { status: 200, headers: OBSERVABILITY_HEADERS, bodyIncludes: serviceUpdatedMessage },
            ],
            [
              "service edit keeps the typed description on a future date",
              () =>
                request(`/services/${createdServiceId}/edit`, {
                  method: "POST",
                  form: { service_date: futureIso, description: retainedServiceDescription },
                }),
              { status: 400, headers: OBSERVABILITY_HEADERS, bodyIncludes: retainedServiceDescription },
            ],
            [
              "vehicle edit rejects a duplicate registration",
              async () => {
                const created = await postVehicle(secondRegistrationNumber, {
                  make: secondVehicleMake,
                  model: secondVehicleModel,
                });
                const vehiclePath = created.location.split("?")[0];
                const candidateId = vehiclePath.startsWith("/vehicles/") ? vehiclePath.slice("/vehicles/".length) : "";
                secondVehicleId = UUID_PATTERN.test(candidateId) ? candidateId : "";
                return request(`/vehicles/${secondVehicleId}/edit`, {
                  method: "POST",
                  form: {
                    client_id: createdClientId,
                    make: secondVehicleMake,
                    model: secondVehicleModel,
                    registration_number: updatedRegistrationNumber,
                  },
                });
              },
              { status: 400, headers: OBSERVABILITY_HEADERS, bodyIncludes: duplicateRegistrationMessage },
            ],
            [
              "vehicle edit keeps the typed model on a duplicate registration",
              () =>
                request(`/vehicles/${secondVehicleId}/edit`, {
                  method: "POST",
                  form: {
                    client_id: createdClientId,
                    make: secondVehicleMake,
                    model: secondVehicleModel,
                    registration_number: updatedRegistrationNumber,
                  },
                }),
              { status: 400, headers: OBSERVABILITY_HEADERS, bodyIncludes: secondVehicleModel },
            ],
            [
              "service delete confirmation renders the saved service and warning",
              () => request(`/services/${createdServiceId}/delete`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: [updatedServiceDescription, serviceDeleteWarning],
              },
            ],
            [
              "service deletion redirects to the vehicle page",
              () => request(`/services/${createdServiceId}/delete`, { method: "POST" }),
              {
                status: 303,
                get location() {
                  return `/vehicles/${createdVehicleId}?info=service-deleted`;
                },
              },
            ],
            [
              "vehicle page confirms the service deletion",
              () => request(`/vehicles/${createdVehicleId}?info=service-deleted`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: serviceDeletedMessage,
                bodyExcludes: updatedServiceDescription,
              },
            ],
            [
              "deleted service page returns 404",
              () => request(`/services/${createdServiceId}/delete`),
              { status: 404, headers: OBSERVABILITY_HEADERS },
            ],
            [
              "vehicle delete confirmation renders the saved vehicle and warning",
              () => request(`/vehicles/${secondVehicleId}/delete`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: [secondRegistrationNumber, vehicleDeleteWarning],
              },
            ],
            [
              "vehicle deletion redirects to the client page",
              () => request(`/vehicles/${secondVehicleId}/delete`, { method: "POST" }),
              {
                status: 303,
                get location() {
                  return `/clients/${createdClientId}?info=vehicle-deleted`;
                },
              },
            ],
            [
              "client page confirms the vehicle deletion",
              () => request(`/clients/${createdClientId}?info=vehicle-deleted`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: vehicleDeletedMessage,
                bodyExcludes: secondRegistrationNumber,
              },
            ],
            [
              "client delete confirmation renders the saved client and warning",
              () => request(`/clients/${createdClientId}/delete`),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: [updatedClientName, clientDeleteWarning],
              },
            ],
            [
              "client deletion redirects to the clients list",
              () => request(`/clients/${createdClientId}/delete`, { method: "POST" }),
              { status: 303, location: "/clients?info=client-deleted" },
            ],
            [
              "clients list confirms the client deletion",
              () => request("/clients?info=client-deleted"),
              {
                status: 200,
                headers: OBSERVABILITY_HEADERS,
                bodyIncludes: clientDeletedMessage,
                bodyExcludes: updatedClientName,
              },
            ],
            [
              "deleted client page returns 404",
              () => request(`/clients/${createdClientId}/delete`),
              { status: 404, headers: OBSERVABILITY_HEADERS },
            ],
            [
              "deleted client vehicle page returns 404 after cascade",
              () => request(`/vehicles/${createdVehicleId}`),
              { status: 404, headers: OBSERVABILITY_HEADERS },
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
  const locationOk =
    expected.location === undefined ||
    (expected.locationExact ? actual.location === expected.location : actual.location.startsWith(expected.location));
  const locationIncludesOk =
    expected.locationIncludes === undefined || actual.location.includes(expected.locationIncludes);
  const headersOk = Object.entries(expected.headers ?? {}).every(([header, check]) =>
    check(actual.headers[header] ?? ""),
  );
  const bodyIncludes =
    expected.bodyIncludes === undefined
      ? []
      : Array.isArray(expected.bodyIncludes)
        ? expected.bodyIncludes
        : [expected.bodyIncludes];
  const bodyOk = bodyIncludes.every((text) => actual.body.includes(text));
  const bodyExcludesOk = expected.bodyExcludes === undefined || !actual.body.includes(expected.bodyExcludes);
  const ok = statusOk && locationOk && locationIncludesOk && headersOk && bodyOk && bodyExcludesOk;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
    if (expected.locationIncludes !== undefined) {
      console.log(`      location should include: ${expected.locationIncludes}`);
    }
    for (const text of bodyIncludes) {
      console.log(`      body should contain: ${text}`);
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
