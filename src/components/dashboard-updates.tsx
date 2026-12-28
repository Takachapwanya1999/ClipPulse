"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useRouter } from "next/navigation";

export function useDashboard<T>(userId: string, role: "CLIPPER" | "CREATOR", initial: T) {
  const router = useRouter();
  const [update, setUpdate] = useState<{ base: T; data: T }>();
  const receive = useEffectEvent((message: string) => {
    if (message !== "refresh") {
      // Connecting always triggers a catch-up event. Avoid rendering the
      // whole list again when it matches the server-rendered dashboard.
      if (update?.base !== initial && message === JSON.stringify({ userId, role, data: initial })) {
        return;
      }
      const snapshot = JSON.parse(message);
      if (snapshot.userId === userId && snapshot.role === role) {
        setUpdate({ base: initial, data: snapshot.data });
        return;
      }
    }
    router.refresh();
  });

  useEffect(() => {
    let source: EventSource | undefined;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let fallback: ReturnType<typeof setInterval> | undefined;
    let foreground = false;

    function refresh() {
      if (pending) return;
      pending = setTimeout(() => {
        pending = undefined;
        router.refresh();
      }, 150);
    }

    function stopFallback() {
      clearInterval(fallback);
      fallback = undefined;
    }

    function connect() {
      if (document.hidden || !navigator.onLine || (source && source.readyState !== EventSource.CLOSED)) return;
      source = new EventSource("/api/dashboard/events");
      source.onmessage = event => {
        clearTimeout(pending);
        pending = undefined;
        stopFallback();
        receive(event.data);
      };
      source.onerror = () => {
        if (pending) {
          clearTimeout(pending);
          pending = undefined;
          refresh();
        }
        // Chrome can permanently close a blocked stream. Retry closed
        // streams alongside polling, leaving native retries alone.
        fallback ??= setInterval(() => {
          connect();
          refresh();
        }, 10000);
      };
    }

    function disconnect() {
      foreground = false;
      source?.close();
      source = undefined;
      stopFallback();
      clearTimeout(pending);
      pending = undefined;
    }

    function blur() {
      foreground = false;
    }

    function resume() {
      if (document.hidden || !navigator.onLine || foreground) return;
      foreground = true;
      // A background timer can remain throttled even after the tab returns.
      clearTimeout(pending);
      pending = undefined;
      if (source?.readyState === EventSource.OPEN) {
        router.refresh();
      } else {
        // A new stream delivers the current data. Only request another
        // page if the connection stalls or fails.
        connect();
        pending = setTimeout(() => {
          pending = undefined;
          router.refresh();
        }, 1500);
      }
    }

    function visibilityChanged() {
      if (document.hidden) disconnect();
      else resume();
    }

    foreground = !document.hidden && navigator.onLine;
    connect();
    window.addEventListener("blur", blur);
    window.addEventListener("focus", resume);
    window.addEventListener("pagehide", disconnect);
    window.addEventListener("pageshow", resume);
    window.addEventListener("offline", disconnect);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", visibilityChanged);
    document.addEventListener("freeze", disconnect);
    document.addEventListener("resume", resume);
    return () => {
      disconnect();
      window.removeEventListener("blur", blur);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pagehide", disconnect);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", visibilityChanged);
      document.removeEventListener("freeze", disconnect);
      document.removeEventListener("resume", resume);
    };
  }, [router, userId, role]);

  // A form action may return new server props. Never mask those with a
  // snapshot belonging to a previous render or account.
  return update && update.base === initial ? update.data : initial;
}
