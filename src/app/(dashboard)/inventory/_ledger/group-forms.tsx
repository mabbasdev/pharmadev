"use client";

import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { MedicinePicker } from "./medicine-picker";
import { localDay } from "@/lib/business-period";
import { useState, type FormEvent } from "react";
import { Boxes, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CatalogSelect } from "../medicines/catalog-fields";
import type { OrderTemplate, PurchaseDraft, TemplateItem } from "@/lib/inventory/ledger-types";
import { itemTotal } from "@/lib/inventory/group-pricing";
import { useCurrencyFormatter } from "@/components/providers/ProjectSettings";
import { saveOrderChange } from "../../purchases/actions";
import { saveInventoryEntity } from "./actions";
import { usePosting } from "./forms";
import { QuantityInput } from "./quantity-input";
import { Field, inputStyle, LedgerTable, panelStyle } from "./ui";

export type GroupMedicine = { id: string; name: string; unit: string; search?:string; price: string | null; available?: number };
type Supplier = { id: string; name: string };
const values = (form:FormData,name:string) => String(form.get(name) ?? "");
const blank = {medicineId:"",quantity:1,unitPrice:null};

function MedicinesInput({medicines,initial,requirePrice=false,priced=true,limitToStock=false}:{
  medicines:GroupMedicine[];initial?:TemplateItem[];requirePrice?:boolean;priced?:boolean;limitToStock?:boolean;
}){
  const [rows,setRows]=useState(()=> (initial?.length ? initial : [blank]).map((i,key)=>({...i,key})));
  const [sequence,setSequence]=useState(rows.length);
  const preview=itemTotal(rows);
  function update(key:number,data:Partial<TemplateItem>){setRows(current=>current.map(r=>r.key===key?{...r,...data}:r));}
  const currency=useCurrencyFormatter();
  return <div className="space-y-3">
    {rows.map(row=>{
      const medicine=medicines.find(m=>m.id===row.medicineId);
      const maximum = limitToStock && medicine ? Math.min(1000000, medicine.available ?? 0) : 1000000;
      return <div key={row.key} className="rounded-xl border border-border bg-background/50 p-3 transition-colors hover:border-primary/30 sm:p-4">
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1.4fr)_minmax(9rem,1fr)_minmax(8rem,1fr)_auto]">
          <div className="grid gap-2"><span className="text-sm font-medium">Medicine</span>
            <MedicinePicker medicines={medicines} value={row.medicineId} onChange={medicineId=>{
                const price=medicines.find(m=>m.id===medicineId)?.price??null;
                update(row.key,{medicineId,unitPrice:price});
              }}/>
          </div>
          <div className="min-w-0 space-y-1">
            <QuantityInput name="quantity" initial={row.quantity} max={maximum}
              onCountChange={quantity=>update(row.key,{quantity})} label={`Quantity${medicine ? ` (${medicine.unit})` : " (individual units)"}`}/>
            {limitToStock && medicine && <p className="text-xs text-muted-foreground">{maximum.toLocaleString()} units available to list</p>}
          </div>
          {priced && <Field label="Purchase price per unit"><input key={row.medicineId} name="unitPrice" className={inputStyle} type="number" min={0} step="0.0001" max="9999999999.9999"
            required={requirePrice} value={row.unitPrice ?? ""} onChange={e=>update(row.key,{unitPrice:e.target.value||null})}/></Field>}
          {rows.length>1 && <Button size="sm" type="button" variant="ghost" className="justify-self-start text-destructive sm:mt-6"
            onClick={()=>{setRows(rows.filter(r=>r.key!==row.key));}}><Trash2 /> Remove</Button>}
        </div>
      </div>;
    })}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button type="button" variant="outline" disabled={rows.length>=100} onClick={()=>{setRows([...rows,{...blank,key:sequence}]);setSequence(sequence+1);}}><Plus/> Add medicine</Button>
      {priced && preview!==null && <p className="text-sm font-semibold">Grand total {currency(preview)}</p>}
    </div>
  </div>;
}

function formItems(data:FormData):TemplateItem[]{
  const quantities=data.getAll("quantity"), prices=data.getAll("unitPrice");
  return data.getAll("medicineId").map((medicine,index)=>({
    medicineId:String(medicine),quantity:Number(quantities[index]),unitPrice:String(prices[index]??"")||null,
  }));
}

function ListPreview({list,medicines,priced=true}:{list:OrderTemplate;medicines:GroupMedicine[];priced?:boolean}){
  const currency=useCurrencyFormatter();
  const items=list.items.map(i=>({...i,unitPrice:i.unitPrice ?? medicines.find(m=>m.id===i.medicineId)?.price ?? null}));
  const total=itemTotal(items);
  return <div className="space-y-3">
    <LedgerTable title="Selected medicines" columns={priced?["Medicine","Quantity","Unit price","Line total"]:["Medicine","Quantity"]}
      rows={items.map(i=>{
        const m=medicines.find(m=>m.id===i.medicineId);
        return [m?.name??"Unavailable medicine",`${i.quantity} ${m?.unit??""}`,
          ...(priced?[i.unitPrice===null?"—":currency(i.unitPrice),i.unitPrice===null?"—":currency(itemTotal([i])!)]:[])];
      })}/>
    {priced && <p className="text-right text-sm font-semibold">Grand total {total===null?"—":currency(total)}</p>}
  </div>;
}

export function GroupEditor({kind,list,medicines,nextNumber}:{kind:"group"|"template";list?:OrderTemplate;medicines:GroupMedicine[];nextNumber?:string}){
  const {submit,error,pending}=usePosting();
  const [month, setMonth] = useState("");
  const [customCode, setCustomCode] = useState<string | null>(null);
  const generatedCode = /^[0-9]{4}-(?:0[1-9]|1[0-2])$/.test(month) && nextNumber ? `LOT-${nextNumber}-${month.slice(5)}:${month.slice(0, 4)}` : "";
  const batchCode = list?.group_code ?? customCode ?? generatedCode;
  function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    submit(async id=>{
      const result=await saveInventoryEntity(kind,list?.id??id,{
        name:values(form,"name"),code:kind==="group" ? values(form,"code") : null,version:list?.version??null,items:formItems(form),
      });
      return {error:result.error,next:kind==="group"?"/inventory/batches?view=lists":"/inventory/templates"};
    });
  }
  return <form className={panelStyle} onSubmit={save}>
    <fieldset disabled={pending} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={kind==="group"?"Batch name":"Template name"}><input className={inputStyle} name="name" required maxLength={120} defaultValue={list?.name}/></Field>
        {kind==="group" && !list && <Field label="Expiry month for batch number">
          <input className={inputStyle} type="month" min="2000-01" max="2099-12" value={month}
            onChange={event => setMonth(event.target.value)} />
        </Field>}
        {kind==="group" && <Field label="Batch number" hint={list ? undefined : "Choose an expiry month to generate the number, or enter your own."}>
          <input className={inputStyle} name="code" required maxLength={32} placeholder="LOT-1-08:2027" readOnly={!!list}
            value={batchCode} onChange={event => setCustomCode(event.target.value)} />
        </Field>}
      </div>
      {kind === "group" && <p className="text-sm text-muted-foreground">Quantities are limited to saleable stock across active warehouses. Saving a list leaves stock available for other transactions.</p>}
      <MedicinesInput medicines={medicines} initial={list?.items} requirePrice={kind==="group"} limitToStock={kind==="group"}/>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}><Boxes /> {pending?"Saving…":kind==="group"?"Save batch":"Save template"}</Button>
    </fieldset>
  </form>;
}

export function OrderEntry({medicines,suppliers,lists,selected,order,suggestion}:{
  medicines:GroupMedicine[];suppliers:Supplier[];lists:OrderTemplate[];selected?:string;order?:PurchaseDraft;suggestion?:string;
}){
  const {submit,error,pending}=usePosting();
  const [listId,setListId]=useState(selected && lists.some(l=>l.id===selected)?selected:"manual");
  const list=lists.find(l=>l.id===listId);
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const entered=values(form,"reference").trim();
    const orderedOn=values(form,"orderedOn");
    submit(async id=>{
      const result=order?await saveOrderChange({id:order.id,version:order.version,edit:{operation:"edit",reference:entered,orderedOn,supplierId:values(form,"supplierId"),items:formItems(form)}}):await saveInventoryEntity("order",id,{templateId:list?.id??null,sourceVersion:list?.version??null,
        sourceKind:list ? list.group_code ? "group":"template" : null,reference:entered===suggestion?"":entered,orderedOn,supplierId:values(form,"supplierId"),items:list?[]:formItems(form)});
      return {error:result.error,next:`/purchases/orders/${order?.id??id}`};
    });
  }}><fieldset disabled={pending} className="space-y-4">
    <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Purchase order code" hint="Automatically assigned. You can enter your own unique code."><input className={inputStyle} name="reference" maxLength={100} defaultValue={order?.reference??suggestion} readOnly={!!order?.receipt_count} required={!!order}/></Field>
      {order?.receipt_count?<label className="grid gap-2 text-sm font-medium">Order date (PKT)<input className={inputStyle} name="orderedOn" readOnly value={order.ordered_on}/></label>:
      <Field label="Order date (PKT)"><ReportDatePicker name="orderedOn" label="Order date" initial={order?.ordered_on??localDay()}/></Field>}
      {order?.receipt_count?<label className="grid gap-2 text-sm font-medium">Supplier<input type="hidden" name="supplierId" value={order.supplier_id}/><input className={inputStyle} readOnly value={order.supplier}/></label>:
      <Field label="Supplier"><CatalogSelect label="Supplier" name="supplierId" defaultValue={order?.supplier_id} placeholder="Choose supplier" items={suppliers.map(s=>({value:s.id,label:s.name}))}/></Field>}
      {!order&&<Field label="Add medicines from">
        <CatalogSelect label="Add medicines from" value={listId} onChange={setListId} items={[{value:"manual",label:"Select medicines individually"},
          ...lists.map(l=>({value:l.id,label:l.group_code?`${l.group_code} · ${l.name}`:`Template · ${l.name}`}))]}/></Field>}
    </div>
    {list ? <ListPreview list={list} medicines={medicines}/> : <MedicinesInput medicines={medicines} initial={order?.items} requirePrice/>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={pending}>{pending?"Saving…":order?"Save changes":"Create purchase order"}</Button>
  </fieldset></form>;
}
