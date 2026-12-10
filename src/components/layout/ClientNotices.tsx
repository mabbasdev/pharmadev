"use client";

import { useEffect, useState } from "react";
import { Bell, CircleAlert, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type Notice = { id: string; title: string; body: string; kind: "message" | "alert" | "notification" };
const icons = { message: MessageSquare, alert: CircleAlert, notification: Bell };

export default function ClientNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    async function refresh() {
      if (document.visibilityState !== "visible") return;
      try {
        const result = await fetch("/api/client-notices", { cache: "no-store", signal: abort.signal });
        if (result.status === 401 || result.status === 403) window.location.replace("/login?denied=1");
        if (result.ok) setNotices(await result.json());
      } catch { /* Retry on the next visible interval. */ }
    }
    void refresh();
    const timer = window.setInterval(refresh, 45_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      abort.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const notice = notices[0];
  if (!notice) return null;
  const Icon = icons[notice.kind];

  async function acknowledge(id: string) {
    setPending(true);
    try {
      const result = await fetch("/api/client-notices", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      if (!result.ok) throw new Error();
      setNotices((rows) => rows.filter((row) => row.id !== id));
    } catch {
      toast.error("Could not acknowledge the message. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <aside className={`mb-4 flex flex-wrap items-start gap-3 rounded-xl border p-4 ${notice.kind === "alert" ? "border-warning/50 bg-warning/10" : "border-primary/25 bg-primary/5"}`} aria-live="polite">
    <Icon className="mt-0.5 size-5 text-primary" aria-hidden/>
    <div className="min-w-0 flex-1"><h2 className="font-semibold">{notice.title}</h2>
      <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{notice.body}</p>
      {notices.length > 1 && <p className="mt-1 text-xs text-muted-foreground">{notices.length - 1} more</p>}
    </div>
    <Button size="sm" variant="outline" disabled={pending} onClick={() => acknowledge(notice.id)}>Thanks for reminding</Button>
  </aside>;
}
