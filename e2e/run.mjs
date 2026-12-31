import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  // All fixture clients use loopback TCP. Debian's default socket directory
  // is owned by postgres and is unavailable to an unprivileged CI runner.
  appendFileSync(join(data, "postgresql.conf"), "\nunix_socket_directories = ''\n");
  pg("pg_ctl", ["-D", data, "-l", join(root, "pg.log"), "-o", "-h 127.0.0.1 -p 55437", "-w", "start"]);
  started = true;
  Object.assign(process.env, {
    DATABASE_URL_UNPOOLED: "",
    DATABASE_URL: `postgresql://postgres:${password}@127.0.0.1:55437/postgres`,
    AUTH_URL: "http://localhost:3219",
    AUTH_SECRET: secret(),
    AUTH_GOOGLE_ID: "clippulse-test",
    BETA_INVITED_EMAILS: " Creator@Example.test ,clipper@example.test,owner@example.test,worker@example.test,other@example.test,unverified@example.test",
    AUTH_GOOGLE_SECRET: secret(),
  });
  run("prisma/build/index.js", "migrate", "deploy");
  execFileSync(process.execPath, ["scripts/check-production.mjs"], {
    stdio: "inherit",
    env: { ...process.env, AUTH_URL: "https://example.test", AUTH_GOOGLE_ID: "fixture.apps.googleusercontent.com" },
  });
  run("prisma/build/index.js", "migrate", "status");
  run("@playwright/test/cli", "test", process.env.CLIPPULSE_CAPACITY === "500" ? "capacity.spec.ts" : "campaign.spec.ts");
  // Rehearse a restore inside this run's disposable cluster only.
  const local = ["-h", "127.0.0.1", "-p", "55437", "-U", "postgres", "-w"];
  const archive = join(root, "fixture.dump");
  process.env.PGPASSWORD = password;
  pg("pg_dump", [...local, "-Fc", "-f", archive, "postgres"]);
  pg("createdb", [...local, "restore_check"]);
  pg("pg_restore", [...local, "--exit-on-error", "-d", "restore_check", archive]);
  const ledger = `SELECT c.title, c."remainingBudget", s."platformVideoId", s.status,
    s."earnedAmount", s."verifiedViews", count(v.id)
    FROM "Campaign" c JOIN "Submission" s ON s."campaignId" = c.id
    LEFT JOIN "ViewSnapshot" v ON v."submissionId" = s.id
    GROUP BY c.id, s.id ORDER BY c.id, s.id`;
  const read = database => execFileSync(join(process.env.PG_BIN || "", "psql"),
    [...local, "-XAt", "-v", "ON_ERROR_STOP=1", "-d", database, "-c", ledger], { encoding: "utf8" });
  const original = read("postgres");
  if (!original.trim() || original !== read("restore_check")) throw new Error("Fixture ledger restore mismatch");
  console.log("Local backup restored. All submission balances, statuses and snapshot counts match.");
} finally {
  if (started) pg("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
