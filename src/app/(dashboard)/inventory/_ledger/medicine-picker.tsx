"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchInput } from "@/components/ui/search-input";

export type MedicineOption = { id:string; name:string; search?:string };

export function MedicinePicker({id,medicines,value,onChange}:{
  id?:string;
  medicines:MedicineOption[];value:string;onChange:(id:string)=>void;
}){
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState("");
  const words=query.trim().toLowerCase().split(/\s+/);
  const matches=medicines.filter(m=>words.every(word=>(m.name+" "+(m.search??"")).toLowerCase().includes(word)));
  const selected=medicines.find(m=>m.id===value);
  function choose(id:string){
    onChange(id);
    setOpen(false);
  }

  return <Popover open={open} onOpenChange={next=>{setOpen(next);if(next)setQuery("");}}>
    <input type="hidden" name="medicineId" value={value}/>
    <PopoverTrigger asChild>
      <Button id={id} type="button" variant="outline" aria-label={selected? `Medicine, ${selected.name}`:"Select medicine"} className="w-full justify-between gap-2 border-border bg-background font-normal text-foreground dark:text-foreground">
        <span className="truncate">{selected?.name??"Select medicine"}</span><ChevronDown className="size-4 shrink-0 opacity-60"/>
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" className="border-border bg-card text-card-foreground w-[max(16rem,var(--radix-popover-trigger-width))] max-w-[calc(100vw-2rem)] p-2">
      <SearchInput aria-label="Search medicines" placeholder="Name, SKU, formula, barcode or category" value={query} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();if(matches.length)choose(matches[0].id);}if(e.key==="ArrowDown"){e.preventDefault();e.currentTarget.closest("[data-radix-popper-content-wrapper]")?.querySelector<HTMLButtonElement>("[data-medicine-option]")?.focus();}}}/>
      <div className="mt-2 max-h-60 overflow-y-auto" aria-label="Matching medicines">
        {matches.map(m=><Button data-medicine-option key={m.id} type="button" variant="ghost" onClick={()=>choose(m.id)} className="w-full justify-start gap-2 text-left font-normal text-foreground dark:text-foreground hover:bg-muted">
          {value===m.id&&<Check className="size-4 text-primary"/>}<span className="truncate">{m.name}</span>
        </Button>)}
        {!matches.length&&<p className="p-3 text-sm text-muted-foreground">No matching medicines</p>}
      </div>
    </PopoverContent>
  </Popover>;
}
