"use client";
import { Building2, FileCheck2, FileUp, Save } from "lucide-react";
import Link from "@/components/ui/feature-link";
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
    {key:"name",title:"Company name",max:160,required:true,type:"text",placeholder:"e.g. Horizon Pharma Distributors"},
    {key:"contact_name",title:"Contact person",max:160,type:"text",placeholder:"e.g. Sana Ahmed"},
    {key:"phone",title:"Phone",max:40,type:"tel",placeholder:"e.g. +92 300 1234567"},
    {key:"email",title:"Email",max:160,type:"email",placeholder:"e.g. orders@example.com"},
    {key:"tax_number",title:"Tax registration number",max:120,type:"text",placeholder:"Enter the NTN or tax ID"},
    {key:"drug_license",title:"Drug license number",max:120,type:"text",placeholder:"Enter the number printed on the license"},
  ] as const;
  const [licenseFile,setLicenseFile]=useState("");
  const renderFields=(items:typeof fields[number][])=>items.map(f=><Field key={f.key} label={f.title}>
    <input className={inputStyle} name={f.key} type={f.type} placeholder={f.placeholder}
      maxLength={f.max} required={"required" in f} defaultValue={supplier?.[f.key]}/>
  </Field>);
  return <form className="space-y-5" onSubmit={event=>{
    event.preventDefault();setError("");const values=new FormData(event.currentTarget);
    start(async()=>{try{
      const result=await saveSupplier(supplier?.id??null,values);
      if(result.error)setError(result.error);
      else{router.push(`/purchases/suppliers/${result.id}`);router.refresh();}
    }catch{setError("Could not save the supplier.");}});
  }}>
    <fieldset disabled={pending} className="space-y-5">
      {supplier&&<input type="hidden" name="version" value={supplier.version}/>}
      <section className={panelStyle}>
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Building2 size={20}/></span>
          <h2 className="font-semibold">Company and contact details</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {renderFields([...fields.slice(0,4)])}
          <Field label="Business address"><textarea name="address" rows={3} maxLength={400} defaultValue={supplier?.address}
            placeholder="Street, area, city and postal code" className={`${inputStyle} h-auto py-2`}/></Field>
          <Field label="Internal notes"><textarea name="notes" rows={3} maxLength={1000} defaultValue={supplier?.notes}
            placeholder="e.g. Order cutoff, delivery days or account contact" className={`${inputStyle} h-auto py-2`}/></Field>
        </div>
      </section>
      <section className={panelStyle}>
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><FileCheck2 size={20}/></span>
          <h2 className="font-semibold">Registration and drug license</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {renderFields([...fields.slice(4)])}
          <div className="space-y-1.5"><p className="text-sm font-medium">License expiry</p>
            <ReportDatePicker name="license_expires_on" label="License expiry" optional initial={supplier?.license_expires_on??""}/></div>
        </div>
        <div className="space-y-3 rounded-xl border border-dashed border-border bg-background p-4">
          <div className="flex items-center gap-2 text-sm font-medium"><FileUp size={16} className="text-primary"/> License document</div>
          <Field label={supplier?.license_filename?"Replace license PDF":"Upload license PDF"} hint="Optional · PDF up to 4 MB · workspace access only">
            <input name="license_pdf" type="file" accept=".pdf,application/pdf" className={`${inputStyle} h-auto py-2`}
              onChange={event=>setLicenseFile(event.target.files?.[0]?.name??"")}/>
          </Field>
          {licenseFile&&<p role="status" className="break-words text-sm">Selected file: {licenseFile}</p>}
          {supplier?.license_filename&&<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a href={`/purchases/suppliers/${supplier.id}/license`} className="break-all text-sm text-primary underline underline-offset-4">{supplier.license_filename}</a>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remove_license" className="accent-primary"/>Remove stored PDF</label>
          </div>}
        </div>
      </section>
    </fieldset>
    {error&&<p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap justify-end gap-3">
      <Button asChild variant="outline"><Link href={supplier?`/purchases/suppliers/${supplier.id}`:"/purchases/suppliers"}>Cancel</Link></Button>
      <Button disabled={pending}><Save/>{pending?"Saving…":"Save company"}</Button>
    </div>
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
