// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const jar = new Map();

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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SERVER_TIMING_PATTERN = /app;dur=\d+(?:\.\d+)?/;
const OBSERVABILITY_HEADERS = {
  "x-request-id": (value) => UUID_PATTERN.test(value),
  "server-timing": (value) => SERVER_TIMING_PATTERN.test(value),
};

const steps = [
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
  ["signout clears session", () => request("/api/auth/signout", { method: "POST" }), { status: 302, location: "/" }],
  ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, location: "/auth/signin" }],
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
  const headersOk = Object.entries(expected.headers ?? {}).every(([header, check]) =>
    check(actual.headers[header] ?? ""),
  );
  const bodyOk = expected.bodyIncludes === undefined || actual.body.includes(expected.bodyIncludes);
  const ok = statusOk && locationOk && headersOk && bodyOk;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.location ?? ""}`);
    if (expected.bodyIncludes !== undefined) {
      console.log(`      body should contain: ${expected.bodyIncludes}`);
    }
    for (const header of Object.keys(expected.headers ?? {})) {
      console.log(`      ${header}: ${actual.headers[header] ?? "(missing)"}`);
    }
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
