"use client";
import { useRef,useState,useTransition,type FormEvent } from "react";
import { useProjectSettings } from "@/components/providers/ProjectSettings";
import { featureState } from "@/lib/features/definitions";
import { mapsDirections } from "@/lib/inventory/delivery";
import Link from "next/link";
import { BadgeCheck, MapPin, UserRound } from "lucide-react";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import { Button } from "@/components/ui/button";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { Field,inputStyle } from "../../inventory/_ledger/ui";
import { savePOSCustomer } from "../../inventory/_ledger/shop-actions";
import type { CustomerGroup,POSCustomer } from "@/lib/inventory/shop-types";

export function CustomerForm({groups,customer,onSaved,standalone=false}:{groups:CustomerGroup[];customer?:POSCustomer;standalone?:boolean;onSaved:(customer:POSCustomer)=>void}){
  const {policies}=useProjectSettings();
  const locationEnabled=featureState("customer_delivery_locations",policies)==="available";
  const [location,setLocation]=useState({address:customer?.delivery_address??"",lat:customer?.delivery_lat??"",lng:customer?.delivery_lng??""});
  const previewMap=mapsDirections({address:location.address,lat:location.lat||null,lng:location.lng||null});
  const [kind,setKind]=useState<POSCustomer["kind"]>(customer?.kind??"individual");
  const [group,setGroup]=useState(customer?.group_id??"none");
  const [error,setError]=useState("");
  const [pending,start]=useTransition();
  const key=useRef(customer?.id??null);
  function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setError("");
    const data=new FormData(e.currentTarget),name=String(data.get("name")).trim(),phone=String(data.get("phone"));
    const contactName=String(data.get("contactName")??"").trim(),contactEmail=String(data.get("contactEmail")??"").trim();
    const licenseExpiry=String(data.get("licenseExpiry")??""),license=String(data.get("license")??"").trim();
    if (kind==="pharmacy" && licenseExpiry && !license) { setError("Enter the license number before adding an expiry date."); return; }
    key.current??=crypto.randomUUID();
    const selected=groups.find(g=>g.id===group),groupId=selected?.id??null;
    start(async()=>{
      try{
        const result=await savePOSCustomer({id:key.current,label:name,kind,phone,groupId,create:!customer,license,licenseExpiry,contactName,contactEmail,...(locationEnabled?{location:{address:location.address,lat:location.lat===""?null:Number(location.lat),lng:location.lng===""?null:Number(location.lng)}}:{})});
        if(result.error){setError(result.error);return;}
        onSaved({id:result.id!,customer_code:result.customerCode,license_number:kind==="pharmacy"?license:"",license_expires_on:kind==="pharmacy"?licenseExpiry||null:null,contact_name:contactName,contact_email:contactEmail,name,phone,kind,group_id:groupId,group_name:selected?.name??null,discount:selected?.discount??"0"});
      }catch{setError("Could not confirm the customer save.");}
    });
  }
  const card = standalone ? "space-y-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6" : "space-y-4";
  return <form onSubmit={save}><fieldset disabled={pending} className="space-y-4">
    <section className={card}>
      {standalone && <h2 className="flex items-center gap-2 font-semibold"><UserRound className="size-5 text-primary"/>Account details</h2>}
    <Field label={kind==="pharmacy"?"Pharmacy name":"Customer name"}><input name="name" className={inputStyle} defaultValue={customer?.name} required maxLength={160}/></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Phone"><input name="phone" type="tel" className={inputStyle} placeholder="+92 300 1234567" defaultValue={customer?.phone} maxLength={80}/></Field>
      <Field label="Contact email"><input name="contactEmail" type="email" className={inputStyle} placeholder="billing@example.com" defaultValue={customer?.contact_email} maxLength={160}/></Field>
    </div>
    <Field label="Contact person"><input name="contactName" className={inputStyle} placeholder="Full name" defaultValue={customer?.contact_name} maxLength={160}/></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2"><span className="text-sm font-medium">Customer type</span><CatalogSelect label="Customer type" value={kind} onChange={v=>setKind(v as POSCustomer["kind"])} items={[{value:"individual",label:"Individual"},{value:"pharmacy",label:"Pharmacy"}]}/></div>
      <div className="grid gap-2"><span className="text-sm font-medium">Customer group</span><CatalogSelect label="Customer group" value={group} onChange={setGroup} items={[{value:"none",label:"No group"},...groups.map(g=>({value:g.id,label:`${g.name} · ${Number(g.discount)}%`}))]}/></div>
    </div>
    {customer?.customer_code&&<p className="text-sm text-muted-foreground">Customer ID {customer.customer_code}</p>}
    </section>
    {kind==="pharmacy"&&<section className={card}>
      <h2 className="flex items-center gap-2 font-semibold"><BadgeCheck className="size-5 text-primary"/>Pharmacy license</h2>
      <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Pharmacy license number"><input name="license" className={inputStyle} placeholder="License number" defaultValue={customer?.license_number} maxLength={100}/></Field>
      <Field label="License expiry"><ReportDatePicker name="licenseExpiry" label="License expiry" initial={customer?.license_expires_on??""} optional/></Field>
      </div>
    </section>}
    {locationEnabled&&<section className={standalone ? card : "space-y-3 rounded-xl border p-3"}>
      <div className="flex flex-wrap justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><MapPin className="size-5 text-primary"/>Delivery location</h2>
        {previewMap&&<a href={previewMap} target="_blank" rel="noreferrer" className="text-xs font-medium text-primary underline">Preview in Maps</a>}</div>
      <Field label="Delivery address"><input className={inputStyle} value={location.address} maxLength={350} onChange={e=>setLocation({...location,address:e.target.value})}/></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Latitude"><input type="number" className={inputStyle} placeholder="33.684400" value={location.lat} min={-90} max={90} step="0.000001" required={!!location.lng} onChange={e=>setLocation({...location,lat:e.target.value})}/></Field>
        <Field label="Longitude"><input type="number" className={inputStyle} placeholder="73.047900" value={location.lng} min={-180} max={180} step="0.000001" required={!!location.lat} onChange={e=>setLocation({...location,lng:e.target.value})}/></Field>
      </div>
      <p className="text-xs text-muted-foreground">Paste coordinates from a Google Maps pin for a precise drop-off.</p>
    </section>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className={standalone ? "flex flex-wrap justify-end gap-2 border-t pt-4" : ""}>
      {standalone && <Button variant="outline" asChild><Link href={customer ? `/customers/all/${customer.id}` : "/customers/all"}>Cancel</Link></Button>}
      <Button type="submit" disabled={pending}>{pending?"Saving…":"Save customer"}</Button>
    </div>
  </fieldset></form>;
}
