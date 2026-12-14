"use client";

import { useState } from "react";
import { Boxes } from "lucide-react";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { quickPreview, Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatExpiryCutoff } from "@/lib/inventory/expiry";
import { formatCurrency } from "@/lib/utils";
import type { Batch } from "@/lib/inventory/ledger-types";
import { ActionLink, LedgerTable, inputStyle } from "./ui";

export function BatchFacts({ batch, currency }: { batch: Batch; currency: string }) {
  const money = (value: string) => formatCurrency(Number(value),currency);
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
    {Object.entries({
      SKU:batch.sku, "Expiry (PKT)":formatExpiryCutoff(batch.expiry_cutoff), Status:batch.held ? "Held" : "See saleable balance",
      Received:batch.received, "On hand":batch.physical, Saleable:batch.saleable, "In transit":batch.in_transit,
      "Selling price":money(batch.effective_price), "Warranty price":batch.warranty_price ? money(batch.warranty_price) : "—", "Receipt unit costs":batch.cost_min==null ? "—" : batch.cost_min===batch.cost_max ? money(batch.cost_min) : `${money(batch.cost_min)} – ${money(batch.cost_max)}`,
    }).map(([label,value]) => <div className="min-w-0 rounded-xl border border-border bg-background px-3 py-2" key={label}>
      <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-semibold">{value}</dd></div>)}
  </dl>;
}
export default function BatchList({ batches,currency, today }: { batches: Batch[]; currency: string; today: string }) {
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("");
  const [page,setPage]=useState(0);
  const [preview,setPreview]=useState<Batch|null>(null);
  const status=(b: Batch) => b.held ? "Held" : b.expires_on<today ? "Expired" : Number(b.saleable)>0 ? "Saleable" : "No saleable stock";
  const filtered=batches.filter(b=>(!filter || status(b)===filter) && [b.medicine,b.sku,b.lot_number].some(s=>s.toLowerCase().includes(search.trim().toLowerCase())));
  return <>
    <div className="flex flex-wrap gap-3 rounded-xl border border-border bg-card p-3">
      <SearchInput className="min-w-44 flex-1" placeholder="Search medicine, SKU, or lot" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
      <select aria-label="Batch status" className={`${inputStyle} sm:w-48`} value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}>
        {["","Saleable","Held","Expired","No saleable stock"].map(s=><option key={s} value={s}>{s||"All statuses"}</option>)}
      </select>
    </div>
    <LedgerTable title="Medicine batches" columns={["Medicine","Lot","Expiry","On hand","Saleable","In transit","Unit selling price","Warranty price","Status","Actions"]}
      rows={filtered.slice(page*25,(page+1)*25).map(b=>[b.medicine,b.lot_number,formatExpiryCutoff(b.expiry_cutoff),b.physical,b.saleable,b.in_transit,
        formatCurrency(Number(b.effective_price),currency),b.warranty_price ? formatCurrency(b.warranty_price,currency) : "—",status(b),<Button key={b.id} type="button" size="sm" variant="outline" aria-label={`Quick view ${b.lot_number}`} onClick={()=>setPreview(b)}>Quick View</Button>])}/>
    <div className="flex items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{filtered.length} batches</p><div className="flex gap-2">
      <Button variant="outline" disabled={!page} onClick={()=>setPage(page-1)}>Previous</Button><Button variant="outline" disabled={(page+1)*25>=filtered.length} onClick={()=>setPage(page+1)}>Next</Button>
    </div></div>
    <Sheet open={!!preview} onOpenChange={open=>{if(!open)setPreview(null);}}>
      {preview && <SheetContent side="right" overlayClassName={quickPreview.overlay} className={quickPreview.surface}>
        <SheetHeader className={quickPreview.header}>
          <span className={quickPreview.icon}><Boxes className="size-5"/></span>
          <div><SheetTitle className="text-xl text-foreground">{preview.medicine}</SheetTitle><SheetDescription>Lot {preview.lot_number}</SheetDescription></div>
        </SheetHeader>
        <div className={quickPreview.body}><BatchFacts batch={preview} currency={currency}/></div>
        <SheetFooter className={quickPreview.footer}><ActionLink href={`/inventory/expiry/${preview.id}`} primary>View lot details</ActionLink></SheetFooter>
      </SheetContent>}
    </Sheet>
  </>;
}
