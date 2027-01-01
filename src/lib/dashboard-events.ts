import { Client } from "pg";
import { assertDatabaseIsolation } from "./isolation";
import { databaseUrl } from "./database-url.mjs";

type Subscriber = { userId: string; refresh: () => void; close: () => void };

// LISTEN needs a dedicated session. Share it across streams on this instance,
// never through the transaction pooler, and release it when the last tab leaves.
const subscribers = new Set<Subscriber>();
let listener: Client | undefined;
let ready = false;

function disconnect(client: Client) {
  if (listener !== client) return;
  listener = undefined;
  ready = false;
  void client.end().catch(() => {});
  for (const subscriber of [...subscribers]) subscriber.close();
}

async function listen(client: Client) {
  client.on("error", () => disconnect(client));
  client.on("end", () => disconnect(client));
  client.on("notification", ({ payload }) => {
    if (listener !== client) return;
    for (const subscriber of subscribers) {
      if (subscriber.userId === payload) subscriber.refresh();
    }
  });
  try {
    await client.connect();
    await client.query("LISTEN clippulse_dashboard");
    if (listener !== client) return;
    ready = true;
    // Catch commits between rendering the dashboard and establishing LISTEN.
    for (const subscriber of subscribers) subscriber.refresh();
  } catch {
    disconnect(client);
  }
}

export function subscribe(subscriber: Subscriber) {
  assertDatabaseIsolation(process.env);
  subscribers.add(subscriber);
  if (!listener) {
    listener = new Client({
      connectionString: databaseUrl(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL),
      connectionTimeoutMillis: 8000,
      keepAlive: true,
    });
    void listen(listener);
  }
  const unsubscribe = () => {
    subscribers.delete(subscriber);
    if (!subscribers.size && listener) disconnect(listener);
  };
  // The route can take the initial snapshot immediately if LISTEN was
  // already active. Otherwise listen() schedules it after the handshake.
  return { unsubscribe, ready };
}
