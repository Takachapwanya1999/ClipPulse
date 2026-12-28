// Pin pg's current certificate and hostname verification across driver upgrades.
// Leave local URLs and explicitly requested libpq semantics untouched.
export function databaseUrl(value) {
  if (!value) return value;
  const url = new URL(value);
  const params = url.searchParams;
  if (params.get("uselibpqcompat") === "true" ||
      !["prefer", "require", "verify-ca"].includes(params.get("sslmode"))) {
    return value;
  }
  params.set("sslmode", "verify-full");
  return url.href;
}
