"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Boxes, FilePlus, Pencil, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Sheet,SheetContent,SheetDescription,SheetFooter,SheetHeader,SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { useCurrencyFormatter } from "@/components/providers/ProjectSettings";
import { cn } from "@/lib/utils";
import motion from "../medicines/catalog-motion.module.css";
import { itemTotal } from "@/lib/inventory/group-pricing";
import type { OrderTemplate } from "@/lib/inventory/ledger-types";
import type { GroupMedicine } from "./group-forms";
import { saveInventoryEntity } from "./actions";
import { ActionLink, LedgerTable } from "./ui";

export default function GroupList({kind,lists,medicines}:{kind:"group"|"template";lists:OrderTemplate[];medicines:GroupMedicine[]}){
  const [query,setQuery]=useState("");
  const [selected,setSelected]=useState<OrderTemplate|null>(null);
  const [deleting,setDeleting]=useState<OrderTemplate|null>(null);
  const [pending,startTransition]=useTransition();
  const [error,setError]=useState("");
  const router=useRouter(), money=useCurrencyFormatter();
  const path=kind==="group"?"/inventory/batches":"/inventory/templates";
  const label=kind==="group"?"batch":"template";
  const visible=lists.filter(l=>[l.name,l.group_code].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
  const price=(i:OrderTemplate["items"][number])=>i.unitPrice ?? medicines.find(m=>m.id===i.medicineId)?.price ?? null;
  const total=(l:OrderTemplate)=>itemTotal(l.items.map(i=>({...i,unitPrice:price(i)})));
  const units=(l:OrderTemplate)=>l.items.reduce((n,i)=>n+i.quantity,0);
  return <>
    <div className="rounded-xl border border-border bg-card p-3"><SearchInput value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Search ${label}s`}/></div>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {visible.map(l=>{
        const amount=total(l);
        return <article key={l.id} className="flex min-w-0 flex-col rounded-2xl border border-border bg-card transition duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md motion-reduce:transform-none">
          <button className="flex items-start gap-3 p-4 text-left hover:text-primary sm:p-5" onClick={()=>setSelected(l)} aria-label={`Quick view ${l.name}`}>
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Boxes className="size-5"/></span>
            <span className="min-w-0"><span className="block break-words font-semibold">{l.name}</span>
              {l.group_code && <span className="mt-1 block font-mono text-xs text-muted-foreground">{l.group_code}</span>}
              <span className="mt-1 block text-sm text-muted-foreground">{l.items.length} medicines · {units(l)} individual units</span></span>
          </button>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm">
            <span className="font-semibold">{amount===null?"Price incomplete":money(amount)}</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={()=>setSelected(l)}>Quick View</Button>
              <Button size="icon" variant="ghost" aria-label={`Delete ${l.name}`} className="size-8 text-destructive" onClick={()=>{setError("");setDeleting(l);}}><Trash2/></Button>
            </div>
          </div>
        </article>;
      })}
      {!visible.length && <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground md:col-span-2">No {label}s match your search.</p>}
    </div>
    <Sheet open={!!selected} onOpenChange={open=>{if(!open)setSelected(null);}}>
      {selected && <SheetContent side="right" closeClassName="left-4 right-auto top-5" overlayClassName={cn(motion.backdrop,"bg-black/55")} className={cn(motion.drawer,"flex h-dvh w-[calc(100%-1rem)] flex-col gap-0 border-border bg-card p-0 sm:max-w-2xl")}>
        <SheetHeader className="border-b border-border px-5 py-5 pl-16 text-left"><SheetTitle>{selected.name}</SheetTitle>
          <SheetDescription>{selected.group_code ? selected.group_code+" · " : ""}{selected.items.length} medicines · {units(selected)} units</SheetDescription></SheetHeader>
        <div className={cn(motion.panelBody,"min-h-0 flex-1 space-y-4 overflow-y-auto p-5")}>
          <LedgerTable title="Medicines in this list" columns={["Medicine","Quantity","Unit price","Line total"]} rows={selected.items.map(i=>{
            const m=medicines.find(m=>m.id===i.medicineId), unitPrice=price(i);
            return [m?.name??"Unavailable medicine",`${i.quantity} ${m?.unit??""}`,unitPrice===null?"—":money(unitPrice),unitPrice===null?"—":money(itemTotal([{...i,unitPrice}])!)];
          })}/>
          <p className="text-right font-semibold">Total {total(selected)===null?"—":money(total(selected)!)}</p>
        </div>
        <SheetFooter className="flex-wrap border-t border-border p-4">
          <ActionLink href={`${path}/${selected.id}/edit`}><Pencil/> Edit</ActionLink>
          {kind==="group" && <><ActionLink href={`${path}/${selected.id}`}>Full details</ActionLink><ActionLink href={`/inventory/transfers/new?group=${selected.id}`}><Truck/> Ship batch</ActionLink></>}
          <ActionLink href={`/purchases/orders/new?${label==="batch"?"group":"template"}=${selected.id}`} primary><FilePlus/> Create order</ActionLink>
        </SheetFooter>
      </SheetContent>}
    </Sheet>
    <AlertDialog open={!!deleting} onOpenChange={open=>{if(!open&&!pending)setDeleting(null);}}>
      <AlertDialogContent className="border-border bg-card text-foreground">
        <AlertDialogHeader><AlertDialogTitle>Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>{deleting?.name} will disappear from selection lists. Existing orders and shipments keep their saved items.</AlertDialogDescription></AlertDialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={pending||!deleting} onClick={()=>{
            if(!deleting)return;
            startTransition(async()=>{
              try {
                const result=await saveInventoryEntity(kind,deleting.id,{archive:true,version:deleting.version});
                if(result.error){setError(result.error);return;}
                toast.success(`${label==="batch"?"Batch":"Template"} deleted.`);setDeleting(null);router.refresh();
              }catch{setError("Could not delete. Please try again.");}
            });
          }}>{pending?"Deleting…":`Delete ${label}`}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
