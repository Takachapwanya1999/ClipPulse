type Environment = Record<string, string | undefined>;

function stagingConnection(value: string | undefined, host: string) {
  if (!value || /[\s\\#]/.test(value)) return false;
  try {
    const url = new URL(value);
    const params = url.searchParams;
    // pg accepts host, options and TLS overrides in the query string.
    return ["postgres:", "postgresql:"].includes(url.protocol) &&
      url.hostname === host && (!url.port || url.port === "5432") &&
      url.pathname === "/neondb" && !!url.username && !!url.password &&
      ["require", "verify-full"].includes(params.get("sslmode") ?? "") &&
      [...params].every(([key, mode]) => params.getAll(key).length === 1 &&
        (key === "sslmode" || (key === "channel_binding" && mode === "require")));
  } catch {
    return false;
  }
}

export function isolatedPreview(env: Environment) {
  const direct = env.CLIPPULSE_STAGING_HOST;
  if (!direct || !/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(direct) ||
      direct.includes("-pooler.")) return false;
  const pooled = direct.replace(".", "-pooler.");
  return env.VERCEL === "1" && env.VERCEL_ENV === "preview" &&
    env.VERCEL_PROJECT_ID === "prj_ATI1VwSM69nRP96JPvScWZuRXGzb" &&
    env.NEON_PROJECT_ID === "autumn-frog-23465979" &&
    env.PGHOST === pooled && env.PGHOST_UNPOOLED === direct &&
    stagingConnection(env.DATABASE_URL, pooled) &&
    stagingConnection(env.DATABASE_URL_UNPOOLED, direct);
}

export function localFixture(env: Environment) {
  return !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_PROJECT_ID &&
    env.AUTH_GOOGLE_ID === "clippulse-test" && env.AUTH_URL === "http://localhost:3219" &&
    !env.DATABASE_URL_UNPOOLED &&
    /^postgresql:\/\/postgres:[a-f0-9]{64}@127\.0\.0\.1:55437\/postgres$/.test(env.DATABASE_URL ?? "");
}

export function assertDatabaseIsolation(env: Environment) {
  if (env.VERCEL_ENV === "preview" || env.VERCEL_PROJECT_ID === "prj_ATI1VwSM69nRP96JPvScWZuRXGzb" ||
      env.NEON_PROJECT_ID === "autumn-frog-23465979") {
    if (!isolatedPreview(env)) throw new Error("Staging database isolation check failed.");
  } else if (env.AUTH_GOOGLE_ID === "clippulse-test" && !localFixture(env)) {
    throw new Error("Local fixture database isolation check failed.");
  }
}
