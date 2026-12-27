"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function DashboardUpdates() {
  const router = useRouter();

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
      source.onmessage = () => {
        stopFallback();
        refresh();
      };
      source.onerror = () => {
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
      router.refresh();
      connect();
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
  }, [router]);

  return null;
}
