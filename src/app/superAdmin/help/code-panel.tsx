"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CodePanel({ title, description, code }: { title: string; description: string; code: string }) {
  const [status, setStatus] = useState("");
  return <details className="rounded-xl border bg-card p-4 sm:p-5">
    <summary className="cursor-pointer text-base font-semibold">{title}</summary>
    <p className="my-3 text-sm leading-relaxed text-muted-foreground">{description}</p>
    <div className="mb-2 flex items-center gap-3">
      <Button size="sm" variant="outline" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(code); setStatus("Copied."); }
        catch { setStatus("Select the text below to copy it."); }
      }}><Copy className="size-4"/> Copy</Button>
      <span role="status" className="text-sm text-muted-foreground">{status}</span>
    </div>
    <pre className="max-h-96 overflow-auto rounded-lg border bg-background p-3 text-xs leading-5"><code>{code}</code></pre>
  </details>;
}
