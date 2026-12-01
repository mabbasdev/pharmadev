"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Coins } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CatalogLookup } from "@/lib/inventory/catalog-types";
import { Field, inputTheme, LookupField } from "./catalog-fields";
import { recordPurchaseCost } from "./actions";

export function RecordCost({ id, currency, options }: { id: string; currency: string; options: CatalogLookup[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const data = new FormData(target);
    setError("");
    startTransition(async () => {
      try {
        const message = await recordPurchaseCost(data);
        if (message) { setError(message); return; }
        target.reset();
        toast.success("Purchase cost recorded.");
      } catch {
        setError("Could not record the purchase cost.");
      }
    });
  }

  return (
    <details className="rounded-2xl border border-border bg-card p-4 sm:p-6">
      <summary className="cursor-pointer font-semibold">Record purchase cost</summary>
      <form onSubmit={submit} className="mt-4 space-y-4">
        <input type="hidden" name="medicineId" value={id} />
        <div className="grid gap-4 sm:grid-cols-2">
          <LookupField kind="supplier" label="Supplier" name="supplierId" options={options} />
          <Field label={`New unit cost (${currency})`} name="amount"><Input className={inputTheme} id="amount" name="amount" inputMode="decimal" required /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="updateReference" /> Use this cost as the new reference purchase price</label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={pending}><Coins /> {pending ? "Recording…" : "Record Cost"}</Button>
      </form>
    </details>
  );
}
