"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { invoiceUnits } from "@/lib/inventory/invoice-arithmetic";
import { addPOSPayment } from "./shop-actions";

const methods = ["cash", "card", "mobile"] as const;

export function PaymentForm({ saleId, balance, customerId, onRecorded }: { saleId: string; balance: string; customerId?: string; onRecorded?: () => void }) {
  const precision=Number(balance)===Math.round(Number(balance)*100)/100 ? ".01" : ".0001";
  const [payment, setPayment] = useState(() => ({ id: crypto.randomUUID(), amount: balance, method: "cash" as typeof methods[number] }));
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const amount = /^\d+(?:\.\d{0,4})?$/.test(payment.amount) ? invoiceUnits(payment.amount) : BigInt(0);
  const exceedsBalance = amount > invoiceUnits(balance);
  return <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
    event.preventDefault();
    setMessage("");
    if (amount <= BigInt(0) || exceedsBalance) { setMessage("Enter a payment within the outstanding balance."); return; }
    startTransition(async () => {
      const result = await addPOSPayment({ ...payment, saleId, customerId });
      if (result.error) setMessage(result.error);
      else {
        setPayment(current => ({ ...current, id: crypto.randomUUID(), amount: "" }));
        setMessage("Payment recorded.");
        onRecorded?.();
      }
    });
  }}>
    <label className="grid gap-1.5 text-sm">Amount received
      <Input type="number" inputMode="decimal" min={precision} max={balance} step={precision} required value={payment.amount}
        disabled={pending} onChange={event => setPayment({ ...payment, amount: event.target.value })} />
    </label>
    <fieldset className="grid gap-1.5 text-sm">
      <legend className="mb-1.5">Payment method</legend>
      <div className="flex flex-wrap gap-1">
        {methods.map(method => <Button type="button" key={method} aria-pressed={payment.method === method}
          disabled={pending} variant={payment.method === method ? "secondary" : "outline"} className="capitalize"
          onClick={() => setPayment({ ...payment, method })}>{method}</Button>)}
      </div>
    </fieldset>
    <Button type="submit" disabled={pending||amount<=BigInt(0)||exceedsBalance}>{pending ? "Saving…" : "Record payment"}</Button>
    {exceedsBalance&&<p role="alert" className="w-full text-sm text-destructive">Payment cannot exceed the outstanding balance.</p>}
    {message && <p role="status" className="w-full text-sm">{message}</p>}
  </form>;
}
