"use client";
import { useState,type FormEvent } from "react";
import { Plus,Truck,Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { CatalogSelect } from "../medicines/catalog-fields";
import { Field,inputStyle,panelStyle } from "../_ledger/ui";
import { QuantityInput } from "../_ledger/quantity-input";
import { usePosting } from "../_ledger/forms";
import { requestShipment } from "../_ledger/shop-actions";
import type { Warehouse, OrderTemplate } from "@/lib/inventory/ledger-types";

type Product={id:string;name:string;formula:string;sku:string;barcode:string;unit:string};
type Balance={medicine_id:string;warehouse_id:string;quantity:number};

export default function ShipmentForm({warehouses,medicines,balances,reference,initialSource,initialBatch}:{
  warehouses:Warehouse[];medicines:Product[];balances:Balance[];reference:string;initialSource?:string;
  initialBatch?:OrderTemplate;
}){
  const active=warehouses.filter(w=>w.active);
  const [source,setSource]=useState(initialSource&&active.some(w=>w.id===initialSource)?initialSource:"");
  const [destination,setDestination]=useState("");
  const [mode,setMode]=useState(initialBatch?.items.length?"individual":"available");
  const [query,setQuery]=useState("");
  const [selected,setSelected]=useState<Record<string,string>>(()=>Object.fromEntries((initialBatch?.items??[]).map(r=>[r.medicineId,String(r.quantity)])));
  const [problem,setProblem]=useState("");
  const {submit,error,pending}=usePosting();
  const available=new Map(balances.filter(b=>b.warehouse_id===source && b.quantity>0).map(b=>[b.medicine_id,b.quantity]));
  const search=query.trim().toLocaleLowerCase();
  const matches=medicines.filter(m=>[m.name,m.formula,m.sku,m.barcode].some(v=>v.toLocaleLowerCase().includes(search)));
  const displayed=matches.filter(m=>mode==="available"?available.has(m.id):!(m.id in selected));
  const picked=medicines.filter(m=>m.id in selected);
  function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setProblem("");
    const items=Object.entries(selected).filter(([,v])=>v.trim()!==""&&Number(v)!==0).map(([medicineId,v])=>({medicineId,quantity:Number(v)}));
    if(!items.length || items.some(i=>!Number.isSafeInteger(i.quantity)||i.quantity<1||i.quantity>Math.min(1000000,available.get(i.medicineId)??0))){
      setProblem("Enter positive quantities within the selected warehouse’s available stock.");return;
    }
    const matchesBatch=initialBatch && initialBatch.items.length===items.length &&
      initialBatch.items.every(i=>items.some(p=>p.medicineId===i.medicineId&&p.quantity===i.quantity));
    const form=new FormData(event.currentTarget);
    submit(async id=>{
      const result=await requestShipment(id,{warehouseId:source,destinationId:destination,reference:String(form.get("reference")),items,
        ...(matchesBatch?{batchId:initialBatch.id,batchVersion:initialBatch.version}:{})});
      return {...result,next:`/inventory/transfers/${id}`};
    });
  }
  const errors=problem||error;
  return <form className={panelStyle} onSubmit={send}><fieldset disabled={pending} className="min-w-0 space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid gap-2"><span className="text-sm font-medium">Source warehouse</span>
        <CatalogSelect label="Source warehouse" value={source} placeholder="Select source" onChange={v=>{
          if(source&&v!==source)setSelected({});setSource(v);if(destination===v)setDestination("");setProblem("");
        }} items={active.map(w=>({value:w.id,label:w.name}))}/></div>
      <div className="grid gap-2"><span className="text-sm font-medium">Destination</span>
        <CatalogSelect label="Destination" value={destination} placeholder="Select destination" onChange={setDestination}
          items={active.filter(w=>w.id!==source).map(w=>({value:w.id,label:w.name}))}/></div>
      <div className="grid gap-2"><span className="text-sm font-medium">Ship</span>
        <CatalogSelect label="Ship" value={mode} onChange={v=>{setMode(v);setSelected({});setQuery("");setProblem("");}}
          items={[{value:"available",label:"Available medicines in this warehouse"},{value:"individual",label:"Individual medicines"}]}/></div>
      <Field label="Shipment reference"><input className={inputStyle} name="reference" defaultValue={reference} maxLength={100} required/></Field>
    </div>
    {initialBatch && <p className="text-sm text-muted-foreground">Items from batch {initialBatch.group_code || initialBatch.name}. The shipment retains the batch reference when its items and quantities match.</p>}
    {source ? <>
      <SearchInput aria-label="Find medicine to ship" placeholder="Search by name, formula, SKU, or barcode" value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-background/50">
        {displayed.map(m=>{
          const limit=Math.min(available.get(m.id)??0,1000000);
          return <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-muted/35">
            <div className="min-w-0"><p className="break-words text-sm font-semibold">{m.name}</p>
              <p className="text-xs text-muted-foreground">{m.sku} · {limit} {m.unit} available</p></div>
            <Button size="sm" type="button" variant="outline" disabled={!limit||m.id in selected}
              aria-label={`Add ${m.name}`} onClick={()=>setSelected(o=>({...o,[m.id]:"1"}))}><Plus/> {m.id in selected?"Added":"Add"}</Button>
          </div>;
        })}
        {!displayed.length&&<p className="p-4 text-sm text-muted-foreground">No matching medicines.</p>}
      </div>
    </>:<p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">Select a source warehouse to check available quantities.</p>}
    {picked.length>0&&<section className="space-y-2"><h2 className="font-semibold">Shipment items</h2>
      {picked.map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div><p className="text-sm font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{available.get(m.id)??0} {m.unit} available</p></div>
        <div className="flex w-full items-start gap-2 sm:w-auto">
          <QuantityInput name={`quantity-${m.id}`} label={`Quantity for ${m.name}`} initial={Number(selected[m.id])}
            max={Math.min(available.get(m.id)??0,1000000)}
            onCountChange={value=>setSelected(o=>({...o,[m.id]:Number.isNaN(value)?"":String(value)}))}/>
          <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${m.name}`} onClick={()=>setSelected(o=>Object.fromEntries(Object.entries(o).filter(([id])=>id!==m.id)))}><Trash2/></Button>
        </div>
      </div>)}
    </section>}
    {errors&&<p role="alert" className="text-sm text-destructive">{errors}</p>}
    <Button type="submit" disabled={!source||!destination||!picked.length||pending}><Truck/> {pending?"Submitting…":"Submit for approval"}</Button>
  </fieldset></form>;
}
