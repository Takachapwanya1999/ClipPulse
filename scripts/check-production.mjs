import "dotenv/config";
import { z } from "zod";
import pg from "pg";
import { databaseUrl } from "../src/lib/database-url.mjs";

const config = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  AUTH_URL: z.url({ protocol: /^https$/ }).refine(value => {
    const url = new URL(value);
    return url.origin === value.replace(/\/$/, "") && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  }),
  AUTH_SECRET: z.string().trim().min(32),
  AUTH_GOOGLE_ID: z.string().endsWith(".apps.googleusercontent.com"),
  AUTH_GOOGLE_SECRET: z.string().trim().min(1),
}).safeParse(process.env);

if (!config.success) {
  console.error("Invalid production variables", config.error.issues.map(issue => issue.path[0]));
  process.exit(1);
}

const db = new pg.Client({
  connectionString: databaseUrl(config.data.DATABASE_URL),
  connectionTimeoutMillis: 10000,
  statement_timeout: 5000,
});
try {
  await db.connect();
  for (const table of ["User", "Session", "Account", "Campaign", "CampaignMember", "Submission", "ViewSnapshot"]) {
    await db.query(`SELECT 1 FROM "${table}" LIMIT 0`);
  }
  console.log("Configuration and database reads passed. Verify Google sign-in in a browser.");
} catch {
  console.error("Database check failed. Check connectivity, migrations and read permissions.");
  process.exitCode = 1;
} finally {
  await db.end();
}
