"use client";

import { useState,useTransition } from "react";
import Image from "next/image";
import { Building2, FileText, Printer, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormSection } from "@/components/ui/form-section";
import Link from "@/components/ui/feature-link";
import type { InvoiceSettings } from "@/lib/inventory/invoices";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { Field, Header } from "../../inventory/_ledger/ui";
import { saveInvoiceSettings } from "../../sales/sales-actions";

const identity=[["merchant","Organization name"],["address","Address"],["phone","Phone"],["email","Email"],["website","Website"]] as const;

export default function InvoiceSettingsForm({initial}:{initial:InvoiceSettings}){
  const [width,setWidth]=useState(initial.thermalWidth);
  const [pending,start]=useTransition();
  const [feedback,setFeedback]=useState("");
  return <main className="max-w-6xl space-y-6">
    <Header title="Invoice Settings" description="Choose shared branding and messages for sales and purchase documents, and a paper width for thermal sales receipts."/>
    <form className="space-y-5" onSubmit={event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(event.currentTarget));
      setFeedback("");
      start(async()=>{try{setFeedback(await saveInvoiceSettings({...values,thermalWidth:width})??"Invoice settings saved.");}
        catch{setFeedback("Could not save invoice settings.");}});
    }}>
      <fieldset disabled={pending} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.58fr)]">
        <div className="grid gap-5">
          <FormSection title="Invoice front" icon={FileText}>
            <Field label="Thank-you message"><Textarea name="footer" maxLength={240} rows={2} defaultValue={initial.footer} placeholder="Thank you for your business."/></Field>
            <Field label="Reverse-side reminder"><Textarea name="reverseNote" maxLength={240} rows={2} defaultValue={initial.reverseNote} placeholder="Please see the reverse side for payment terms."/></Field>
          </FormSection>
          <FormSection title="Invoice reverse" icon={ScrollText} description="Payment terms appear on sales and purchase documents. Warranty terms appear on licensed sales documents.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Payment terms"><Textarea name="paymentTerms" maxLength={2500} rows={5} defaultValue={initial.paymentTerms} placeholder="Enter your approved payment terms."/></Field>
              <Field label="Warranty"><Textarea name="warranty" maxLength={2500} rows={5} defaultValue={initial.warranty} placeholder="Enter your approved warranty text."/></Field>
            </div>
          </FormSection>
          <FormSection title="Paper sizes" icon={Printer}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Standard invoice"><Input value="A4" disabled/></Field>
              <Field label="Thermal receipt">
                <CatalogSelect label="Thermal receipt width" value={width} onChange={setWidth} items={[{value:"58",label:"58 mm"},{value:"80",label:"80 mm"}]}/>
              </Field>
            </div>
          </FormSection>
        </div>
        <FormSection title="Organization on invoice" icon={Building2}>
          <Link className="inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline" href="/settings/general">Edit in General Settings</Link>
          <div className="grid gap-2">
            <p className="text-sm font-medium">Invoice logo</p>
            <div className="flex min-h-20 items-center justify-center rounded-xl border border-border bg-background p-3">
              {initial.logo?<Image src={initial.logo} width={220} height={68} unoptimized alt="Invoice logo" className="max-h-16 w-auto object-contain"/>:
                <span className="text-sm text-muted-foreground">No logo added</span>}
            </div>
          </div>
          {identity.map(([key,label])=><Field key={key} label={label}><Input disabled value={initial[key]||"—"}/></Field>)}
        </FormSection>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="submit" disabled={pending}>{pending?"Saving…":"Save invoice settings"}</Button>
        {feedback&&<p role="status" className="text-sm text-muted-foreground">{feedback}</p>}
      </div>
    </form>
  </main>;
}
