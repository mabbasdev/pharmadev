"use client";

import { useRef,useState,useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { invoiceAmount } from "@/lib/inventory/invoice-arithmetic";
import { previewItemCredit } from "@/lib/inventory/refund-preview";
import { formatCurrency } from "@/lib/utils";
import type { RefundableLine } from "@/lib/inventory/sales";
import { Field, inputStyle, panelStyle, LedgerTable } from "../../inventory/_ledger/ui";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { refundSaleItems } from "../sales-actions";

const reasons=["Customer returned item","Incorrect item supplied","Damaged item","Billing error"];

export function RefundForm({id,currency,lines,originalNet,originalTax,balance}:{id:string;currency:string;lines:RefundableLine[];originalNet:string;originalTax:string;balance:string}) {
  const [reason,setReason]=useState("");
  const [method,setMethod]=useState("cash");
  const [pending,start]=useTransition();
  const [error,setError]=useState("");
  const [quantities,setQuantities]=useState<Record<string,number>>({});
  const request=useRef<string|null>(null);
  const router=useRouter();
  if(!lines.length)return <p className={panelStyle}>There are no units left to refund on this sale.</p>;
  const amounts=previewItemCredit(lines,quantities,{
    net:originalNet,tax:originalTax,creditedNet:lines[0].credited_net,creditedTax:lines[0].credited_tax,balance,
  });
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const items=lines.flatMap(line=>{
      const quantity=Number(data.get("quantity-"+line.id));
      return quantity>0?[{lineId:line.id,quantity,restock:data.has("restock-"+line.id)}]:[];
    });
    if(!items.length){setError("Enter a quantity for at least one item.");return;}
    request.current??=crypto.randomUUID();
    const requestId=request.current;
    setError("");
    start(async()=>{
      try{
        const result=await refundSaleItems({saleId:id,requestId,reason:String(data.get("reason")),method,items});
        if(result.error){setError(result.error);return;}
        router.push(`/sales/returns/${result.id}`);
      }catch{setError("Could not confirm the refund. Retry with the same details.");}
    });
  }}>
    <fieldset disabled={pending} className="space-y-4">
      <LedgerTable title="Items available to refund" columns={["Item","Unit price","Available","Return quantity","Restock"]}
        rows={lines.map(line=>[
          <div key="name">{line.name}{line.lot&&<p className="text-xs text-muted-foreground">Lot {line.lot}</p>}</div>,
          formatCurrency(line.unit_price,currency),line.remaining,
          <input key="quantity" className={inputStyle} aria-label={`Return quantity for ${line.name}`} name={"quantity-"+line.id}
            type="number" min={0} max={line.remaining} step={1} defaultValue={0} onChange={event=>{const value=event.target.valueAsNumber;setQuantities(current=>({...current,[line.id]:value}));}}/>,
          <input key="restock" type="checkbox" className="size-4 accent-primary" aria-label={`Restock ${line.name}`} name={"restock-"+line.id}/>,
        ])}/>
      <dl aria-live="polite" className="grid gap-3 rounded-xl border bg-background p-4 sm:grid-cols-3">
        {([["Return credit",amounts.credit],["Applied to balance",amounts.againstBalance],["Refund payout",amounts.payout]] as const).map(([label,value])=>
          <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-lg font-semibold">{formatCurrency(invoiceAmount(value),currency)}</dd></div>)}
      </dl>
      <p className="text-sm text-muted-foreground">The preview uses the displayed balance. Posting rechecks the current balance and applies the credit before calculating any payout. Select Restock only for returned units eligible for sale.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Field label="Reason"><input className={inputStyle} name="reason" required maxLength={500} value={reason} onChange={event=>setReason(event.target.value)}/></Field>
          <span className="flex flex-wrap gap-2 pt-1">{reasons.map(suggestion=><Button key={suggestion} type="button" size="sm" variant="outline"
            aria-pressed={reason===suggestion} onClick={()=>setReason(suggestion)}>{suggestion}</Button>)}</span>
        </div>
        <Field label="Refund method"><CatalogSelect label="Refund method" value={method} onChange={setMethod}
          items={[{value:"cash",label:"Cash"},{value:"card",label:"Card"},{value:"mobile",label:"Mobile"}]}/></Field>
      </div>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit">{pending?"Recording…":"Record refund"}</Button>
    </fieldset>
  </form>;
}
