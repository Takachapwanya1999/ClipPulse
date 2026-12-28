import { after } from "next/server";
import { pool } from "./prisma";

let attempted = false;

// Start at most one handshake per sign-in worker, after sending the page.
// No user lookup, keep-warm timer or retry on anonymous requests.
export function prepareSignInConnection() {
  if (attempted) return;
  attempted = true;
  if (pool.totalCount) return;
  after(async () => {
    if (pool.totalCount) return;
    try {
      const client = await pool.connect();
      client.release();
    } catch {
      // A real login still uses the normal connection and error handling.
      console.warn("clippulse.database.sign_in_connection_unavailable");
    }
  });
}
