"use client";

import { useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function DatabaseTools() {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setStatus("");
    try {
      const response = await fetch("/superAdmin/database", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "backup", key: form.get("key") }),
      });
      if (!response.ok) {
        setStatus((await response.json()).message);
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = response.headers.get("Content-Disposition")?.match(/filename="([\w.-]+)"/)?.[1] ?? "pharmadev-backup.dump";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
      setStatus("Database backup downloaded.");
    } catch {
      setStatus("Could not download the backup.");
    } finally {
      setPending(false);
    }
  }

  return <section className="space-y-3 rounded-xl border bg-card p-5">
    <h2 className="font-semibold">Download database backup</h2>
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className="grid w-full max-w-xs gap-2 text-sm">Local maintenance key
        <Input type="password" name="key" autoComplete="off" required/>
      </label>
      <Button disabled={pending}><Download className="size-4"/>{pending ? "Preparing backup…" : "Download backup"}</Button>
    </form>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </section>;
}
