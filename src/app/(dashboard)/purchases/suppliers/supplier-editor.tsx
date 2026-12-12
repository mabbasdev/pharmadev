"use client";
import { useRouter } from "next/navigation";
import { useState,useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import type { SupplierProfile } from "@/lib/inventory/suppliers";
import { Field,inputStyle,panelStyle } from "../../inventory/_ledger/ui";
import { saveSupplier,changeSupplierLink } from "./actions";

export function SupplierEditor({supplier}:{supplier?:SupplierProfile}){
  const router=useRouter(),[pending,start]=useTransition(),[error,setError]=useState("");
  const fields=[
    {key:"name",title:"Supplier name",max:160,required:true,type:"text"},
    {key:"contact_name",title:"Contact person",max:160,type:"text"},
    {key:"phone",title:"Phone",max:40,type:"tel"},
    {key:"email",title:"Email",max:160,type:"email"},
    {key:"tax_number",title:"Tax registration number",max:120,type:"text"},
    {key:"drug_license",title:"Drug license number",max:120,type:"text"},
  ] as const;
  return <form className={panelStyle} onSubmit={event=>{
    event.preventDefault();setError("");const values=new FormData(event.currentTarget);
    start(async()=>{try{
      const result=await saveSupplier(supplier?.id??null,values);
      if(result.error)setError(result.error);
      else{router.push(`/purchases/suppliers/${result.id}`);router.refresh();}
    }catch{setError("Could not save the supplier.");}});
  }}>
    <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
      {supplier&&<input type="hidden" name="version" value={supplier.version}/>}
      {fields.map(f=><Field key={f.key} label={f.title}><input className={inputStyle} name={f.key} type={f.type}
        maxLength={f.max} required={"required" in f} defaultValue={supplier?.[f.key]}/></Field>)}
      <div className="space-y-1.5"><p className="text-sm font-medium">License expiry</p>
        <ReportDatePicker name="license_expires_on" label="License expiry" optional initial={supplier?.license_expires_on??""}/></div>
      <Field label="Drug license PDF" hint="Optional · up to 4 MB · visible only in the workspace">
        <input name="license_pdf" type="file" accept=".pdf,application/pdf" className={`${inputStyle} py-2`}/>
      </Field>
      {supplier?.license_filename&&<label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="remove_license"/>Remove stored PDF</label>}
      <Field label="Address"><textarea name="address" rows={3} maxLength={400} defaultValue={supplier?.address}
        className={`${inputStyle} h-auto py-2`}/></Field>
      <Field label="Internal notes"><textarea name="notes" rows={3} maxLength={1000} defaultValue={supplier?.notes}
        className={`${inputStyle} h-auto py-2`}/></Field>
    </fieldset>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button disabled={pending}>{pending?"Saving…":"Save supplier"}</Button>
  </form>;
}

export function SupplierSharing({id,url,expiry,disabled}:{id:string;url:string|null;expiry:string;disabled:boolean}){
  const router=useRouter(),[days,setDays]=useState("30"),[pending,start]=useTransition(),[message,setMessage]=useState("");
  function change(value:number){
    setMessage("");
    start(async()=>{try{
      const result=await changeSupplierLink(id,value);
      if(result.error)setMessage(result.error);else router.refresh();
    }catch{setMessage("Could not update the link.");}});
  }
  return <section className={panelStyle}>
    <div><h2 className="font-semibold">Read-only supply history</h2>
      <p className="text-sm text-muted-foreground">Anyone with the link can view received medicines, lots and quantities. Replacing a link invalidates its previous QR code.</p></div>
    {url&&<div className="flex flex-wrap items-center gap-2">
      <input aria-label="Public supplier link" value={url} readOnly className={`${inputStyle} flex-1 basis-48`} onFocus={event=>event.currentTarget.select()}/>
      <Button type="button" variant="outline" onClick={()=>void navigator.clipboard.writeText(url).then(()=>setMessage("Copied.")).catch(()=>setMessage("Select and copy the URL directly."))}>Copy</Button>
      <span className="text-sm text-muted-foreground">Expires {expiry}</span>
    </div>}
    {!disabled&&<div className="flex flex-wrap items-end gap-2">
      <Field label="Expiry in days"><input type="number" className={`${inputStyle} w-28`} value={days} min={1} max={90} onChange={e=>setDays(e.target.value)}/></Field>
      <Button disabled={pending||!Number.isInteger(Number(days))||Number(days)<1||Number(days)>90} onClick={()=>change(Number(days))}>{url?"Replace link":"Create link"}</Button>
      {url&&<Button variant="outline" disabled={pending} onClick={()=>change(0)}>Revoke link</Button>}
    </div>}
    {disabled&&<p className="text-sm text-muted-foreground">Manage public links in the hosted workspace.</p>}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
