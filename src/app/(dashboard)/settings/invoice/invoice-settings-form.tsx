"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/feature-link";
import type { InvoiceSettings } from "@/lib/inventory/invoices";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { Field, Header, panelStyle,inputStyle } from "../../inventory/_ledger/ui";
import { saveInvoiceSettings } from "../../sales/sales-actions";

const identity=[["merchant","Organization name"],["address","Address"],["phone","Phone"],["email","Email"],["website","Website"],["logo","Invoice logo"]] as const;
const settings=[["footer","Thank-you message",240],["reverseNote","Reverse-side reminder",240],
  ["paymentTerms","Payment terms (reverse side)",2500],["warranty","Warranty (reverse side)",2500]] as const;

export default function InvoiceSettingsForm({ initial }: { initial: InvoiceSettings }) {
  const [width,setWidth]=useState(initial.thermalWidth);
  const [pending,start]=useTransition();
  const [feedback,setFeedback]=useState("");
  return <main className="max-w-4xl space-y-5">
    <Header title="Invoice Settings" description="Set receipt dimensions and the messages printed on future invoices."/>
    <form className={panelStyle} onSubmit={event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(event.currentTarget));
      start(async()=>{try {setFeedback(await saveInvoiceSettings({...values,thermalWidth:width}) || "Invoice settings saved.");}
        catch {setFeedback("Could not save invoice settings.");}});
    }}>
      <p className="text-sm text-muted-foreground">Organization details are managed in <Link className="font-semibold text-primary underline" href="/settings/general">General Settings</Link>.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {identity.map(([key,label])=><Field key={key} label={label} hint="From General Settings"><Input disabled value={key==="logo"?(initial.logo?"Logo configured":"—"):initial[key]||"—"}/></Field>)}
      </div>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {settings.map(([key,label,max])=><Field key={key} label={label}>
          <textarea className={inputStyle} name={key} maxLength={max} rows={max>240?6:3} defaultValue={initial[key]}/>
        </Field>)}
        <Field label="Thermal paper width"><CatalogSelect label="Thermal paper width" value={width} onChange={setWidth}
          items={[{value:"58",label:"58 mm"},{value:"80",label:"80 mm"}]}/></Field>
        <Field label="Standard invoice paper"><Input value="A4" disabled/></Field>
      </fieldset>
      <Button type="submit" disabled={pending}>{pending?"Saving…":"Save settings"}</Button>
      {feedback&&<p role="status" className="text-sm">{feedback}</p>}
    </form>
  </main>;
}
