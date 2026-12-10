"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export default function ActivatePage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function activate() {
    setBusy(true);
    try {
      const key = window.location.hash.slice(1);
      const result = await fetch("/api/auth/activate", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
      });
      if (result.ok) {
        window.location.replace("/superAdmin");
        return;
      }
    } catch { /* Show the same response for failed navigation and invalid links. */ }
    setError("This page could not be found.");
    setBusy(false);
  }
  return <main className="mx-auto grid min-h-screen max-w-sm content-center gap-4 p-6">
    <Button onClick={activate} disabled={busy}>{busy ? "Opening…" : "Continue"}</Button>
    {error && <p role="status">{error}</p>}
  </main>;
}
