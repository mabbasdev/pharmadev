"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currencies } from "@/lib/settings/currencies";
import { createDistributor, setDistributorName } from "./actions";

export default function DistributorSettings({ name }: { name?: string }) {
  const [message, save, pending] = useActionState(async (_: string, form: FormData) => {
    const proposed = String(form.get("name") ?? "");
    const error = name ? await setDistributorName(proposed) : await createDistributor(proposed, String(form.get("currency") ?? ""));
    return error ?? (name ? "Distributor name saved." : "Distributor registered.");
  }, "");
  return <section className="space-y-3 rounded-xl border bg-card p-5">
    <h2 className="font-semibold">Distributor identity</h2>
    <form action={save} className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-60 flex-1 gap-2 text-sm">Distributor name
        <Input name="name" defaultValue={name} required maxLength={160}/>
      </label>
      {!name && <label className="grid gap-2 text-sm">Currency
        <select className="h-9 rounded-md border bg-background px-2" name="currency" defaultValue="PKR">
          {currencies.map(code => <option key={code}>{code}</option>)}
        </select>
      </label>}
      <Button disabled={pending}>{pending ? "Saving…" : name ? "Save distributor" : "Register distributor"}</Button>
    </form>
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}
