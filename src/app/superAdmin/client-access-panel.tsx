"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { buildStaffSql, updateClientAccess } from "./client-access-actions";
import type { readClientAccess } from "./client-access-data";

const field = "w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary";
const card = "space-y-4 rounded-xl border bg-card p-5";

function Controls({ action, id, label, children }: { action: string; id?: string; label: string; children?: ReactNode }) {
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    try {
      const message = await updateClientAccess(data);
      setStatus(message ?? "Saved.");
      if (!message) {
        const secret = event.target instanceof HTMLFormElement ? event.target.elements.namedItem("secret") : null;
        if (secret instanceof HTMLInputElement) secret.value = "";
      }
    } catch {
      setStatus("Could not save the change.");
    } finally {
      setPending(false);
    }
  }
  return <form className="grid items-end gap-2" onSubmit={submit}>
    <input type="hidden" name="action" value={action}/>
    {id && <input type="hidden" name="id" value={id}/>}
    {children}
    <div><Button size="sm" variant="outline" disabled={pending}>{pending ? "Saving…" : label}</Button></div>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </form>;
}

function AccountSql() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setQuery("");
    setPending(true);
    try {
      const result = await buildStaffSql(new FormData(form));
      setQuery(result.sql ?? "");
      setStatus(result.error ?? "");
      if (result.sql) (form.elements.namedItem("password") as HTMLInputElement).value = "";
    } catch {
      setStatus("Could not generate SQL.");
    } finally {
      setPending(false);
    }
  }

  return <div className="space-y-3">
    <h3 className="font-semibold">Create account or change password</h3>
    <p className="text-sm text-muted-foreground">Generate the query and run it in this client’s Neon SQL Editor. To change a password, generate and run a fresh query using the same email and the new password. Existing sessions for that account will end.</p>
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-3">
      <label className="grid gap-1 text-sm">Full name<input className={field} name="name" maxLength={160} required/></label>
      <label className="grid gap-1 text-sm">Email<input className={field} type="email" name="email" maxLength={160} required/></label>
      <label className="grid gap-1 text-sm">Password<input className={field} type="password" autoComplete="new-password" name="password" minLength={12} maxLength={128} required/></label>
      <div><Button size="sm" disabled={pending}>{pending ? "Generating…" : "Generate SQL"}</Button></div>
    </form>
    {query && <div className="space-y-2">
      <textarea aria-label="Generated account SQL" rows={7} readOnly className={`${field} font-mono`} value={query}/>
      <Button size="sm" variant="outline" onClick={async () => {
        try { await navigator.clipboard.writeText(query); setStatus("SQL copied."); }
        catch { setStatus("Select and copy the query from the text box."); }
      }}>Copy SQL</Button>
    </div>}
    {status && <p role="status" className="text-sm">{status}</p>}
  </div>;
}

type Data = Awaited<ReturnType<typeof readClientAccess>>;

export default function ClientAccessPanel({ data }: { data: Data }) {
  const { settings, staff, browsers, notices, credentials } = data;
  const providers = { neon: "Neon", imagekit: "ImageKit", "better-auth": "Better Auth" };
  return <div id="client-access" className="grid gap-4">
    <section className={card}>
      <h2 className="text-lg font-bold">Client access</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controls action="cap" label="Save browser limit">
          <label className="grid gap-1 text-sm">Browser limit<input name="limit" type="number" min={1} max={100} required defaultValue={settings.deviceLimit} className={field}/></label>
        </Controls>
        <Controls key={String(settings.suspended)} action={settings.suspended ? "resume" : "suspend"} label={settings.suspended ? "Restore client access" : "Suspend client access"}>
          {settings.suspended ? <p className="text-sm">Suspended {settings.reason && `· ${settings.reason}`}</p> :
            <label className="grid gap-1 text-sm">Suspension reason<input name="reason" maxLength={300} className={field} placeholder="Shown to staff when they try to sign in"/></label>}
        </Controls>
      </div>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Staff accounts</h2>
      <AccountSql/>
      <ul className="divide-y">
        {staff.map((user) => <li key={user.id} className="flex flex-wrap justify-between gap-3 py-3">
          <div><p className="font-semibold">{user.name}</p><p className="text-sm text-muted-foreground">{user.email} · {user.revoked ? "Revoked" : "Active"}</p></div>
          <Controls key={String(user.revoked)} action={user.revoked ? "restore-staff" : "revoke-staff"} id={user.id} label={user.revoked ? "Restore" : "Revoke"}>
            {!user.revoked && <input name="reason" aria-label="Account revocation reason" maxLength={300} placeholder="Reason (optional)" className={field}/>}
          </Controls>
        </li>)}
      </ul>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Registered browsers</h2>
      <p className="text-sm text-muted-foreground">{browsers.filter((item) => !item.revoked).length} of {settings.deviceLimit} slots used</p>
      <ul className="divide-y">
        {browsers.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-3 py-3">
          <div className="min-w-0"><p className="break-all text-sm">{item.label}</p><p className="text-sm text-muted-foreground">{item.email} · {item.revoked ? "Revoked" : "Active"}</p></div>
          <Controls key={String(item.revoked)} action={item.revoked ? "restore-browser" : "revoke-browser"} id={item.id} label={item.revoked ? "Restore" : "Revoke"}/>
        </li>)}
      </ul>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Client messages</h2>
      <Controls action="publish" label="Publish">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Type<select name="kind" className={field}><option value="message">Message</option><option value="alert">Alert</option><option value="notification">Notification</option></select></label>
          <label className="grid gap-1 text-sm">Send to<select name="id" className={field}><option value="">All staff</option>
            {staff.filter((user) => !user.revoked).map((user) => <option value={user.id} key={user.id}>{user.name} · {user.email}</option>)}</select></label>
        </div>
        <label className="grid gap-1 text-sm">Title<input name="title" maxLength={120} required className={field}/></label>
        <label className="grid gap-1 text-sm">Message<textarea name="body" rows={3} maxLength={2000} required className={field}/></label>
      </Controls>
      <ul className="divide-y">
        {notices.map((notice) => <li key={notice.id} className="flex flex-wrap justify-between gap-3 py-3">
          <div><p className="font-semibold">{notice.title}</p><p className="text-sm text-muted-foreground">{notice.kind} · {notice.email ?? "All staff"} · {notice.acknowledgements} acknowledged{notice.revoked && " · Revoked"}</p></div>
          {!notice.revoked && <Controls action="revoke-notice" id={notice.id} label="Revoke"/>}
        </li>)}
      </ul>
    </section>
    <section className={card}>
      <h2 className="text-lg font-bold">Deployment credentials</h2>
      <p className="text-sm text-muted-foreground">Edit account labels and vault references here. To rotate Neon or Better Auth, update the deployment environment and redeploy. An ImageKit key saved here takes effect immediately and is stored encrypted.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th className="p-2">Provider</th><th className="p-2">Live configuration</th><th className="p-2">Account and rotation</th></tr></thead>
        <tbody className="divide-y">
        {credentials.map((entry) => <tr key={entry.service} className="align-top">
          <th className="p-2">{providers[entry.service]}</th><td className="p-2">{entry.service === "imagekit" && entry.stored ? "Encrypted key override" : entry.configured ? "Configured" : "Missing"}</td>
          <td className="min-w-64 p-2"><Controls action="credential" id={entry.service} label="Save">
            <label className="grid gap-1">Account label<input className={field} name="account" maxLength={160} defaultValue={entry.account}/></label>
            <label className="grid gap-1">Vault reference<input className={field} name="vault" maxLength={160} defaultValue={entry.vault}/></label>
            {entry.service === "imagekit" && <label className="grid gap-1">New private key<input type="password" name="secret" autoComplete="new-password" maxLength={2048}
              className={field} placeholder={entry.stored ? "Encrypted key saved" : "Optional"}/></label>}
            {entry.stored && <label className="flex items-center gap-2"><input type="checkbox" name="clear" className="accent-primary"/>Use environment key instead</label>}
          </Controls></td>
        </tr>)}
        </tbody>
      </table></div>
    </section>
  </div>;
}
