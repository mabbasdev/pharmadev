"use client";
import { useState,useTransition } from "react";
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
  const [message,setMessage]=useState("");
  return <form className="space-y-5 rounded-xl border bg-card p-5" onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    start(async()=>{
      try{const error=await saveExpiryPreferences({enabled:email,stockEmail,stockInApp,recipient:String(data.get("recipient")),
        lead:Number(data.get("lead"))*Number(unit),repeat:Number(data.get("repeatHours"))*60+Number(data.get("repeatMinutes"))});
        setMessage(error??"Alert settings saved.");}
      catch{setMessage("Could not save alert settings.");}
    });
  }}>
    {[
      {id:"expiry-email",label:"Expiring and expired lot emails",state:email,allowed,change:setEmail},
      {id:"stock-email",label:"Low and out-of-stock emails",state:stockEmail,allowed:stockAllowed,change:setStockEmail},
      {id:"stock-app",label:"Low and out-of-stock in-app notifications",state:stockInApp,allowed:appAllowed,change:setStockInApp},
    ].map(row=><div key={row.id} className="flex justify-between gap-3 border-b pb-3">
      <label htmlFor={row.id} className="font-medium">{row.label}</label>
      <Switch id={row.id} checked={row.state} disabled={pending||!row.allowed} onCheckedChange={row.change}/>
    </div>)}
    <label className="grid gap-2 text-sm">Alert recipient<Input name="recipient" type="email" defaultValue={settings.recipient} required={email||stockEmail}/></label>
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
        <p className="text-xs text-muted-foreground">Enter at least 1 minute and up to 168 hours. The scheduled job checks when alerts are due.</p>
      </fieldset>
    </div>
    <p className="text-sm text-muted-foreground">{configured
      ? <>Start <code>npm run alerts:watch</code> in a separate terminal for automatic local digests.</>
      : "Configure SMTP and the digest secret before starting the alert watcher."}</p>
    <Button type="submit" disabled={pending}>Save settings</Button>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </form>;
}
