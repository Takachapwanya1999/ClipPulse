import { auth } from "@/auth";
import { AsyncLocalStorage } from "node:async_hooks";
import { clipperDashboard, creatorCampaigns } from "@/lib/dashboard-data";
import { subscribe } from "@/lib/dashboard-events";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(request: Request) {
  const session = await auth();
  const userId = session?.user.id;
  if (!userId || !session.user.onboardingComplete) {
    return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const initialUser = session.user;
  const role = initialUser.role;
  // PostgreSQL notifications run on a shared connection. Bind auth() to
  // this request, never the request that first opened the listener.
  const currentUser = AsyncLocalStorage.bind(async () => (await auth())?.user);

  const encoder = new TextEncoder();
  let cleanup: () => void;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      function send(message: string) {
        if (!closed) controller.enqueue(encoder.encode(message));
      }
      function close() {
        if (closed) return;
        cleanup();
        controller.close();
      }

      // Spread reconnects across clients after a deploy or shared outage.
      send(`retry: ${3000 + Math.floor(Math.random() * 2000)}\n\n`);
      const heartbeat = setInterval(() => send(": keepalive\n\n"), 15000);
      // Reconnect before the platform timeout and recheck the database session.
      const expiry = setTimeout(close, 90000 + Math.floor(Math.random() * 15000));
      let busy = false;
      let dirty = false;
      async function refresh(firstUser?: typeof initialUser) {
        dirty = true;
        if (busy || closed) return;
        busy = true;
        try {
          while (dirty && !closed) {
            dirty = false;
            // Only the synchronous subscription can reuse the GET check.
            // Every delayed snapshot and notification rechecks the session.
            const user = firstUser ?? await currentUser();
            firstUser = undefined;
            if (!user || user.id !== userId || user.role !== role || !user.onboardingComplete) {
              send("data: refresh\n\n");
              close();
              return;
            }
            const data = role === "CREATOR"
              ? await creatorCampaigns(user.id)
              : await clipperDashboard(user.id);
            if (!dirty && !closed) {
              send(`data: ${JSON.stringify({ userId, role, data })}\n\n`);
            }
          }
        } catch {
          // A failed read must trigger the normal reconnect/polling path.
          close();
        } finally {
          busy = false;
        }
      }
      const { unsubscribe, ready } = subscribe({ userId, refresh, close });
      cleanup = () => {
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(expiry);
        request.signal.removeEventListener("abort", close);
        unsubscribe();
      };
      request.signal.addEventListener("abort", close, { once: true });
      if (request.signal.aborted) close();
      else if (ready) void refresh(initialUser);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "private, no-cache, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
