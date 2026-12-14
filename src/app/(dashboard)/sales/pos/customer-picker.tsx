"use client";
import { PricingBadge } from "@/components/ui/pricing-badge";
import { customerPricingTier } from "@/lib/inventory/pricing-tier";
import { useState } from "react";
import { Building2,ChevronDown,Plus,UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { Popover,PopoverContent,PopoverTrigger } from "@/components/ui/popover";
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from "@/components/ui/dialog";
import { CustomerForm } from "../../customers/_directory/customer-form";
import type { POSCustomer,CustomerGroup } from "@/lib/inventory/shop-types";

export default function CustomerPicker({customers,groups,value,onChange,canCreate}:{
  customers:POSCustomer[];groups:CustomerGroup[];value:POSCustomer|null;onChange:(customer:POSCustomer|null)=>void;canCreate:boolean;
}){
  const [open,setOpen]=useState(false),[adding,setAdding]=useState(false);
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("all");
  const q=query.trim().toLowerCase();
  const results=customers.filter(c=>(filter==="all"||c.kind===filter)&&[c.name,c.phone,c.group_name??""].some(v=>v.toLowerCase().includes(q)));
  return <>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button variant="outline" className="h-auto min-h-11 w-full justify-start gap-2 rounded-xl bg-background p-2.5 text-foreground" aria-label="Select customer">
        {value?.kind==="pharmacy"?<Building2/>:<UserRound/>}<span className="min-w-0 flex-1 text-left">
          <span className="block truncate">{value?.name??"Walk-in customer"}</span>
          {value&&<span className="block truncate text-xs font-normal text-muted-foreground">{value.kind==="pharmacy"?"Pharmacy":"Individual"}{value.group_name?` · ${value.group_name} · ${Number(value.discount)}% off`:""}</span>}
        </span><ChevronDown/></Button></PopoverTrigger>
      <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] border-border bg-card p-2 text-foreground">
        <SearchInput aria-label="Search POS customers" placeholder="Search name, phone or group" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="my-2 flex flex-wrap gap-1">{[["all","All"],["individual","Individuals"],["pharmacy","Pharmacies"]].map(([key,label])=>
          <Button key={key} type="button" size="sm" variant={key===filter?"default":"ghost"} onClick={()=>setFilter(key)}>{label}</Button>)}</div>
        <div className="max-h-56 space-y-1 overflow-y-auto">
          <button className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted" onClick={()=>{onChange(null);setOpen(false);}}><UserRound className="size-4"/> Walk-in customer</button>
          {results.map(c=><button key={c.id} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted"
            onClick={()=>{onChange(c);setOpen(false);}}>
            {c.kind==="pharmacy"?<Building2 className="size-4 shrink-0"/>:<UserRound className="size-4 shrink-0"/>}
            <span className="min-w-0 flex-1 truncate">{c.name}</span><PricingBadge customer tier={customerPricingTier(c)}/>{c.group_name&&<span className="rounded-full bg-primary/10 px-2 py-1 text-xs">{c.group_name}</span>}
          </button>)}
          {!results.length&&q&&<p className="p-2 text-xs text-muted-foreground">No matching customers.</p>}
        </div>
        {canCreate&&<Button type="button" variant="outline" className="mt-2 w-full" onClick={()=>{setOpen(false);setAdding(true);}}><Plus/> Add customer or pharmacy</Button>}
      </PopoverContent>
    </Popover>
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent><DialogHeader><DialogTitle>New customer</DialogTitle>
      <DialogDescription>Save an individual or pharmacy and add them to this sale.</DialogDescription></DialogHeader>
      {adding&&<CustomerForm groups={groups} onSaved={c=>{onChange(c);setAdding(false);}}/>}
    </DialogContent></Dialog>
  </>;
}
