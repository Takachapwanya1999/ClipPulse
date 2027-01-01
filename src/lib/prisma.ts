import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { databaseUrl as normalizeUrl } from "./database-url.mjs";
import { PrismaClient } from "@/generated/prisma/client";

import { assertDatabaseIsolation } from "./isolation";

assertDatabaseIsolation(process.env);
const databaseUrl = normalizeUrl(process.env.DATABASE_URL);
if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before using the database.");
}

declare global {
  var prisma: PrismaClient | undefined;
  var clipPulsePool: Pool | undefined;
}

// A warm Node process may load separate bundles for auth, pages and streams.
// Reuse its connections across those bundles, never session or account data.
function createPool() {
  const pool = new Pool({
    connectionString: databaseUrl,
    // Each instance also maintains a dedicated LISTEN connection.
    // Bound concurrent handshakes when several instances start together.
    max: 4,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    keepAlive: true,
  });
  // An idle socket can be closed by the upstream pooler. pg removes it.
  pool.on("error", () => console.warn("clippulse.database.idle_connection_closed"));
  return pool;
}

export const pool = globalThis.clipPulsePool ??= createPool();

export const prisma =
  globalThis.prisma ??=
  new PrismaClient({
    adapter: new PrismaPg(pool),
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
