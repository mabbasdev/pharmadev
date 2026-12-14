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
import type { Batch,Layer,Warehouse } from "@/lib/inventory/ledger-types";
import { CatalogSelect } from "../../medicines/catalog-fields";
import { Field,inputStyle,panelStyle } from "../../_ledger/ui";
import { usePosting } from "../../_ledger/forms";

const newLot = "new";

export function AssignExpiryForm({warehouses,layers,lots,initial,currency}:{currency:string;warehouses:Warehouse[];layers:Layer[];lots:Batch[];initial?:Layer}){
  const [warehouse,setWarehouse]=useState(initial?.warehouse_id??warehouses[0]?.id??"");
  const [rows,setRows]=useState([{key:0,layer:initial?.id??"",destination:newLot}]);
  const [search,setSearch]=useState("");
  const [expiryError,setExpiryError]=useState("");
  const next=useRef(1);
  const {submit,error,pending}=usePosting();
  const available=layers.filter(layer=>layer.warehouse_id===warehouse);
  const matches=available.filter(layer=>[layer.medicine,layer.sku,layer.lot,layer.receipt_reference,layer.origin_reference,layer.origin_supplier].some(value=>value?.toLowerCase().includes(search.trim().toLowerCase())));
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();const data=new FormData(event.currentTarget);
    if(rows.some(({key,destination})=>destination===newLot&&!data.get(`expiry-${key}`))){
      setExpiryError("Choose an expiry date for each new lot.");
      return;
    }
    setExpiryError("");
    const first=rows[0];
    const target=first.destination===newLot?data.get(`lot-${first.key}`):lots.find(lot=>lot.id===first.destination)?.lot_number;
    submit(async request=>{
      const result=await saveStockExpiry(request,{warehouse,lines:rows.map(({key,layer,destination})=>({
        layerId:layer,quantity:data.get(`quantity-${key}`),
        ...(destination===newLot
          ? {createLot:true,lot:data.get(`lot-${key}`),expiryDate:data.get(`expiry-${key}`),expiryTime:data.get(`time-${key}`)||null}
          : {targetLotId:destination}),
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
          onChange={value=>{setWarehouse(value);setRows([{key:next.current++,layer:"",destination:newLot}]);}}/></Field>
        <SearchInput placeholder="Filter by medicine, SKU, lot, supplier or receipt" value={search} onChange={event=>setSearch(event.target.value)}/>
      </div>
      <p className="text-sm text-muted-foreground">Only the units you enter move into the selected lot. Stock quantity and original unit cost stay the same.</p>
      {rows.map(row=>{
        const layer=available.find(entry=>entry.id===row.layer);
        const eligible=lots.filter(lot=>layer && lot.medicine_id===layer.medicine_id && lot.id!==layer.batch_id &&
          lot.held===layer.held && lot.selling_price===layer.selling_price && lot.warranty_price===layer.warranty_price);
        const selected=eligible.find(lot=>lot.id===row.destination);
        return <div className="space-y-3 rounded-lg border bg-background/40 p-3" key={row.key}>
          <Field label="Medicine and source lot"><CatalogSelect label="Medicine and source lot" value={row.layer} placeholder="Choose stock"
            items={(layer&&!matches.includes(layer)?[layer,...matches]:matches).map(entry=>({value:entry.id,label:`${entry.medicine} · ${entry.lot||"No expiry lot"} · ${entry.quantity} on hand · ${entry.origin_reference || entry.origin_id.slice(0,8)} · ${entry.origin_supplier ?? "Stock source"}`}))}
            onChange={value=>setRows(current=>current.map(r=>r.key===row.key?{...r,layer:value,destination:newLot}:r))}/></Field>
          {layer&&<p className="text-sm text-muted-foreground">Original document {layer.origin_reference||layer.origin_id.slice(0,8)} · {layer.origin_supplier??"Stock source"} · {layer.unit_cost===null?"Unknown unit cost":`${formatCurrency(layer.unit_cost,currency)} per unit`}</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Units"><input className={inputStyle} name={`quantity-${row.key}`} type="number" min={1} max={layer?.quantity} required/></Field>
            <Field label="Destination lot"><CatalogSelect label="Destination lot" value={row.destination}
              items={[{value:newLot,label:"Create a new lot"},...eligible.map(lot=>({value:lot.id,label:`${lot.lot_number} · ${lot.expires_on}`}))]}
              onChange={value=>setRows(current=>current.map(r=>r.key===row.key?{...r,destination:value}:r))}/></Field>
            {row.destination===newLot && <>
              <Field label="New lot label (optional)"><input className={inputStyle} name={`lot-${row.key}`} maxLength={80} placeholder="Auto-generated if blank"/></Field>
              <Field label="Expiry date"><ReportDatePicker name={`expiry-${row.key}`} label="Expiry date" initial="" minDate={localDay()}/></Field>
              <Field label="Expiry time (PKT)"><input className={inputStyle} name={`time-${row.key}`} type="time"/></Field>
            </>}
          </div>
          {selected && <p className="text-sm text-muted-foreground">Uses the lot’s existing expiry · {selected.expires_on}{selected.expires_time ? ` at ${selected.expires_time.slice(0,5)} PKT` : ""}</p>}
          {rows.length>1&&<Button type="button" variant="ghost" onClick={()=>setRows(current=>current.filter(r=>r.key!==row.key))}><Trash2/>Remove row</Button>}
        </div>;
      })}
      {(expiryError||error)&&<p role="alert" className="text-sm text-destructive">{expiryError||error}</p>}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={!available.length||rows.length>=100}
        onClick={()=>{const key=next.current++;setRows(current=>[...current,{key,layer:"",destination:newLot}]);}}><Plus/>Add stock line</Button>
        <Button disabled={pending||!warehouse||rows.some(row=>!row.layer)}>{pending?"Assigning…":"Assign expiry"}</Button></div>
    </fieldset>
  </form>;
}
