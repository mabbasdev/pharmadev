"use client";

import { useEffect, useRef } from "react";

export default function ActiveAlertDigests() {
  const pending = useRef(false);

  useEffect(() => {

    async function check() {
      if (pending.current || document.visibilityState !== "visible" || !navigator.onLine) return;

      pending.current = true;
      try {
        await fetch("/api/expiry-email/active", { method: "POST" });
      } catch {
        // Retry on the next visible check or when the browser reconnects.
      } finally {
        pending.current = false;
      }
    }

    const interval = window.setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    void check();

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, []);

  return null;
}
