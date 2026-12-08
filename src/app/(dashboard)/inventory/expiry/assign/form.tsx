"use client";
import { useRef,useState } from "react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/utils";
import { Plus,Trash2 } from "lucide-react";
import { localDay } from "@/lib/business-period";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { saveStockExpiry } from "@/app/(dashboard)/purchases/actions";
import type { Layer,Warehouse } from "@/lib/inventory/ledger-types";
import { CatalogSelect } from "../../medicines/catalog-fields";
import { Field,inputStyle,panelStyle } from "../../_ledger/ui";
import { usePosting } from "../../_ledger/forms";

export function AssignExpiryForm({warehouses,layers,initial,currency}:{currency:string;warehouses:Warehouse[];layers:Layer[];initial?:Layer}){
  const [warehouse,setWarehouse]=useState(initial?.warehouse_id??warehouses[0]?.id??"");
  const [rows,setRows]=useState([{key:0,layer:initial?.id??""}]);
  const [search,setSearch]=useState("");
  const [expiryError,setExpiryError]=useState("");
  const next=useRef(1);
  const {submit,error,pending}=usePosting();
  const available=layers.filter(layer=>layer.warehouse_id===warehouse);
  const matches=available.filter(layer=>[layer.medicine,layer.sku,layer.lot,layer.receipt_reference,layer.origin_reference,layer.origin_supplier].some(value=>value?.toLowerCase().includes(search.trim().toLowerCase())));
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();const data=new FormData(event.currentTarget);
    if(rows.some(({key})=>!data.get(`expiry-${key}`))){
      setExpiryError("Choose an expiry date for each stock line.");
      return;
    }
    setExpiryError("");
    const target=data.get(`lot-${rows[0].key}`);
    submit(async request=>{
      const result=await saveStockExpiry(request,{warehouse,lines:rows.map(({key,layer})=>({
      layerId:layer,quantity:data.get(`quantity-${key}`),expiryDate:data.get(`expiry-${key}`),expiryTime:data.get(`time-${key}`)||null,lot:data.get(`lot-${key}`),
      }))});
      if(!result.error)toast.success("Expiry recorded");
      const query=new URLSearchParams({warehouse});
      if(rows.length===1&&typeof target==="string"&&target.trim())query.set("q",target.trim());
      return {...result,next:`/inventory/expiry?${query}`};
    });
  }}>
    <fieldset disabled={pending} className="space-y-4">
      <div className="grid items-end gap-3 sm:grid-cols-2">
        <Field label="Warehouse"><CatalogSelect label="Warehouse" value={warehouse} items={warehouses.map(w=>({value:w.id,label:w.name}))}
          onChange={value=>{setWarehouse(value);setRows([{key:next.current++,layer:""}]);}}/></Field>
        <SearchInput placeholder="Filter by medicine, SKU, lot, supplier or receipt" value={search} onChange={event=>setSearch(event.target.value)}/>
      </div>
      <p className="text-sm text-muted-foreground">Only the units you enter move into the new expiry lot. Stock quantity and original unit cost stay the same.</p>
      {rows.map(row=>{
        const layer=available.find(entry=>entry.id===row.layer);
        return <div className="space-y-3 rounded-lg border bg-background/40 p-3" key={row.key}>
          <Field label="Medicine and source lot"><CatalogSelect label="Medicine and source lot" value={row.layer} placeholder="Choose stock"
            items={(layer&&!matches.includes(layer)?[layer,...matches]:matches).map(entry=>({value:entry.id,label:`${entry.medicine} · ${entry.lot||"No expiry lot"} · ${entry.quantity} on hand · ${entry.origin_reference || entry.origin_id.slice(0,8)} · ${entry.origin_supplier ?? "Stock source"}`}))}
            onChange={value=>setRows(current=>current.map(r=>r.key===row.key?{...r,layer:value}:r))}/></Field>
          {layer&&<p className="text-sm text-muted-foreground">Original document {layer.origin_reference||layer.origin_id.slice(0,8)} · {layer.origin_supplier??"Stock source"} · {layer.unit_cost===null?"Unknown unit cost":`${formatCurrency(layer.unit_cost,currency)} per unit`}</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Units"><input className={inputStyle} name={`quantity-${row.key}`} type="number" min={1} max={layer?.quantity} required/></Field>
            <Field label="Expiry date"><ReportDatePicker name={`expiry-${row.key}`} label="Expiry date" initial="" minDate={localDay()}/></Field>
            <Field label="Expiry time (PKT)"><input className={inputStyle} name={`time-${row.key}`} type="time"/></Field>
            <Field label="New lot label (optional)"><input className={inputStyle} name={`lot-${row.key}`} maxLength={80}/></Field>
          </div>
          {rows.length>1&&<Button type="button" variant="ghost" onClick={()=>setRows(current=>current.filter(r=>r.key!==row.key))}><Trash2/>Remove row</Button>}
        </div>;
      })}
      {(expiryError||error)&&<p role="alert" className="text-sm text-destructive">{expiryError||error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!available.length||rows.length>=100}
        onClick={()=>{const key=next.current++;setRows(current=>[...current,{key,layer:""}]);}}><Plus/>Add stock line</Button>
        <Button disabled={pending||!warehouse||rows.some(row=>!row.layer)}>{pending?"Assigning…":"Assign expiry"}</Button></div>
    </fieldset>
  </form>;
}
