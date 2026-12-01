"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { currencies } from "@/lib/settings/currencies";
import { setProjectCurrency } from "./actions";

export default function CurrencySettings({ currency }: { currency: string }) {
  const [selected, setSelected] = useState(currency);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h2 className="font-semibold">Project currency</h2>
        <p className="mt-1 text-sm text-muted-foreground">Changes the currency used to display existing amounts. Amounts are not converted.</p>
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          try { setMessage(await setProjectCurrency(selected) ?? "Currency saved."); }
          catch { setMessage("Could not save the currency."); }
        });
      }}>
        <Select value={selected} onValueChange={setSelected} disabled={pending}>
          <SelectTrigger aria-label="Project currency" className="w-32 border-border bg-background text-foreground focus:ring-primary/30">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="border-border bg-card text-foreground">
            {[...new Set([currency, ...currencies])].map((code) => <SelectItem key={code} value={code} className="focus:bg-muted focus:text-foreground">{code}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button type="submit" disabled={pending || selected === currency}>{pending ? "Saving…" : "Save currency"}</Button>
      </form>
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </section>
  );
}
