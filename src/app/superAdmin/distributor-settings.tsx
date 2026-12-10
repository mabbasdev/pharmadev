"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setDistributorName } from "./actions";

export default function DistributorSettings({ name }: { name: string }) {
  const [message, save, pending] = useActionState(async (_: string, form: FormData) =>
    await setDistributorName(String(form.get("name") ?? "")) ?? "Distributor name saved.", "");
  return <section className="space-y-3 rounded-xl border bg-card p-5">
    <h2 className="font-semibold">Distributor identity</h2>
    <form action={save} className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-60 flex-1 gap-2 text-sm">Distributor name
        <Input name="name" defaultValue={name} required maxLength={160}/>
      </label>
      <Button disabled={pending}>{pending ? "Saving…" : "Save distributor"}</Button>
    </form>
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
  </section>;
}
