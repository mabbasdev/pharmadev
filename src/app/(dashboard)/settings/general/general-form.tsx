"use client";

import { useId,useState } from "react";
import { Building2, Image as ImageIcon, ScrollText } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PhoneInput } from "@/components/ui/phone-input";
import { ImageField } from "@/components/ui/image-field";
import { FormSection } from "@/components/ui/form-section";
import { ReportDatePicker } from "@/components/ui/report-date-picker";
import type { InvoiceSettings } from "@/lib/inventory/invoices";
import { Field,Header } from "../../inventory/_ledger/ui";
import { saveGeneral } from "./actions";

const identity=[
  ["merchant","Organization name","Organization or pharmacy name","text",160],
  ["owner","Owner or contact name","Full name","text",160],
  ["email","Email","accounts@example.com","email",160],
  ["website","Website","https://example.com","url",200],
  ["address","Address","Street, area, and city","text",350],
] as const;
const registration=[
  ["businessLicense","Business or pharmacy license","License number"],
  ["registration","Registration number","Business registration number"],
  ["taxNumber","Tax registration number","Tax registration or NTN"],
] as const;

export default function GeneralForm({initial,currency,uploadsEnabled}:{initial:InvoiceSettings;currency:string;uploadsEnabled:boolean}){
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState("");
  const dateId=useId();
  const router=useRouter();
  return <main className="max-w-6xl space-y-6">
    <Header title="General" description="Manage your organization details, registration, and invoice branding."/>
    <form className="space-y-5" onSubmit={async event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      setPending(true);setMessage("");
      try{
        const error=await saveGeneral(data);
        setMessage(error??"General settings saved.");
        if(!error)router.refresh();
      }catch{setMessage("Could not save general settings.");}
      finally{setPending(false);}
    }}>
      <fieldset disabled={pending} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.58fr)]">
        <div className="space-y-5">
          <FormSection title="Organization" icon={Building2}>
            <div className="grid gap-4 sm:grid-cols-2">
              {identity.map(([key,label,placeholder,type,max])=><div key={key} className={key==="address"?"sm:col-span-2":""}><Field label={label}>
                <Input name={key} type={type} maxLength={max} placeholder={placeholder} defaultValue={initial[key]} required={key==="merchant"}/>
              </Field></div>)}
              <Field label="Phone"><PhoneInput name="phone" maxLength={30} placeholder="+92 300 1234567" defaultValue={initial.phone}/></Field>
              <Field label="Currency"><Input value={currency} disabled/></Field>
              <div className="sm:col-span-2"><Field label="Organization description"><Textarea name="businessDescription" rows={3} maxLength={700} placeholder="Describe your organization" defaultValue={initial.businessDescription}/></Field></div>
            </div>
          </FormSection>
          <FormSection title="Registration and licensing" icon={ScrollText}>
            <div className="grid gap-4 sm:grid-cols-2">
              {registration.map(([key,label,placeholder])=><Field key={key} label={label}>
                <Input name={key} placeholder={placeholder} maxLength={100} defaultValue={initial[key]}/>
              </Field>)}
              <div className="grid gap-2"><label className="text-sm font-medium" htmlFor={dateId}>License expiry</label>
                <ReportDatePicker id={dateId} name="licenseExpiry" label="License expiry" optional initial={initial.licenseExpiry}/></div>
            </div>
          </FormSection>
        </div>
        <FormSection title="Invoice branding" icon={ImageIcon}>
          <ImageField key={initial.logo} name="logo" label="Organization logo" variant="logo" stored={initial.logo}
            accept="image/png,image/jpeg" maxBytes={512*1024} disabled={pending||!uploadsEnabled} removeName="removeLogo" removeDisabled={pending}
            hint="PNG or JPEG up to 512 KB. A wide logo works well on A4 invoices."/>
          {!uploadsEnabled&&<p className="text-xs text-muted-foreground">Configure ImageKit to upload a logo.</p>}
        </FormSection>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="submit" disabled={pending}>{pending?"Saving…":"Save settings"}</Button>
        {message&&<p role="status" className="text-sm text-muted-foreground">{message}</p>}
      </div>
    </form>
  </main>;
}
