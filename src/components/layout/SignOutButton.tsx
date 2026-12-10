"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";

export function SignOutButton({ admin = false, children, className }: {
  admin?: boolean; children?: ReactNode; className?: string;
}) {
  const [busy, setBusy] = useState(false);
  return <button type="button" title="Sign out" aria-label="Sign out" disabled={busy} className={className ?? "rounded-lg border px-3 py-2 text-sm"}
    onClick={async (event) => {
      event.preventDefault();
      event.stopPropagation();
      setBusy(true);
      try {
        const response = await fetch("/api/auth/sign-out", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ admin }),
        });
        if (!response.ok) throw new Error();
        window.location.replace(admin ? "/superAdmin" : "/login");
      } catch {
        toast.error("Could not sign out. Try again.");
        setBusy(false);
      }
    }}>{children ?? (busy ? "Signing out…" : "Sign out")}</button>;
}
