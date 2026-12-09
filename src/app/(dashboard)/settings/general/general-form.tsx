"use client";

import { useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { InvoiceSettings } from "@/lib/inventory/invoices";
import { Field,Header,panelStyle,inputStyle } from "../../inventory/_ledger/ui";
import { saveGeneral } from "./actions";

const identityFields=[
  ["merchant","Organization name","text",160],["email","Email","email",160],["phone","Phone","tel",80],
  ["address","Address","text",350],["website","Website","url",200],["owner","Owner or contact name","text",160],
  ["businessLicense","Business or pharmacy license","text",100],["licenseExpiry","License expiry","date",10],
  ["registration","Registration number","text",100],["taxNumber","Tax registration number","text",100],
] as const;

export default function GeneralForm({initial,currency,uploadsEnabled}:{initial:InvoiceSettings;currency:string;uploadsEnabled:boolean}){
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  return <main className="max-w-4xl space-y-5">
    <Header title="General" description="Manage organization, pharmacy profile, and invoice branding."/>
    <form className={panelStyle} onSubmit={async event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      setPending(true);setMessage("");
      try{setMessage(await saveGeneral(data)??"General settings saved.");}
      catch{setMessage("Could not save general settings.");}
      finally{setPending(false);}
    }}>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {identityFields.map(([key,label,type,max])=><Field key={key} label={label}>
          <Input name={key} type={type} maxLength={max} defaultValue={initial[key]} required={key==="merchant"}/>
        </Field>)}
        <Field label="Organization description"><textarea name="businessDescription" className={inputStyle} rows={3} maxLength={700} defaultValue={initial.businessDescription}/></Field>
        <Field label="Currency" hint="Managed in Super Admin."><Input value={currency} disabled/></Field>
        <div className="space-y-2 sm:col-span-2">
          {initial.logo&&<Image src={initial.logo} width={200} height={80} unoptimized alt="Current organization logo" className="h-16 w-auto object-contain"/>}
          <Field label="Invoice logo" hint="PNG or JPEG, up to 512 KB. A wide, transparent PNG works well. Keep lettering legible in grayscale.">
            <Input name="logo" type="file" accept="image/png,image/jpeg" disabled={!uploadsEnabled}/>
          </Field>
          {!uploadsEnabled&&<p className="text-sm text-muted-foreground">Configure ImageKit to upload a logo.</p>}
          {initial.logo&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removeLogo"/> Remove current logo</label>}
        </div>
      </fieldset>
      <Button type="submit" disabled={pending}>{pending?"Saving…":"Save settings"}</Button>
      {message&&<p role="status" className="text-sm">{message}</p>}
    </form>
  </main>;
}
