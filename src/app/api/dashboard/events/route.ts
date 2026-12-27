import { auth } from "@/auth";
import { subscribe } from "@/lib/dashboard-events";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function GET(request: Request) {
  const session = await auth();
  const userId = session?.user.id;
  if (!userId || !session.user.onboardingComplete) {
    return new Response(null, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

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
      const unsubscribe = subscribe({
        userId,
        refresh: () => send("data: refresh\n\n"),
        close,
      });
      cleanup = () => {
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(expiry);
        request.signal.removeEventListener("abort", close);
        unsubscribe();
      };
      request.signal.addEventListener("abort", close, { once: true });
      if (request.signal.aborted) close();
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
