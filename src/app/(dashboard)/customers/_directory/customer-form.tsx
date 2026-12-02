"use client";
import { useRef,useState,useTransition,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { Field,inputStyle } from "../../inventory/_ledger/ui";
import { savePOSCustomer } from "../../inventory/_ledger/shop-actions";
import type { CustomerGroup,POSCustomer } from "@/lib/inventory/shop-types";

export function CustomerForm({groups,customer,onSaved}:{groups:CustomerGroup[];customer?:POSCustomer;onSaved:(customer:POSCustomer)=>void}){
  const [kind,setKind]=useState<POSCustomer["kind"]>(customer?.kind??"individual");
  const [group,setGroup]=useState(customer?.group_id??"none");
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const key=useRef(customer?.id??null);
  function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");
    const data=new FormData(e.currentTarget),name=String(data.get("name")).trim(),phone=String(data.get("phone"));
    key.current??=crypto.randomUUID();
    const selected=groups.find(g=>g.id===group),groupId=selected?.id??null;
    start(async()=>{
      try{
        const result=await savePOSCustomer({id:key.current,label:name,kind,phone,groupId,create:!customer});
        if(result.error){setError(result.error);return;}
        onSaved({id:result.id!,name,phone,kind,group_id:groupId,group_name:selected?.name??null,discount:selected?.discount??"0"});
      }catch{setError("Could not confirm the customer save.");}
    });
  }
  return <form onSubmit={save}><fieldset disabled={pending} className="space-y-4">
    <Field label={kind==="pharmacy"?"Pharmacy name":"Customer name"}><input name="name" className={inputStyle} defaultValue={customer?.name} required maxLength={160}/></Field>
    <Field label="Phone (optional)"><input name="phone" type="tel" className={inputStyle} defaultValue={customer?.phone} maxLength={80}/></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2"><span className="text-sm font-medium">Customer type</span><CatalogSelect label="Customer type" value={kind} onChange={v=>setKind(v as POSCustomer["kind"])} items={[{value:"individual",label:"Individual"},{value:"pharmacy",label:"Pharmacy"}]}/></div>
      <div className="grid gap-2"><span className="text-sm font-medium">Customer group</span><CatalogSelect label="Customer group" value={group} onChange={setGroup} items={[{value:"none",label:"No group"},...groups.map(g=>({value:g.id,label:`${g.name} · ${Number(g.discount)}%`}))]}/></div>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={pending}>{pending?"Saving…":"Save customer"}</Button>
  </fieldset></form>;
}
