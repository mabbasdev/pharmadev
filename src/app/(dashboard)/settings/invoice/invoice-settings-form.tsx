"use client";

import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { InvoiceSettings } from "@/lib/inventory/invoices";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { Field, Header, panelStyle } from "../../inventory/_ledger/ui";
import { saveInvoiceSettings } from "../../sales/sales-actions";

const fields = [
  {key:"merchant",label:"Business name",max:100},
  {key:"address",label:"Address",max:240},
  {key:"phone",label:"Phone",max:60},
  {key:"email",label:"Email",max:100,type:"email"},
  {key:"website",label:"Website",max:140},
  {key:"footer",label:"Footer message",max:240},
] as const;

export default function InvoiceSettingsForm({ initial }: { initial: InvoiceSettings }) {
  const [width,setWidth]=useState(initial.thermalWidth);
  const [pending,start]=useTransition();
  const [feedback,setFeedback]=useState("");
  return <main className="max-w-4xl space-y-5">
    <Header title="Invoice Settings" description="Set the business details printed on new invoices and receipts."/>
    <form className={panelStyle} onSubmit={event=>{
      event.preventDefault();
      const values=Object.fromEntries(new FormData(event.currentTarget));
      start(async()=>{try {setFeedback(await saveInvoiceSettings({...values,thermalWidth:width}) || "Invoice settings saved.");}
        catch {setFeedback("Could not save invoice settings.");}});
    }}>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {fields.map(field=><Field key={field.key} label={field.label}>
          <Input name={field.key} type={"type" in field?field.type:"text"} required={field.key==="merchant"} maxLength={field.max} defaultValue={initial[field.key]}/>
        </Field>)}
        <Field label="Thermal paper width"><CatalogSelect label="Thermal paper width" value={width} onChange={setWidth}
          items={[{value:"58",label:"58 mm"},{value:"80",label:"80 mm"}]}/></Field>
        <div className="grid gap-2 self-center text-sm"><span className="text-muted-foreground">Invoice numbering</span>
          <span className="font-mono">PH{new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Karachi",year:"2-digit",month:"2-digit"}).format(new Date()).split("/").reverse().join("")}-0001</span></div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending}><Save/>{pending?"Saving…":"Save settings"}</Button>
        {feedback&&<p role="status" className="text-sm text-muted-foreground">{feedback}</p>}</div>
    </form>
  </main>;
}
