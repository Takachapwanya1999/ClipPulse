import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const resolve = createRequire(import.meta.url).resolve;
const root = mkdtempSync(join(tmpdir(), "clippulse-"));
const secret = () => randomBytes(32).toString("hex");
const password = secret();
const passwordFile = join(root, "password");
const data = join(root, "pg");
const pg = (command, args) => execFileSync(join(process.env.PG_BIN || "", command), args, { stdio: "inherit" });
const run = (module, ...args) => execFileSync(process.execPath, [resolve(module), ...args], { stdio: "inherit" });
let started = false;
try {
  writeFileSync(passwordFile, password, { mode: 0o600 });
  pg("initdb", ["-D", data, "-U", "postgres", "-A", "scram-sha-256", "--pwfile", passwordFile, "-E", "UTF8", "--locale=C"]);
  pg("pg_ctl", ["-D", data, "-l", join(root, "pg.log"), "-o", "-h 127.0.0.1 -p 55437", "-w", "start"]);
  started = true;
  Object.assign(process.env, {
    DATABASE_URL_UNPOOLED: "",
    DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:55437/postgres`,
    AUTH_URL: "http://localhost:3219",
    AUTH_SECRET: secret(),
    AUTH_GOOGLE_ID: "clippulse-test",
    AUTH_GOOGLE_SECRET: secret(),
  });
  run("prisma/build/index.js", "migrate", "deploy");
  execFileSync(process.execPath, ["scripts/check-production.mjs"], {
    stdio: "inherit",
    env: { ...process.env, AUTH_URL: "https://example.test", AUTH_GOOGLE_ID: "fixture.apps.googleusercontent.com" },
  });
  run("prisma/build/index.js", "migrate", "status");
  run("@playwright/test/cli", "test");
} finally {
  if (started) pg("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
