"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { openWorkspaceChannel } from "@/lib/workspace-sync";

export default function WorkspaceSync() {
  const router = useRouter();

  useEffect(() => {
    const channel = openWorkspaceChannel();
    let lastRefresh = Date.now();
    let stale = false;
    let pending: ReturnType<typeof setTimeout> | undefined;

    function refresh() {
      if (document.visibilityState !== "visible") return;
      clearTimeout(pending);
      pending = setTimeout(() => {
        lastRefresh = Date.now();
        stale = false;
        router.refresh();
      }, 200);
    }

    function refreshIfStale() {
      if (stale || Date.now() - lastRefresh >= 15_000) refresh();
    }

    if (channel) channel.onmessage = event => {
      if (event.data === "workspace-changed") {
        stale = true;
        refresh();
      }
    };
    // A separate browser profile or device cannot receive this tab's broadcast.
    const interval = setInterval(refreshIfStale, 5_000);
    document.addEventListener("visibilitychange", refreshIfStale);
    window.addEventListener("focus", refreshIfStale);

    return () => {
      clearInterval(interval);
      clearTimeout(pending);
      document.removeEventListener("visibilitychange", refreshIfStale);
      window.removeEventListener("focus", refreshIfStale);
      channel?.close();
    };
  }, [router]);

  return null;
}
