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
        lead:Number(data.get("lead"))*Number(unit),repeat:Math.round(Number(data.get("repeat"))*60)});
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
      <label className="grid gap-2 text-sm">Repeat alerts every (hours)<Input name="repeat" type="number" defaultValue={settings.repeat_minutes/60} min={1} max={168} step={0.5} required/></label>
    </div>
    {!configured&&<p className="text-sm text-muted-foreground">Email delivery requires SMTP and a scheduled inventory alert job.</p>}
    <Button type="submit" disabled={pending}>Save settings</Button>
    {message&&<p role="status" className="text-sm">{message}</p>}
  </form>;
}
