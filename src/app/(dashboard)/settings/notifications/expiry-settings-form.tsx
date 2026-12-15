"use client";
import { useState,useTransition } from "react";
import { Bell,Clock3,Mail,Package,Timer } from "lucide-react";
import { FormSection } from "@/components/ui/form-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CatalogSelect } from "../../inventory/medicines/catalog-fields";
import { saveExpiryPreferences } from "./actions";

export function ExpirySettingsForm({settings,allowed,stockAllowed,appAllowed,configured}:{
  settings:{enabled:boolean;recipient:string;lead_minutes:number;repeat_minutes:number;stock_email:boolean;stock_in_app:boolean};
  allowed:boolean;stockAllowed:boolean;appAllowed:boolean;configured:boolean;
}) {
  const [email,setEmail]=useState(settings.enabled&&allowed);
  const [stockEmail,setStockEmail]=useState(settings.stock_email&&stockAllowed);
  const [stockInApp,setStockInApp]=useState(settings.stock_in_app);
  const initialUnit=settings.lead_minutes%1440===0?1440:settings.lead_minutes%60===0?60:1;
  const [unit,setUnit]=useState(String(initialUnit));
  const [pending,start]=useTransition();
  const [feedback,setFeedback]=useState<{text:string;error:boolean}|null>(null);
  return <form className="space-y-5" onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    setFeedback(null);
    start(async()=>{
      try{const error=await saveExpiryPreferences({enabled:email,stockEmail,stockInApp,recipient:String(data.get("recipient")),
        lead:Number(data.get("lead"))*Number(unit),repeat:Number(data.get("repeatHours"))*60+Number(data.get("repeatMinutes"))});
        setFeedback({text:error??"Alert settings saved.",error:!!error});}
      catch{setFeedback({text:"Could not save alert settings.",error:true});}
    });
  }}>
    <div className="grid items-start gap-5 lg:grid-cols-2">
    <FormSection title="Alert channels" icon={Bell}>
    {[
      {icon:Timer,detail:"Lots approaching expiry or already expired.",id:"expiry-email",label:"Expiring and expired lot emails",state:email,allowed,change:setEmail},
      {icon:Mail,detail:"Inventory below threshold or out of stock.",id:"stock-email",label:"Low and out-of-stock emails",state:stockEmail,allowed:stockAllowed,change:setStockEmail},
      {icon:Package,detail:"Stock alerts inside PharmaDev.",id:"stock-app",label:"Low and out-of-stock in-app notifications",state:stockInApp,allowed:appAllowed,change:setStockInApp},
    ].map(({icon:Icon,...row})=><div key={row.id} className="flex items-start justify-between gap-3 rounded-xl border bg-background p-3">
      <div className="flex gap-3"><Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary"/>
        <div><label htmlFor={row.id} className="text-sm font-semibold">{row.label}</label>
          <p className="text-xs text-muted-foreground">{row.allowed?row.detail:"Disabled by your workspace administrator."}</p></div></div>
      <Switch id={row.id} checked={row.state} disabled={pending||!row.allowed} onCheckedChange={row.change}/>
    </div>)}
    <label className="grid gap-2 text-sm font-medium">Alert recipient<Input name="recipient" type="email" placeholder="inventory@example.com" readOnly={pending} defaultValue={settings.recipient} required={email||stockEmail}/></label>
    <p role="status" className={`rounded-lg border px-3 py-2 text-sm ${configured?"border-success/30 bg-success/10":"border-warning/30 bg-warning/10"}`}>
      {configured?"Email delivery is configured.":"Email delivery requires SMTP configuration."}
    </p>
    </FormSection>
    <FormSection title="Timing" icon={Clock3}>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-2"><label className="text-sm" htmlFor="lead">Notify before expiry</label>
        <div className="grid grid-cols-2 gap-2"><Input id="lead" name="lead" type="number" defaultValue={settings.lead_minutes/initialUnit} min={1} max={Math.floor(259200/Number(unit))} required/>
          <CatalogSelect label="Expiry lead time unit" value={unit} onChange={setUnit} items={[{value:"1",label:"Minutes"},{value:"60",label:"Hours"},{value:"1440",label:"Days"}]}/></div></div>
      <fieldset className="space-y-2">
        <legend className="text-sm">Repeat alerts every</legend>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs">Hours<Input name="repeatHours" type="number" min={0} max={168} step={1} defaultValue={Math.floor(settings.repeat_minutes/60)||""}/></label>
          <label className="grid gap-1 text-xs">Minutes<Input name="repeatMinutes" type="number" min={0} max={59} step={1} defaultValue={settings.repeat_minutes%60||""}/></label>
        </div>
        <p className="text-xs text-muted-foreground">Enter at least 1 minute and up to 168 hours. The dashboard checks for due alerts while it is visible.</p>
      </fieldset>
    </div>
    </FormSection>
    </div>
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
      <Button type="submit" disabled={pending}>{pending?"Saving…":"Save settings"}</Button>
      {feedback&&<p role={feedback.error?"alert":"status"} className={`text-sm ${feedback.error?"text-destructive":"text-success"}`}>{feedback.text}</p>}
    </div>
  </form>;
}
