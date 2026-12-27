import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL must be configured before using the database.");
}

declare global {
  var prisma: PrismaClient | undefined;
  var clipPulsePool: Pool | undefined;
}

export const pool = globalThis.clipPulsePool ?? new Pool({
  connectionString: databaseUrl, connectionTimeoutMillis: 10000,
});
if (process.env.NODE_ENV !== "production") globalThis.clipPulsePool = pool;
const adapter = new PrismaPg(pool);

export const prisma =
  globalThis.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = prisma;
}
