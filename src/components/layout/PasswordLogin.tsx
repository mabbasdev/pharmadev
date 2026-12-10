"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Pill } from "lucide-react";
import { Button } from "@/components/ui/button";

type Mode = "login" | "request" | "reset";
const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary";

export default function PasswordLogin({ admin = false, token = "" }: { admin?: boolean; token?: string }) {
  const [mode, setMode] = useState<Mode>(admin && token ? "reset" : "login");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setStatus("");
    try {
      const path = mode === "request" ? "request-password-reset" : mode === "reset" ? "reset-password" : "sign-in/email";
      const email = String(fields.get("email") ?? "").trim().toLowerCase();
      const password = fields.get("password");
      const response = await fetch(`/api/auth/${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "reset" ? { admin, token, newPassword: password } : { admin, email, password }),
      });
      const result = await response.json() as { message?: string };
      if (response.ok && mode === "login") {
        window.location.replace(admin ? "/superAdmin" : "/dashboard");
        return;
      }
      if (response.ok && mode === "reset") {
        window.history.replaceState(null, "", "/superAdmin");
        setMode("login");
      }
      setStatus(result.message ?? "The request could not be completed.");
    } catch {
      setStatus("The request could not be completed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto w-full max-w-md space-y-6 rounded-3xl border bg-card p-6 sm:p-9 text-card-foreground shadow-xl">
    <header className="space-y-3">
      <div className="flex items-center gap-2.5 font-bold">
        <span className="grid size-10 place-items-center rounded-xl bg-[#C9F15A] text-[#003032]"><Pill className="size-5" aria-hidden="true"/></span>
        PharmaDev
      </div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{mode === "request" ? "Recover admin access" : mode === "reset" ? "Set a new password" : admin ? "Administrator sign-in" : "Sign in to your workspace"}</h1>
    </header>
    <form key={mode} className="grid gap-4" onSubmit={submit}>
      {mode !== "reset" && <label className="grid gap-1.5 text-sm font-medium">Email
        <input className={field} name="email" type="email" autoComplete="username" maxLength={160} required placeholder="name@example.com"/>
      </label>}
      {mode !== "request" && <label className="grid gap-1.5 text-sm font-medium">{mode === "reset" ? "New password" : "Password"}
        <div className="relative">
        <input className={`${field} pr-12`} name="password" type={visible ? "text" : "password"} autoComplete={mode === "reset" ? "new-password" : "current-password"}
          minLength={mode === "reset" ? 12 : undefined} maxLength={128} required/>
        <button type="button" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground hover:text-foreground"
          aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff className="size-4"/> : <Eye className="size-4"/>}
        </button>
        </div>
      </label>}
      {status && <p role="status" className="rounded-lg bg-muted p-3 text-sm">{status}</p>}
      <Button size="lg" disabled={busy}>{busy ? "Please wait…" : mode === "request" ? "Email reset link" : mode === "reset" ? "Save new password" : "Sign in"}{mode === "login" && !busy && <ArrowRight className="size-4"/>}</Button>
    </form>
    {admin && <button className="text-sm text-primary underline underline-offset-4" type="button" disabled={busy}
      onClick={() => { setMode(mode === "login" ? "request" : "login"); setStatus(""); }}>
      {mode === "login" ? "Forgot password?" : "Back to sign in"}
    </button>}
  </section>;
}
