"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Wallet } from "lucide-react";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { OutstandingSale } from "@/lib/inventory/shop-types";
import { Button } from "@/components/ui/button";
import { PaymentForm } from "../../inventory/_ledger/payment-form";
import { outstandingSales } from "../../inventory/_ledger/shop-actions";

export function OutstandingBalances({ customerId, selection }: {
  customerId: string;
  selection?: { currency: string; amounts: Record<string,string>; toggle: (sale:OutstandingSale)=>void };
}) {
  const [sales, setSales] = useState<OutstandingSale[]>([]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("Checking outstanding invoices…");
  const [selectedInvoice, setSelectedInvoice] = useState("");
  useEffect(() => {
    let current = true;
    outstandingSales(customerId).then(result => {
      if (!current) return;
      setSales(result.sales ?? []);
      setMessage(result.error ?? "");
    }).catch(() => {
      if (current) setMessage("Could not load outstanding invoices.");
    });
    return () => { current = false; };
  }, [customerId, revision]);

  if (message) return <p className="text-xs text-muted-foreground" role="status">{message}</p>;
  if (!sales.length) return <p className="text-xs text-muted-foreground" role="status">No outstanding invoices.</p>;
  const totals = new Map<string, number>();
  for (const sale of sales) totals.set(sale.currency, (totals.get(sale.currency) ?? 0) + Number(sale.balance));

  return <details open={selection?true:undefined} className="group rounded-xl border border-amber-600/25 bg-amber-500/5">
    <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-amber-800 focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-300 [&::-webkit-details-marker]:hidden">
      <Wallet className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 font-medium">Outstanding · {[...totals].map(([currency, amount]) => formatCurrency(amount, currency)).join(" / ")}</span>
      <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
    </summary>
    <div className="grid gap-2 border-t border-amber-600/20 p-2.5">
      <p className="px-0.5 text-xs text-muted-foreground">{selection ? "Tick an invoice to collect its full balance with this checkout." : "Collect against an older invoice or continue with the current sale."}</p>
      {sales.map(sale => <div key={sale.id} className="grid gap-2 rounded-lg border bg-card p-2.5 text-xs">
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            <p className="font-semibold">{sale.reference || sale.id.slice(0, 8)}</p>
            <p className="text-muted-foreground">{formatDateTime(sale.posted_at)}</p>
          </div>
          <div className="sm:text-right">
            <p className="font-semibold">{formatCurrency(Number(sale.balance), sale.currency)} due</p>
            <p className="text-muted-foreground">{formatCurrency(Number(sale.paid), sale.currency)} paid · {Number(sale.paid) ? "Partial" : "Unpaid"}</p>
          </div>
        </div>
        {selectedInvoice === sale.id && <PaymentForm key={sale.balance} saleId={sale.id} balance={sale.balance} customerId={customerId} onRecorded={() => setRevision(value => value + 1)} />}
        {selection ? <label className="flex items-center gap-2">
          <input type="checkbox" className="accent-primary" checked={Object.hasOwn(selection.amounts,sale.id)}
            disabled={selection.currency!==sale.currency} onChange={()=>selection.toggle(sale)} />
          Include {sale.reference}
        </label> : <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setSelectedInvoice(selectedInvoice === sale.id ? "" : sale.id)}>
          {selectedInvoice === sale.id ? "Close payment" : "Collect payment"}
        </Button>}
      </div>)}
    </div>
  </details>;
}
